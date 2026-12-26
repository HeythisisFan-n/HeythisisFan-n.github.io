import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, cpSync, mkdirSync, readFileSync, writeFileSync, readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

test('已发表列表、历史导入、草稿增量写入与冲突保护', async t => {
  const cwd = mkdtempSync(join(tmpdir(),'fan-blog-'))
  t.after(() => rmSync(cwd,{recursive:true,force:true}))
  // 只加载主题模板，隔离依赖真实文章的相册内容。
  for (const file of ['hugo.toml','wechat.toml','layouts','assets','themes/shiyi/layouts','themes/shiyi/assets','themes/shiyi/data/journal.yaml'])
    cpSync(file,join(cwd,file),{recursive:true})
  const article = {title:'旧文',content:'<p>正文</p>',url:'https://mp.weixin.qq.com/s/example'}
  const published = [{article_id:'one',content:{create_time:1700000000,news_item:[article]}}]
  const drafts = []
  let writes = 0
  const server = createServer(async (req,res) => {
    const path = req.url.split('?')[0].slice(9)
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const body = Buffer.concat(chunks).toString()
    let data
    if (path === 'stable_token') data = {access_token:'dummy',expires_in:7200}
    else if (path === 'material/batchget_material') {
      const item = [{media_id:'material',content:{create_time:1700000000,news_item:[article,{title:'empty',content:''}]}}]
      data = {item,total_count:1,item_count:1}
    } else if (path.endsWith('/batchget')) {
      const item = path.startsWith('draft') ? drafts : published
      data = {item,total_count:item.length,item_count:item.length}
    } else if (path === 'material/add_material') data = {media_id:'cover'}
    else if (path === 'media/uploadimg') data = {url:'https://mmbiz.qpic.cn/test.png'}
    else if (path === 'draft/add') {
      writes++
      drafts.push({media_id:'draft-id',update_time:100,content:{news_item:JSON.parse(body).articles}})
      data = {media_id:'draft-id'}
    } else if (path === 'draft/get') data = {...drafts[0].content,update_time:100}
    else if (path === 'draft/update') {
      writes++
      data = {errcode:0,errmsg:'ok'}
    } else data = {errcode:40001,errmsg:`unexpected ${path}`}
    res.end(JSON.stringify(data))
  })
  await new Promise(r => server.listen(0,'127.0.0.1',r))
  t.after(() => server.close())
  const run = async (...args) => (await promisify(execFile)(process.execPath,[resolve('scripts/wechat.mjs'),...args],{
    cwd,env:{...process.env,WECHAT_MP_CLI_APP_ID:'test',WECHAT_MP_CLI_APP_SECRET:'dummy',
      WECHAT_MP_CLI_API_PROXY:'',WECHAT_MP_CLI_API_BASE:`http://127.0.0.1:${server.address().port}`}
  })).stdout
  await run('check')
  await run('pull')
  const posts = join(cwd,'content/posts')
  const path = join(posts,readdirSync(posts)[0],'index.md')
  assert.match(readFileSync(path,'utf8'),/正文/)
  writeFileSync(join(cwd,'export.json'),JSON.stringify({item:published}))
  await run('import','export.json')
  const local = join(posts,'hello')
  mkdirSync(local)
  const markdown = '---\ntitle: Hello\ndate: 2025-01-01\ncover: cover.png\n---\n\n![图片](cover.png)\n'
  writeFileSync(join(local,'index.md'),markdown)
  writeFileSync(join(local,'cover.png'),Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64'))
  assert.match(await run('preview'),/Hello 1/)
  await run('sync')
  assert.equal(writes,1)
  assert.match(drafts[0].content.news_item[0].content,/mmbiz.qpic.cn/)
  await run('sync')
  assert.equal(writes,1)
  writeFileSync(join(local,'index.md'),markdown+'修改')
  await run('push')
  assert.equal(writes,2)
  article.content = '远端更新'
  await run('pull')
  assert.match(readFileSync(path,'utf8'),/远端更新/)
  writeFileSync(path,'本地修改',{flag:'a'})
  article.content = '再次更新'
  await assert.rejects(run('pull'),/双端冲突/)
  assert.match(readFileSync(path,'utf8'),/本地修改/)
  await run('catalog')
  const catalog = JSON.parse(readFileSync(join(cwd,'.wechat/catalog.json')))
  assert.deepEqual(catalog.map(a=>a.hasBody),[true,false])
  writeFileSync(join(cwd,'.wechat/materials.json'),JSON.stringify([catalog[0].id]))
  await run('pull')
  assert.equal(readdirSync(posts).length,3)
})
