import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import domino from '@mixmark-io/domino'
import YAML from 'yaml'

test('手账正文保留照片、移除模板装饰，关于页复用自我介绍', t => {
  const out = mkdtempSync(join(tmpdir(), 'shiyi-'))
  t.after(() => rmSync(out, {recursive:true, force:true}))
  execFileSync('hugo', ['--minify', '--panicOnWarning', '-d', out])
  const read = path => readFileSync(path, 'utf8')
  const page = path => domino.createDocument(read(join(out, path, 'index.html')))
  const {omit, stickers, passages} = YAML.parse(read('themes/shiyi/data/journal.yaml'))
  const mounts = new Set()
  for (const [id, pair] of Object.entries(stickers)) {
    const doc = page(`posts/${id}/`)
    const refs = Array.from(doc.querySelectorAll('.motif use'), use => use.getAttribute('href'))
    const art = [...pair, ...(passages[id] || []).map(([, , name]) => name)]
    assert.deepEqual(refs, art.map(name => `#${name}`), id)
    for (const use of Array.from(doc.querySelectorAll('.margin-art use'))) {
      const ref = use.getAttribute('href')
      assert.ok(doc.querySelector(`defs g${ref}`), ref)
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
    const images = Array.from(prose.querySelectorAll('img'), img => img.getAttribute('src'))
    assert.deepEqual(images, Array.from(expected, name => `/${path}${name}`), id)
    for (const src of images) assert.ok(existsSync(join(out, src)), src)
  }
  const about = page('about')
  const post = page(about.querySelector('.mast a').getAttribute('href'))
  assert.match(about.querySelector('.prose').textContent, /关于时以/)
  assert.equal(about.querySelector('.prose').innerHTML, post.querySelector('.prose').innerHTML)
})
