import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import domino from '@mixmark-io/domino'
import YAML from 'yaml'

test('贴画图鉴覆盖全部独立的透明 WebP 文件', () => {
  const dir = 'themes/shiyi/assets/paint'
  const catalog = JSON.parse(readFileSync(join(dir, 'library.js'), 'utf8').replace(/^const library = /, ''))
  const images = readdirSync(dir, {recursive:true}).filter(file => file.endsWith('.webp'))
  assert.ok(images.length >= 200)
  assert.equal(Object.keys(catalog).length, images.length)
  const unique = new Set()
  for (const file of images) {
    const data = readFileSync(join(dir, file))
    assert.ok(catalog[file.replaceAll('\\','/').slice(0,-5)], file)
    assert.equal(data.toString('ascii',8,16), 'WEBPVP8X', file)
    assert.ok(data[20] & 16, file)
    assert.equal(data.readUIntLE(24,3)+1,480)
    assert.equal(data.readUIntLE(27,3)+1,480)
    unique.add(data.toString('base64'))
  }
  assert.equal(unique.size, images.length)
})

test('手账正文保留照片、移除模板装饰，关于页复用自我介绍', t => {
  const out = mkdtempSync(join(tmpdir(), 'shiyi-'))
  t.after(() => rmSync(out, {recursive:true, force:true}))
  execFileSync('hugo', ['--minify', '--panicOnWarning', '-d', out])
  const read = path => readFileSync(path, 'utf8')
  const page = path => domino.createDocument(read(join(out, path, 'index.html')))
  const {omit, stickers, passages} = YAML.parse(read('themes/shiyi/data/journal.yaml'))
  const mounts = new Set()
  const used = new Set()
  const archive = page('posts')
  for (const font of ['brush','caveat'])
    assert.equal(readFileSync(join(out,`fonts/${font}.woff2`)).toString('ascii',0,4),'wOF2')
  function checkPhoto(img) {
    const src = img.getAttribute('src')
    assert.ok(existsSync(join(out,src)))
    if (Number(img.getAttribute('width')) > 640 && !src.endsWith('.gif')) {
      const small = img.getAttribute('srcset').split(',')[0]
      assert.match(small,/\.webp 640w$/)
      assert.ok(existsSync(join(out,small.split(' ')[0])))
    }
    return src
  }
  for (const img of Array.from(page('').querySelectorAll('.slide img'))) checkPhoto(img)
  for (const img of Array.from(page('photos').querySelectorAll('.moment-photo img'))) checkPhoto(img)
  const counts = new Map()
  const entries = new Set()
  const photosByContent = new Map()
  let leafNumber = 0
  for (const leaf of Array.from(archive.querySelectorAll('.spread section'))) {
    assert.ok(leaf.classList.contains(leafNumber++ % 2 ? 'recto' : 'verso'))
    const year = leaf.getAttribute('data-year')
    const rows = Array.from(leaf.querySelectorAll('.row'))
    assert.ok(rows.length > 0 && rows.length <= 6)
    if (!counts.has(year)) counts.set(year, [])
    counts.get(year).push(rows.length)
    assert.equal(leaf.id, `y${year}-${counts.get(year).length}`)
    for (const row of rows) {
      assert.ok(row.querySelector('time').getAttribute('datetime').startsWith(year))
      const path = row.getAttribute('href')
      assert.ok(!entries.has(path), path)
      entries.add(path)
      const post = page(path)
      assert.equal(post.querySelector('.mast h1').textContent, row.querySelector('span').textContent)
      assert.equal(post.querySelector('.endnote a').getAttribute('href'), `/posts/#${row.id}`)
      if (row.querySelector('small').textContent === '影像') {
        const video = post.querySelector('video')
        assert.ok(existsSync(join(out, video.querySelector('source').getAttribute('src'))))
        if (video.hasAttribute('poster')) {
          assert.equal(video.getAttribute('preload'),'none')
          assert.ok(existsSync(join(out, video.getAttribute('poster'))))
        }
      }
    }
  }
  for (const sizes of counts.values()) {
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1)
    assert.equal(sizes.length, Math.ceil(sizes.reduce((a,b) => a + b, 0) / 6))
  }
  for (const id of readdirSync('content/posts').filter(name => /^wx-[a-f0-9]{20}$/.test(name))) {
    if (existsSync(join(out,'posts',id,'index.html'))) {
      assert.ok(entries.has(`/posts/${id}/`), id)
      assert.ok(stickers[id], id)
    }
  }
  for (const [id, pair] of Object.entries(stickers)) {
    const doc = page(`posts/${id}/`)
    const refs = Array.from(doc.querySelectorAll('.margin-art img'), img => img.getAttribute('src'))
    const art = [...pair, ...(passages[id] || []).map(([, , name]) => name)]
    assert.deepEqual(refs, art.map(name => `/paint/${name}.webp`), id)
    for (const ref of refs) {
      assert.ok(existsSync(join(out,ref)), ref)
      assert.ok(!used.has(ref), ref)
      used.add(ref)
    }
    for (const group of Array.from(doc.querySelectorAll('.prints'))) mounts.add(group.getAttribute('data-mount'))
  }
  assert.equal(mounts.size, 7)
  for (const [id, prefixes] of Object.entries(omit)) {
    const path = `posts/${id}/`
    const source = read(`content/${path}index.md`)
    const photos = Array.from(source.matchAll(/!\[\]\(([^)]+)\)/g), m => m[1])
    const expected = new Set(photos.filter(name => !prefixes.includes(name.slice(0, 6))))
    const prose = page(path).querySelector('.prose')
    assert.ok(prose.textContent.trim(), id)
    assert.doesNotMatch(prose.textContent, /新建文本，单击|固定布局|点击右下角|欢迎关注|长按二维码|持续更新|NO\.0[123]|\bEND\b/)
    const images = Array.from(prose.querySelectorAll('.prints img'), img => {
      const src = checkPhoto(img)
      assert.equal(img.parentNode.getAttribute('href'),src)
      return src
    })
    assert.deepEqual(images, Array.from(expected, name => `/${path}${name}`), id)
    for (const src of images) {
      const bytes = readFileSync(join(out,src)).toString('base64')
      assert.ok(!photosByContent.has(bytes), `重复照片：${src} / ${photosByContent.get(bytes)}`)
      photosByContent.set(bytes,src)
    }
    const labels = Array.from(prose.querySelectorAll('.prints a'), a => a.getAttribute('aria-label'))
    assert.equal(new Set(labels).size, images.length, id)
  }
  for (const feed of ['index.xml','posts/index.xml']) {
    const xml = read(join(out,feed))
    const urls = Array.from(xml.matchAll(/<guid>([^<]+)<\/guid>/g), m => new URL(m[1]).pathname)
    assert.equal(urls.length, entries.size)
    assert.deepEqual(new Set(urls),entries)
    assert.match(xml, /<title>听听宇宙的声音<\/title>/)
    assert.doesNotMatch(xml, /&amp;amp;amp;|&lt;img|固定布局|点击右下角|长按二维码/)
  }
  for (const id of ['wx-936a11deab7d0b9e0378','wx-1b413a1572ae89dd70fe']) {
    assert.equal(page(`posts/${id}`).querySelectorAll('.prose ol li').length, 4)
  }
  assert.equal(page('posts/wx-8b44a9e745fd2f7317f1').querySelectorAll('.prose h2[id]').length, 5)
  assert.equal(page('posts/wx-ef130292ba54a325c692').querySelectorAll('.verse p').length, 20)
  const about = page('about')
  const post = page(about.querySelector('.mast a').getAttribute('href'))
  assert.match(about.querySelector('.prose').textContent, /关于时以/)
  assert.equal(about.querySelector('.prose').innerHTML, post.querySelector('.prose').innerHTML)
})

function checkDateNav(doc) {
  const sections = Array.from(doc.querySelectorAll('.date-wall > section'))
  const years = sections.map(s => s.id)
  const pinned = ['y-todo','y-ongoing'].filter(id=>years.includes(id))
  const dated = years.filter(id=>/^y-\d{4}$/.test(id))
  assert.deepEqual(years,[...pinned,...new Set(dated.sort().reverse())])
  assert.deepEqual(Array.from(doc.querySelectorAll('.date-year'),a=>a.getAttribute('href')),years.map(y=>'#'+y))
  const first = new Map()
  for (const section of sections) {
    if (pinned.includes(section.id)) {
      assert.equal(section.querySelector('time'),null)
      continue
    }
    for (const item of Array.from(section.querySelectorAll('.shelf-item,.scrap'))) {
      const date = item.querySelector('time').getAttribute('datetime')
      assert.equal(section.id,'y-'+date.slice(0,4))
      const month = 'm-'+date.slice(0,7)
      if (!first.has(month)) first.set(month,item)
    }
  }
  assert.deepEqual(Array.from(doc.querySelectorAll('.month-start'),el=>el.id),[...first.keys()])
  assert.deepEqual(Array.from(doc.querySelectorAll('.date-months a'),a=>a.getAttribute('href')),[...first.keys()].map(id=>'#'+id))
  for (const [id,item] of first) assert.equal(doc.getElementById(id).parentNode,item,id)
}

test('片刻按年月混排三种记录和旧日记，隐藏草稿，独立记录不进入 RSS 和微信导出', t => {
  const dir = mkdtempSync(join(tmpdir(),'shiyi-moments-'))
  t.after(() => rmSync(dir,{recursive:true,force:true}))
  const content = join(dir,'moments')
  const config = join(dir,'fixture.toml')
  writeFileSync(config,`[[module.mounts]]
source = "content"
target = "content"
[[module.mounts]]
source = ${JSON.stringify(content.replaceAll('\\','/'))}
target = "content/moments"`)
  for (const [id,day,text] of [['note',1,'晚安'],['photo',3,'一朵云'],['film',2,'晚霞'],['draft',4,'未发布']]) {
    const folder = join(content,id)
    mkdirSync(folder,{recursive:true})
    writeFileSync(join(folder,'index.md'),`---\ndate: 2025-0${day}-01\ndraft: ${id === 'draft'}\n---\n${text}`)
    if (id !== 'note') copyFileSync('static/icons/avatar.png',join(folder,'photo.png'))
    if (id === 'film') writeFileSync(join(folder,'sky.mp4'),'video')
  }
  const out = join(dir,'public')
  execFileSync('hugo',['--config',`hugo.toml,${config}`,'--minify','--panicOnWarning','-d',out])
  const page = path => domino.createDocument(readFileSync(join(out,path,'index.html'),'utf8'))
  const main = page('moments')
  checkDateNav(main)
  const items = Array.from(main.querySelectorAll('.scrap'))
  const dates = items.map(e=>e.querySelector('time').getAttribute('datetime'))
  assert.deepEqual(dates,[...dates].sort().reverse())
  assert.equal(new Set(items.map(e=>e.id)).size,items.length)
  assert.deepEqual(items.filter(e=>['photo','film','note'].includes(e.id)).map(e=>e.id),['photo','film','note'])
  assert.equal(main.querySelector('#draft'),null)
  assert.ok(!existsSync(join(out,'moments/draft/photo.png')))
  assert.equal(main.querySelector('#note .scrap-text').textContent.trim(),'晚安')
  assert.equal(main.querySelector('#photo img').getAttribute('alt'),'一朵云')
  assert.equal(main.querySelector('#film video').getAttribute('poster'),'/moments/film/photo.png')
  assert.equal(main.querySelector('#film source').getAttribute('src'),'/moments/film/sky.mp4')
  for (const path of ['moments/photo/photo.png','moments/film/photo.png','moments/film/sky.mp4'])
    assert.ok(existsSync(join(out,path)),path)
  for (const [kind,path] of [['短笺','moments/notes'],['照片','photos'],['影像','moments/videos']]) {
    const tab = page(path)
    checkDateNav(tab)
    assert.equal(tab.querySelector('.moment-tabs [aria-current]').textContent,kind)
    assert.deepEqual(Array.from(tab.querySelectorAll('.scrap'),e=>e.id),items.filter(e=>e.getAttribute('data-kind')===kind).map(e=>e.id))
    assert.ok(tab.querySelector('.scrap-line a[href^="/posts/"]'))
  }
  assert.equal(page('').querySelector('.shortcuts a[href="/moments/"]').textContent.trim(),'片刻')
  assert.doesNotMatch(readFileSync(join(out,'index.xml'),'utf8'),/\/moments\//)
  execFileSync('hugo',['--config',`hugo.toml,${config},wechat.toml`,'--panicOnWarning','-d',out])
  const posts = JSON.parse(readFileSync(join(out,'index.json'),'utf8'))
  assert.ok(posts.length && posts.every(p=>p.path.replaceAll('\\','/').startsWith('posts/')))
})

test('收藏夹按分类、状态和年月展示，只有关闭按钮，封面和日记链接可访问', t => {
  const out = mkdtempSync(join(tmpdir(), 'shiyi-shelf-'))
  t.after(() => rmSync(out, {recursive:true, force:true}))
  execFileSync('hugo', ['--minify', '--panicOnWarning', '-d', out])
  const data = YAML.parse(readFileSync('themes/shiyi/data/shelf.yaml', 'utf8'))
  const home = domino.createDocument(readFileSync(join(out,'index.html'),'utf8'))
  const shortcut = home.querySelector('.shortcuts a[href="/shelf/"]')
  assert.equal(shortcut.textContent.trim(),'欢喜')
  assert.ok(home.querySelector(shortcut.querySelector('use').getAttribute('href')))
  const paths = {film:'shelf',book:'shelf/books',music:'shelf/music',game:'shelf/games'}
  for (const [category,path] of Object.entries(paths)) {
    const doc = domino.createDocument(readFileSync(join(out,path,'index.html'),'utf8'))
    const all = selector => Array.from(doc.querySelectorAll(selector))
    assert.deepEqual(all('.shelf-tabs a').map(a => a.textContent), ['影视','图书','音乐','游戏'])
    assert.deepEqual(all('.shelf-tabs a').map(a=>a.getAttribute('href')),Object.values(paths).map(p=>`/${p}/`))
    assert.equal(doc.querySelector('.shelf-tabs [aria-current]').getAttribute('href'),`/${path}/`)
    assert.equal(all('.shelf button').length,1)
    assert.equal(doc.querySelector('.shelf-dialog button').getAttribute('aria-label'),'关闭')
    checkDateNav(doc)
    const dates = all('.shelf-open time').map(el=>el.getAttribute('datetime'))
    assert.deepEqual(dates,[...dates].sort().reverse())
    const records = data[category] ?? []
    const seen = new Set()
    const byDay = new Map()
    for (const record of records) {
      assert.match(record.source, /^https:\/\//, record.title)
      assert.match(record.cover, /^covers\/.+\.webp$/, record.title)
      const key = JSON.stringify([record.title, record.source, record.date ?? record.post, !!record.todo])
      assert.ok(!seen.has(key), `重复收藏：${key}`)
      seen.add(key)
      if (!record.date || record.todo || record.ongoing) continue
      assert.match(record.date, /^\d{4}-\d{2}-\d{2}$/)
      if (!byDay.has(record.date)) byDay.set(record.date, [])
      byDay.get(record.date).push(record.cover)
    }
    for (const [day,covers] of byDay) {
      const rendered = all(`.shelf-open time[datetime="${day}"]`)
        .map(el => el.parentNode.querySelector('img').getAttribute('src').slice(1))
        .filter(cover => covers.includes(cover))
      assert.deepEqual(rendered,covers,`同日收藏顺序：${day}`)
    }
    assert.equal(all('.shelf-open').length,records.length)
    for (const [group,label] of [['todo','To Do'],['ongoing','一直在玩']]) {
      const titles = records.filter(r=>r[group]).map(r=>r.title)
      assert.deepEqual(all(`#y-${group} .shelf-name`).map(e=>e.textContent),titles)
      assert.deepEqual(all(`#y-${group} h2`).map(e=>e.textContent),titles.length ? [label] : [])
    }
    for (const link of all('.shelf-open')) {
      assert.ok(doc.getElementById(link.getAttribute('href').slice(1)))
      assert.ok(existsSync(join(out,link.querySelector('img').getAttribute('src'))))
    }
    for (const link of all('.shelf-note a')) assert.ok(existsSync(join(out,link.getAttribute('href'),'index.html')))
  }
  const config = join(out,'fixture.toml')
  const dataDir = mkdtempSync(join(out,'data-'))
  writeFileSync(config,`dataDir = ${JSON.stringify(dataDir.replaceAll('\\','/'))}`)
  data.film = [
    {title:'Earlier',date:'2021-01-01',cover:'covers/shawshank.webp'},
    {title:'Undated',cover:'covers/shawshank.webp',todo:true},
    {title:'Planned',date:'2020-01-01',cover:'covers/shawshank.webp',todo:true},
    {title:'Later',date:'2022-01-01',cover:'covers/shawshank.webp'},
  ]
  writeFileSync(join(dataDir,'shelf.yaml'),YAML.stringify(data))
  execFileSync('hugo',['--config',`hugo.toml,${config}`,'--panicOnWarning','-d',join(out,'fixture')])
  const doc = domino.createDocument(readFileSync(join(out,'fixture/shelf/index.html'),'utf8'))
  checkDateNav(doc)
  assert.deepEqual(Array.from(doc.querySelectorAll('.date-year'),a=>a.textContent),['To Do','2022','2021'])
  assert.deepEqual(Array.from(doc.querySelectorAll('#y-todo .shelf-name'),e=>e.textContent),['Undated','Planned'])
})
