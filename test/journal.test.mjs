import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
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
        if (video.hasAttribute('poster')) assert.ok(existsSync(join(out, video.getAttribute('poster'))))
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
    const images = Array.from(prose.querySelectorAll('.prints img'), img => img.getAttribute('src'))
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
