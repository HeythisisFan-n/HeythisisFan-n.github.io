import { spawnSync, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync, readdirSync } from 'node:fs'
import { dirname, join, resolve, relative, isAbsolute, sep } from 'node:path'
import domino from '@mixmark-io/domino'
import Turndown from 'turndown'
import YAML from 'yaml'

const [cmd, file] = process.argv.slice(2)
const hash = value => createHash('sha256').update(value).digest('hex')
const read = path => readFileSync(path, 'utf8').replaceAll('\r\n', '\n')
const dir = '.wechat'
const app = process.env.WECHAT_MP_CLI_APP_ID
const stateFile = `${dir}/${hash(app || 'local').slice(0,16)}.json`
const state = existsSync(stateFile) ? JSON.parse(read(stateFile)) : {}
const save = () => {
  writeFileSync(stateFile + '.tmp', JSON.stringify(state, null, 2))
  renameSync(stateFile + '.tmp', stateFile)
}
function wx(...args) {
  const account = 'fan-blog'
  const result = spawnSync(process.execPath, [
    fileURLToPath(new URL('../node_modules/@fateforge/wechat-mp-cli/scripts/run.js',import.meta.url)), ...args, '--account', account, '--compact'
  ], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, env: {...process.env, WECHAT_MP_CLI_ACCOUNT:account} })
  if (result.error) throw result.error
  if (!result.stdout) throw Error('请检查 npm ci 和平台对应的 wechat-mp-cli 二进制文件')
  const response = JSON.parse(result.stdout)
  if (!response.ok) {
    const {code, message} = response.error
    throw Error(`${code}: ${message.replace(/(access_token|secret)=[^&\s]+/gi,'$1=***')}`)
  }
  return response.data
}

function list(kind) {
  const items = []
  for (;;) {
    const flags = kind === 'asset' ? ['--type','news'] : ['--no-content=false']
    const page = wx(kind,'list','--offset',String(items.length),'--count','20',...flags)
    if (!Array.isArray(page.item) && page.total_count !== 0) throw Error('列表格式异常')
    items.push(...(page.item || []))
    if (items.length >= page.total_count) return items
    if (!page.item?.length || !Number.isInteger(page.total_count)) throw Error('微信分页不完整')
  }
}

async function materials(review) {
  const entries = list('asset').flatMap(row => row.content.news_item.map((article,i) => ({
    article_id: hash(`${row.media_id}:${i}`),
    content: {...row.content,news_item:[article]}
  })))
  const allowFile = `${dir}/materials.json`
  if (review) {
    const catalog = entries.map(({article_id,content}) => ({
      id:article_id,title:content.news_item[0].title,hasBody:Boolean(content.news_item[0].content?.trim())
    }))
    writeFileSync(`${dir}/catalog.json`, JSON.stringify(catalog,null,2))
    console.log('图文素材',catalog.length,'非空正文',catalog.filter(a=>a.hasBody).length)
    return
  }
  const approved = new Set(JSON.parse(read(allowFile)))
  const selected = entries.filter(a=>approved.has(a.article_id) && a.content.news_item[0].content?.trim())
  if (selected.length !== approved.size) throw Error('已批准的素材缺失或为空，请重新审核')
  console.log('同步已批准素材',selected.length,'跳过',entries.length-selected.length)
  await pull(selected)
}

async function localImage(src, folder) {
  const url = new URL(src)
  if (!['http:', 'https:'].includes(url.protocol) || !/^(?:[\w-]+\.)*(?:qpic\.cn|qlogo\.cn)$/.test(url.hostname))
    throw Error('遇到非微信图片，请检查导出内容')
  url.protocol = 'https:'
  const key = hash(url.href).slice(0,20)
  const cached = readdirSync(folder).find(name => name.startsWith(key + '.'))
  if (cached) return cached
  const res = await fetch(url, {redirect:'error', signal:AbortSignal.timeout(30000)})
  const ext = {'image/jpeg':'jpg','image/png':'png','image/gif':'gif','image/webp':'webp'}[res.headers.get('content-type')?.split(';')[0]]
  if (!res.ok || !ext) throw Error('图片下载失败或格式不支持')
  const name = `${key}.${ext}`
  writeFileSync(join(folder,name), Buffer.from(await res.arrayBuffer()))
  return name
}

function metadata(text) {
  const match = /^---\n([\s\S]*?)\n---\n/.exec(text)
  return match ? YAML.parse(match[1]) : {}
}
function fingerprint(text) {
  return hash(text.replace(/^wechat_hash: .*\n/m,''))
}
async function pull(items) {
  if (!Array.isArray(items)) throw Error('请输入已发表列表 JSON')
  let localUrls
  for (const item of items) {
    const news = item.content?.news_item
    if (!item.article_id || !news?.length) throw Error('缺少 article_id 或 news_item')
    for (const [index, a] of news.entries()) {
      const id = hash(`${item.article_id}:${index}`).slice(0,20)
      const folder = `content/posts/wx-${id}`
      const path = `${folder}/index.md`
      const source = a.content_source_url
      if (source && !localUrls) localUrls = new Set(buildPosts().map(p => p.url))
      const linked = source && (state[source] || localUrls.has(source))
      if (linked) {
        if (state[source] && state[source].published !== id) {
          state[source].published = id
          save()
        }
        console.log('原文已关联', source)
        continue
      }
      if (!a.content || !a.title) throw Error(`${id} 缺少正文或标题`)
      const remote = hash(JSON.stringify([a.title,a.content,a.url,a.thumb_url]))
      if (existsSync(path)) {
        const old = read(path)
        const m = metadata(old)
        if (m.wechat_remote === remote) continue
        if (m.wechat_id !== id || m.wechat_hash !== fingerprint(old)) {
          writeFileSync(`${dir}/conflict-${id}.json`, JSON.stringify(item))
          throw Error(`双端冲突：${path}，已保留本地文件`)
        }
      }
      mkdirSync(folder,{recursive:true})
      const doc = domino.createDocument(a.content)
      for (const el of Array.from(doc.querySelectorAll('script,style,iframe,object,form'))) el.parentNode.removeChild(el)
      for (const img of Array.from(doc.querySelectorAll('img'))) {
        const src = img.getAttribute('data-src') || img.getAttribute('src')
        if (src) img.setAttribute('src', await localImage(src,folder))
      }
      for (const link of Array.from(doc.querySelectorAll('a[href]'))) {
        if (!/^https?:\/\//i.test(link.getAttribute('href'))) link.removeAttribute('href')
      }
      const body = new Turndown({headingStyle:'atx',codeBlockStyle:'fenced'}).turndown(doc.body.innerHTML)
        .replace(/\{\{([<%])/g,'&#123;&#123;$1')
      if (!body.trim()) throw Error(`${id} 无可转换正文`)
      const date = new Date(1000 * (item.content.create_time || item.create_time || item.update_time || item.content.update_time)).toISOString()
      const meta = {title:a.title,date,draft:false,wechat_id:id,wechat_remote:remote,wechat_url:a.url}
      if (a.thumb_url) meta.cover = await localImage(a.thumb_url,folder)
      const text = `---\n${YAML.stringify(meta)}---\n\n${body}\n`
      writeFileSync(path, text.replace(/^---\n/,`---\nwechat_hash: ${fingerprint(text)}\n`))
      console.log('导入',path)
    }
  }
}

function buildPosts() {
  execFileSync('hugo',['--config','hugo.toml,wechat.toml','-d','.wechat/site','--quiet','--panicOnWarning'],{stdio:'inherit'})
  return JSON.parse(read('.wechat/site/index.json'))
}
function prepare(post) {
  const path = join('content',post.path)
  const folder = resolve(dirname(path))
  const doc = domino.createDocument(post.html)
  const media = []
  function asset(name) {
    if (!name) throw Error(`${path} 需要 cover 封面`)
    const full = resolve(folder,decodeURIComponent(name))
    const rel = relative(folder,full)
    if (isAbsolute(rel) || rel.startsWith('..') || !/\.(jpe?g|png|gif|webp)$/i.test(rel))
      throw Error(`${path} 请使用文章目录内的图片：${name}`)
    media.push(hash(readFileSync(full)))
    return full.split(sep).join('/')
  }
  const cover = asset(post.cover)
  for (const img of Array.from(doc.querySelectorAll('img'))) img.setAttribute('src',asset(img.getAttribute('src')))
  for (const link of Array.from(doc.querySelectorAll('a[href]')))
    link.setAttribute('href',new URL(link.getAttribute('href'),post.url).href)
  const html = `${dir}/${hash(post.url).slice(0,16)}.html`
  writeFileSync(html,doc.body.innerHTML)
  const digest = hash(JSON.stringify([post.title,post.html,media]))
  return {digest, args:['--title',post.title,'--html',html,'--source-url',post.url,'--cover-file',cover]}
}
function push(live) {
  const drafts = live ? list('draft') : []
  const plans = []
  for (const post of buildPosts()) {
    if (post.id && fingerprint(read(join('content',post.path))) === post.original) continue
    const previous = state[post.url]
    const {digest,args} = prepare(post)
    if (previous?.digest === digest) continue
    if (previous?.pending) throw Error(`上次写入结果未知，请检查草稿箱：${post.title}`)
    const matches = drafts.filter(d => d.content.news_item.some(a => a.content_source_url === post.url))
    const draft = matches[0]
    if (matches.length > 1 || (draft && (draft.content.news_item.length !== 1 || draft.media_id !== previous?.media)))
      throw Error(`已有未关联或多图文草稿：${post.title}`)
    if (draft && previous.updated && draft.update_time !== previous.updated)
      throw Error(`微信草稿已修改：${post.title}`)
    const action = draft ? ['update','--media-id',draft.media_id,'--index','0'] : ['create']
    const request = ['draft',...action,...args,'--dangerous']
    const preview = wx(...request,'--dry-run')
    console.log(live ? action[0] : '预览',post.title,preview.preview.local_image_count,'张正文图片')
    plans.push({post,digest,request,token:preview.confirm_token,draft})
  }
  if (!plans.length) console.log('没有需要上传的公开文章')
  if (!live) return
  for (const {post,digest,request,token,draft} of plans) {
    state[post.url] = {...state[post.url],pending:true}
    save()
    const result = wx(...request,'--confirm',token)
    const media = draft?.media_id || result.media_id
    if (!media) throw Error('未收到草稿 ID，请核对草稿箱')
    const current = wx('draft','get','--media-id',media)
    state[post.url] = {digest,media,updated:current.update_time}
    save()
    console.log('已写入草稿箱',post.title)
  }
}

async function run() {
  mkdirSync(dir,{recursive:true})
  if (cmd === 'import' && file) {
    const data = JSON.parse(read(file).replace(/^\uFEFF/,''))
    return pull(data.data?.item || data.item || data)
  }
  if (cmd === 'preview') return push(false)
  if (!['catalog','check','pull','push','sync'].includes(cmd)) throw Error('用法：npm run wx -- catalog|check|pull|import <file>|preview|push|sync')
  if (!app || !process.env.WECHAT_MP_CLI_APP_SECRET) throw Error('请先在本机 .env 中配置公众号 AppID 和 AppSecret')
  if (cmd === 'check') {
    for (const kind of ['draft','asset','publish']) {
      try {
        const flags = kind === 'asset' ? ['--type','news'] : []
        console.log(kind,wx(kind,'list','--count','1',...flags).total_count)
      } catch(error) {
        console.error(kind,error.message)
        process.exitCode = 1
      }
    }
    return
  }
  if (cmd === 'catalog') return materials(true)
  if (cmd !== 'push') {
    if (existsSync(`${dir}/materials.json`)) await materials(false)
    else await pull(list('publish'))
  }
  if (cmd !== 'pull') push(true)
}
run().catch(error => { console.error(error.message); process.exitCode = 1 })
