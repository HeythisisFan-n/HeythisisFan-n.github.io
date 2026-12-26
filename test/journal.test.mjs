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
    assert.doesNotMatch(prose.textContent, /新建文本，单击|固定布局|点击右下角|欢迎关注/)
    const images = Array.from(prose.querySelectorAll('.prints img'), img => img.getAttribute('src'))
    assert.deepEqual(images, Array.from(expected, name => `/${path}${name}`), id)
    for (const src of images) assert.ok(existsSync(join(out, src)), src)
  }
  const about = page('about')
  const post = page(about.querySelector('.mast a').getAttribute('href'))
  assert.match(about.querySelector('.prose').textContent, /关于时以/)
  assert.equal(about.querySelector('.prose').innerHTML, post.querySelector('.prose').innerHTML)
})
