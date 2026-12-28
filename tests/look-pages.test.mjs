import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { join } from 'node:path'
import { inflateSync } from 'node:zlib'
import { look } from '../skills/wordwide/scripts/look.mjs'
import { findBrowser, startBrowser } from '../skills/wordwide/scripts/lib/chrome.mjs'
import { bin, skip, temp, pattern } from './helpers.mjs'

test('look: honest designs give no finding', { skip }, async t => {
  const d = temp(t)
  writeFileSync(join(d, 'index.html'), `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>
body{margin:0;font:16px/1.1 sans-serif}.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.off{position:fixed;top:0;left:-300px;width:280px}
.row{display:flex;overflow-x:auto;width:200px}.row p{flex:0 0 150px}.hid{overflow:hidden;height:0}.menu{position:absolute;top:60px;left:0;background:#fff;width:200px;z-index:2}
.bar{position:fixed;bottom:0;left:0;right:0;background:#fff}.badge{position:absolute;top:-8px;right:-8px;background:red}.card{position:relative;border:1px solid;width:120px}h1{font-size:40px;line-height:.9}</style>
<h1 id="a"></h1><p id="b"></p><p class="menu" id="c"></p><div class="row"><p id="d"></p><p id="e"></p></div><span class="sr" id="f"></span><nav class="off" id="g"></nav><div class="hid" id="h"></div><div class="card"><p id="i"></p><b class="badge">3</b></div><p class="bar" id="j"></p><p translate="no">Acme Cloud Services</p>
<script>const l=new URLSearchParams(location.search).get('lang');document.documentElement.lang=l;const s={en:'The quick brown fox ',de:'Der schnelle braune Fuchs '};for(const e of document.querySelectorAll('[id]'))e.textContent=(s[l]+e.id+' ').repeat(3)</script>`)
  const o = await look([d], { locales: ['en', 'de'], pattern, widths: [390], out: join(d, 'out') })
  assert.deepEqual(o.views.flatMap(v => v.faults.map(f => [v.locale, f.kind, f.el, f.detail])), [])
})
test('look: cookie, storage, header, script, direction and pages that fail', { skip }, async t => {
  const out = temp(t)
  const words = { en: ['Good morning to you', 'See all the rooms', 'Read the house rules'], he: ['בוקר טוב לכם', 'לכל החדרים', 'כללי הבית'] }
  const s = createServer((q, r) => {
    const path = new URL(q.url, 'http://x').pathname
    if (path.startsWith('/he/')) { r.writeHead(404); return r.end('no') }
    const l = /lang=(\w+)/.exec(q.headers.cookie || '')?.[1] || (path === '/header' ? q.headers['accept-language'].slice(0, 2) : 'en')
    r.setHeader('content-type', 'text/html; charset=utf-8')
    r.end(`<html lang="${l}"><body><p></p><p></p><p></p><script>const w=${JSON.stringify(words)};window.setLang=l=>{document.documentElement.lang=l;document.documentElement.dir=l==='he'&&location.pathname!=='/nodir'?'rtl':'ltr';document.querySelectorAll('p').forEach((p,i)=>p.textContent=w[l][i])};setLang(localStorage.getItem('lang')||'${l}')</script>`)
  })
  await new Promise(r => s.listen(0, '127.0.0.1', r))
  const at = `http://127.0.0.1:${s.address().port}`
  const he = async (path, p) => (await look([at + path], { locales: ['en', 'he'], pattern: p, widths: [390], out })).views[1].faults.map(f => f.kind)
  try {
    assert.deepEqual(await he('/', 'cookie:lang={locale}'), [])
    assert.deepEqual(await he('/', 'localStorage:lang={locale}'), [])
    assert.deepEqual(await he('/header', 'header'), [])
    assert.deepEqual(await he('/', 'js:setLang("{locale}")'), [])
    assert.deepEqual(await he('/nodir', 'cookie:lang={locale}'), ['dir'])
    assert.deepEqual(await he('/', '?wrong={locale}'), ['unchanged', 'lang', 'dir'])
    assert.deepEqual((await look([`${at}/`], { locales: ['en', 'he'], pattern: '/{locale}/', bare: 'en', widths: [390], out })).views[1].faults.map(f => f.kind), ['status'])
  } finally { s.closeAllConnections(); s.close() }
})
/** The colour of one point of a PNG with 8 bits per channel. */
function pixel(file, x, y) {
  const b = readFileSync(file), data = []
  for (let i = 8; i < b.length; i += b.readUInt32BE(i) + 12) if (b.toString('latin1', i + 4, i + 8) === 'IDAT') data.push(b.subarray(i + 8, i + 8 + b.readUInt32BE(i)))
  const n = b[25] === 6 ? 4 : 3, row = b.readUInt32BE(16) * n, raw = inflateSync(Buffer.concat(data)), px = Buffer.alloc(row * (y + 1))
  for (let r = 0; r <= y; r++) for (let i = 0; i < row; i++) {
    const a = i >= n ? px[r * row + i - n] : 0, up = r ? px[(r - 1) * row + i] : 0, c = r && i >= n ? px[(r - 1) * row + i - n] : 0, p = a + up - c
    const [da, du, dc] = [a, up, c].map(v => Math.abs(p - v))
    px[r * row + i] = raw[r * (row + 1) + 1 + i] + [0, a, up, (a + up) >> 1, da <= du && da <= dc ? a : du <= dc ? up : c][raw[r * (row + 1)]]
  }
  return [...px.subarray(y * row + x * n, y * row + x * n + 3)].join()
}
test('look: pictures of right-to-left pages show the same place as the frames', { skip }, async t => {
  const d = temp(t)
  // Too wide, this page grows to the left. The red mark is at the left edge of the screen.
  const page = width => `<!doctype html><html lang="ar" dir="rtl"><meta charset="utf-8"><body style="margin:0;height:1500px"><i style="position:absolute;top:0;left:0;width:20px;height:20px;background:#f00"></i><p>نص قصير هنا</p><div id="wide" style="width:${width}px;height:20px"></div></body></html>`
  for (const width of [600, 300]) for (const fold of [true, false]) {
    writeFileSync(join(d, 'index.html'), page(width))
    const o = await look([d], { locales: ['ar'], pattern, widths: [390], fold, out: join(d, 'out') })
    assert.deepEqual(o.views[0].faults.map(f => `${f.kind} ${f.el}`), width > 390 ? ['sideways div#wide'] : [])
    assert.equal(pixel(join(d, 'out/390-ar.png'), 5, 5), '255,0,0', `${width} ${fold}`)
  }
})

// A page made of parts: one file, `lang` in the address, texts per language.
const page = (d, { html, css = '', words = {}, title }) => writeFileSync(join(d, 'index.html'), `<!doctype html><html><head><meta charset="utf-8"><title>x</title><style>body{margin:0;font:16px/1.4 sans-serif}${css}</style></head><body>${html}
<script>const l=new URLSearchParams(location.search).get('lang'),w=${JSON.stringify(words)}[l]||{};document.documentElement.lang=l;document.title=(${JSON.stringify(title || {})})[l]||'';for(const e of document.querySelectorAll('[id]')){if(w[e.id])e.textContent=w[e.id]}</script></body></html>`)
const german = async (t, parts, more) => {
  const d = temp(t); page(d, parts)
  const o = await look([d], { locales: ['en', 'de'], pattern, widths: [390], out: join(d, 'out'), ...more })
  return o.views.map(v => v.faults.map(f => `${f.level} ${f.kind} ${f.el} ${f.detail}`))
}
const words = { en: { a: 'Good morning to you', b: 'See all the rooms' }, de: { a: 'Guten Morgen zusammen', b: 'Alle Zimmer ansehen' } }

test('look: sideways scrolling is blamed on a language only when it adds to it', { skip }, async t => {
  const css = '#w{white-space:nowrap;display:inline-block}', html = '<p id="a"></p><p id="b"></p><div id="box" style="width:500px;height:10px"></div>'
  const [en, de] = await german(t, { html, words })
  assert.equal(en.length, 1); assert.match(en[0], /^fix sideways div#box/)
  assert.deepEqual(de, [])
  const [, wider] = await german(t, { css, html: '<p id="a"></p><p id="w"></p>', words: { en: { a: words.en.a, w: 'A line that is a little too long for the small screen of a phone' }, de: { a: words.de.a, w: 'Eine Zeile, die für den kleinen Bildschirm eines Telefons noch sehr viel länger geworden ist' } } })
  assert.match(wider.find(f => /sideways/.test(f)), /^fix sideways p#w .*In en it is \d+ px/)
})
test('look: page title, alt, aria-label and hidden labels are compared too', { skip }, async t => {
  const html = '<p id="a"></p><p id="b"></p><img alt="A red umbrella" width="20" height="20" src="data:,"><button aria-label="Close the window">x</button><span class="sr">Skip to the content</span><p translate="no" title="Never translated text">Pluvelo</p><img alt="Acme Cloud Services" width="9" height="9" src="data:,">'
  const css = '.sr{position:absolute;clip-path:inset(50%)}'
  const [, de] = await german(t, { html, css, words, title: { en: 'Rooms and prices today', de: 'Rooms and prices today' } }, { keep: ['Acme Cloud Services'] })
  assert.deepEqual(de.map(f => /(page title|alt text|aria-label|hidden text|title attribute)/.exec(f)?.[1]).sort(), ['alt text', 'aria-label', 'hidden text', 'page title'])
  assert.ok(de.every(f => f.startsWith('fix source')))
})
test('look: a skip link that is clipped away does not lie on other text', { skip }, async t => {
  const html = '<a class="skip" href="#a" id="s"></a><p id="a"></p><p id="b"></p>'
  for (const css of ['.skip{position:absolute;top:0;left:0;clip-path:inset(50%)}', '.skip{position:absolute;top:0;left:0;clip:rect(0,0,0,0)}'])
    assert.deepEqual(await german(t, { html, css, words: { en: { ...words.en, s: 'Skip to the content' }, de: { ...words.de, s: 'Zum Inhalt springen' } } }), [[], []])
})
test('look: a language that hangs is a fault, and the others are still read', { skip }, async t => {
  const out = temp(t)
  const s = createServer((q, r) => {
    const l = new URL(q.url, 'http://x').searchParams.get('lang')
    if (l === 'de') return // never answers
    r.setHeader('content-type', 'text/html; charset=utf-8')
    r.end(`<html lang="${l}"><p>${l === 'en' ? 'Good morning to you' : 'Bonjour tout le monde'}</p></html>`)
  })
  await new Promise(r => s.listen(0, '127.0.0.1', r))
  try {
    const o = await look([`http://127.0.0.1:${s.address().port}/`], { locales: ['en', 'de', 'fr'], pattern, widths: [390], out, timeout: 3 })
    assert.deepEqual(o.views.map(v => [v.locale, ...v.faults.map(f => f.kind)]), [['en'], ['de', 'status'], ['fr']])
    assert.match(o.views[1].faults[0].detail, /more than 3 seconds/)
  } finally { s.closeAllConnections(); s.close() }
})
test('look: replaces its own files, never those of others', { skip }, async t => {
  const d = temp(t), out = join(d, 'out')
  page(d, { html: '<p id="a"></p><p id="b"></p>', words })
  mkdirSync(out); writeFileSync(join(out, 'index.html'), 'my own page')
  const go = () => look([d], { locales: ['en', 'de'], pattern, widths: [390], out })
  await go(); await go() // the second run replaces the first
  assert.equal(readFileSync(join(out, 'index.html'), 'utf8'), 'my own page')
  // A stranger's file stops the run before a browser is started, so a wrong browser path is never noticed.
  for (const name of ['wordwide.html', '390-de.png']) {
    const mine = readFileSync(join(out, name))
    writeFileSync(join(out, name), 'somebody else')
    await assert.rejects(look([d], { locales: ['en', 'de'], pattern, widths: [390], out, chrome: '/nowhere' }), new RegExp(`already holds ${name}`))
    assert.equal(readFileSync(join(out, name), 'utf8'), 'somebody else')
    writeFileSync(join(out, name), mine)
  }
})

/** Start the tool with its own temporary folder, so that only its own browser is counted. */
const left = d => execFileSync('ps', ['-axo', 'args'], { encoding: 'utf8', maxBuffer: 1 << 26 }).split('\n').filter(l => l.includes('--user-data-dir=') && l.includes(d))
const noPs = skip || (process.platform === 'win32' && 'needs ps')
test('look: no browser and no profile stay behind after an error', { skip: noPs }, async t => {
  const d = realpathSync(temp(t))
  const r = spawnSync(process.execPath, [bin, 'look', 'http://127.0.0.1:9/', '--locales', 'en,de', '--pattern', pattern, '--out', join(d, 'out')], { env: { ...process.env, TMPDIR: d }, encoding: 'utf8' })
  assert.equal(r.status, 2); assert.match(r.stderr, /did not open/)
  assert.deepEqual(left(d), []); assert.deepEqual(readdirSync(d).filter(n => n.startsWith('wordwide-')), [])
})
test('look: nor when the terminal is closed or the run is stopped', { skip: noPs }, async t => {
  const s = createServer(() => {}) // a page that never answers keeps the run alive
  await new Promise(r => s.listen(0, '127.0.0.1', r))
  try {
    for (const [signal, code] of [['SIGHUP', 129], ['SIGTERM', 143]]) {
      const d = realpathSync(temp(t))
      const child = spawn(process.execPath, [bin, 'look', `http://127.0.0.1:${s.address().port}/`, '--locales', 'en,de', '--pattern', pattern, '--out', join(d, 'out')], { env: { ...process.env, TMPDIR: d }, stdio: 'ignore' })
      const ended = new Promise(r => child.on('exit', r))
      for (let i = 0; i < 200 && !left(d).length; i++) await new Promise(r => setTimeout(r, 50))
      assert.ok(left(d).length, 'the browser started')
      child.kill(signal)
      assert.equal(await ended, code)
      await new Promise(r => setTimeout(r, 300))
      assert.deepEqual(left(d), [], signal); assert.deepEqual(readdirSync(d).filter(n => n.startsWith('wordwide-')), [], signal)
    }
  } finally { s.closeAllConnections(); s.close() }
})
test('look: a browser that never gets going is replaced once', { skip: noPs }, async t => {
  const d = realpathSync(temp(t)), path = join(d, 'browser.sh'), log = join(d, 'starts')
  const quote = x => `'${x.replaceAll("'", `'\\''`)}'`
  // The first start hangs, the second one is the real browser.
  writeFileSync(path, `#!/bin/sh\necho start >> ${quote(log)}\n[ "$(wc -l < ${quote(log)})" -gt 1 ] || exec sleep 600\nexec ${quote(findBrowser())} "$@"\n`, { mode: 0o755 })
  const b = await startBrowser(path, { start: 20000 })
  try { assert.ok((await b.send('Browser.getVersion')).product) } finally { await b.close() }
  assert.equal(readFileSync(log, 'utf8'), 'start\nstart\n')
  writeFileSync(path, `#!/bin/sh\necho start >> ${quote(log)}\nexec sleep 600\n`)
  await assert.rejects(startBrowser(path, { start: 300 }), /did not answer within 0.3 seconds/)
  assert.equal(readFileSync(log, 'utf8').split('\n').length - 1, 4) // two more, then it gives up
})
