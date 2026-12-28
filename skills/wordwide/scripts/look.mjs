#!/usr/bin/env node
// Opens each page in each language in a real browser, and reports what broke on the screen.
import { createServer } from 'node:http'
import { existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { basename, dirname, extname, join, resolve, sep } from 'node:path'
import { startBrowser } from './lib/chrome.mjs'
import { measure } from './lib/page.mjs'
import { sheet, MARK } from './lib/sheet.mjs'
import { localeOf, languageOf, isRtl, scriptOf, nameOf } from './lib/langs.mjs'
import { options, list, plural, cut, direct } from './lib/cli.mjs'

const HELP = `Usage: wordwide look <url or folder> [more] --locales en,ar,de --pattern <pattern> [options]

Opens the pages in your own Chrome, Chromium or Edge, without a window, and looks for text that is cut,
overlapping, outside the screen or still in the source language. Saves pictures and one contact sheet.

  --locales <a,b>     languages to open; the first one is the source language
  --pattern <p>       how the page learns the language:
                        ?lang={locale}                 added to the address
                        /{locale}/                     put before the path
                        localStorage:lang={locale}     stored before the page opens
                        cookie:NEXT_LOCALE={locale}    sent as a cookie
                        header                         Accept-Language and the browser language
                        js:setLang("{locale}")         run in the page after it opens
                      Not needed when the address itself contains {locale}.
  --bare <locale>     this language has no pattern: /about and /ar/about
  --source <locale>   source language, if it is not the first one
  --widths <a,b>      screen widths (default: 390,1440)
  --keep <a,b>        names that stay the same in every language, such as brands
  --wait <ms>         extra time before looking (default: 300)
  --fold              only the first screen in the pictures; the checks still read the whole page
  --timeout <s>       give up on a page after this many seconds without an answer (default: 45)
  --out <folder>      where wordwide.html and the pictures go (default: wordwide-look)
  --json              data instead of text

A folder is served on this computer while the check runs. Files that Wordwide did not write are never replaced.
Exit code: 0 nothing to fix, 1 something to fix, 2 could not run. "review" alone gives 0.`

export const KINDS = {
  status: ['fix', 'Page did not open'],
  unchanged: ['fix', 'Page did not change language'],
  lang: ['fix', 'Wrong or missing lang'],
  dir: ['fix', 'Wrong direction'],
  sideways: ['fix', 'Page scrolls sideways'],
  clipped: ['fix', 'Text is cut'],
  overlap: ['fix', 'Text on top of text'],
  outside: ['fix', 'Text outside the screen'],
  spills: ['fix', 'Text sticks out of its box'],
  raw: ['fix', 'Code instead of text'],
  source: ['fix', 'Still in the source language'],
  spacing: ['fix', 'letter-spacing on joined letters'],
  align: ['review', 'Right-to-left text pushed to the left'],
  shortened: ['review', 'Text shortened with dots'],
  'source-word': ['review', 'Same word as in the source'],
}
const LAYOUT = new Set(['sideways', 'clipped', 'overlap', 'outside', 'spills', 'shortened'])

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' }
/** A small server for one folder, on this computer only. */
export async function serve(folder, port = 0) {
  const root = resolve(folder), real = realpathSync(root)
  const inside = path => { const r = realpathSync(path); return r === real || r.startsWith(real + sep) }
  const answer = (req, res) => {
    let path
    try { path = resolve(root, `.${decodeURIComponent(new URL(req.url, 'http://x').pathname)}`) } catch { res.writeHead(400).end(); return }
    if (path !== root && !path.startsWith(root + sep)) { res.writeHead(403).end(); return }
    // Hidden files hold secrets more often than pages.
    if (path.slice(root.length).split(sep).some(p => p.startsWith('.'))) { res.writeHead(404).end('Not found'); return }
    if (existsSync(path) && statSync(path).isDirectory()) {
      const { pathname, search } = new URL(req.url, 'http://x')
      if (!pathname.endsWith('/')) { res.writeHead(302, { location: `./${encodeURIComponent(basename(path))}/${search}` }).end(); return }
      path = join(path, 'index.html')
    }
    if (!existsSync(path) && existsSync(`${path}.html`)) path += '.html'
    if (!existsSync(path) || !statSync(path).isFile()) { res.writeHead(404).end('Not found'); return }
    if (!inside(path)) { res.writeHead(403).end(); return }
    const body = readFileSync(path)
    const type = TYPES[extname(path).toLowerCase()] || 'application/octet-stream'
    res.writeHead(200, { 'content-type': /text|json|javascript|svg/.test(type) ? `${type}; charset=utf-8` : type, 'cache-control': 'no-store' }).end(body)
  }
  const server = createServer((req, res) => { try { answer(req, res) } catch { if (!res.headersSent) res.writeHead(500); res.end('This file could not be read') } })
  await new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok) })
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => { server.closeAllConnections(); server.close() } }
}

/** What to do for one language: the address, and what to set before or after it opens. */
export function plan(url, pattern, locale, bare) {
  if (bare && locale === bare && !url.includes('{locale}')) return { url }
  const fill = s => s.replaceAll('{locale}', locale)
  if (/\{locale\}|%7Blocale%7D/i.test(url)) return { url: fill(url.replace(/%7Blocale%7D/gi, '{locale}')) }
  if (!pattern) throw new Error('Say how the page learns the language, for example --pattern "?lang={locale}"')
  if (pattern !== 'header' && !pattern.includes('{locale}')) throw new Error(`The pattern "${pattern}" does not contain {locale}`)
  const m = /^(localStorage|cookie):([^=]+)=(.*)$/s.exec(pattern)
  if (m) return { url, [m[1] === 'cookie' ? 'cookie' : 'storage']: { name: m[2], value: fill(m[3]) } }
  if (pattern === 'header') return { url, header: locale }
  if (pattern.startsWith('js:')) return { url, script: fill(pattern.slice(3)) }
  const u = new URL(url)
  if (/^[?&]/.test(pattern)) { for (const [k, v] of new URLSearchParams(fill(pattern))) u.searchParams.set(k, v); return { url: u.href } }
  if (pattern.startsWith('/')) { u.pathname = `${fill(pattern).replace(/\/$/, '')}${u.pathname}`; return { url: u.href } }
  throw new Error(`The pattern "${pattern}" is not known. See wordwide look --help`)
}

async function open(browser, step, { width, height, locale, wait, fold, timeout }) {
  const page = await browser.page()
  try {
    let status = 0, failed = null, frame = null, active = 0, quiet = Date.now(), loaded
    const ready = new Promise(r => { loaded = r })
    page.on(({ method, params }) => {
      if (method === 'Page.loadEventFired') loaded()
      else if (method === 'Network.requestWillBeSent') { active++; quiet = Date.now() }
      else if (method === 'Network.loadingFinished' || method === 'Network.loadingFailed') { active--; quiet = Date.now() }
      else if (method === 'Network.responseReceived' && params.type === 'Document' && params.frameId === frame) status = params.response.status
      else if (method === 'Page.javascriptDialogOpening') page.send('Page.handleJavaScriptDialog', { accept: false }).catch(() => {})
    })
    for (const d of ['Page', 'Network', 'Runtime']) await page.send(`${d}.enable`)
    await page.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false })
    await page.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] })
    if (step.cookie) await page.send('Network.setCookie', { name: step.cookie.name, value: step.cookie.value, url: step.url })
    if (step.storage) await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem(${JSON.stringify(step.storage.name)}, ${JSON.stringify(step.storage.value)}) } catch {}` })
    if (step.header) {
      const { userAgent } = await page.send('Runtime.evaluate', { expression: 'navigator.userAgent' }).then(r => ({ userAgent: r.result.value }))
      await page.send('Emulation.setUserAgentOverride', { userAgent, acceptLanguage: step.header })
      await page.send('Emulation.setLocaleOverride', { locale: step.header.replaceAll('-', '_') }).catch(() => {})
    }
    frame = (await page.send('Page.getFrameTree')).frameTree.frame.id
    const go = await page.send('Page.navigate', { url: step.url })
    if (go.errorText) failed = go.errorText
    const run = async expression => {
      const r = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: false })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text)
      return r.result.value
    }
    if (failed) return { failed }
    await Promise.race([ready, browser.wait(Math.min(20000, timeout))])
    const settle = async () => { const end = Date.now() + 6000; while (Date.now() < end && (active > 0 || Date.now() - quiet < 400)) await browser.wait(50) }
    await settle()
    if (step.script) { await run(`(async () => { ${step.script} })()`); quiet = Date.now(); await settle() }
    // Walk down once, so that lazy pictures and text that waits to be seen are there. Then end every animation.
    await run(`(async () => { for (let y = 0, n = 0; y < document.documentElement.scrollHeight && n < 40; y += innerHeight * .8, n++) { scrollTo({ top: y, behavior: 'instant' }); await new Promise(r => setTimeout(r, 40)) }
      scrollTo({ top: 0, left: 0, behavior: 'instant' }); await document.fonts.ready })()`)
    await browser.wait(wait)
    await run(`document.getAnimations().forEach(a => { try { a.effect?.getComputedTiming().endTime === Infinity ? a.cancel() : a.finish() } catch {} })`)
    const data = await run(`(${measure})(${JSON.stringify({ locale, rtl: isRtl(locale) })})`)
    const tall = Math.max(height, Math.min(fold ? height : data.height, 8000))
    // A right-to-left page that is too wide grows to the left, and Chrome counts pictures from that far edge.
    const left = await run(`(() => { scrollTo({ left: -1e6, behavior: 'instant' }); const x = scrollX; scrollTo({ left: 0, top: 0, behavior: 'instant' }); return Math.abs(x) })()`)
    // Asking for "beyond the viewport" with exactly the viewport's height moves right-to-left pages sideways in Chrome.
    const shot = scale => page.send('Page.captureScreenshot', { format: scale === 1 ? 'png' : 'jpeg', ...(scale !== 1 && { quality: 72 }), captureBeyondViewport: tall > height, clip: { x: left, y: 0, width, height: tall, scale } })
    const png = (await shot(1)).data, small = (await shot(width > 700 ? 0.5 : 0.999)).data
    return { status, ...data, shotHeight: tall, png, small }
  } finally { await page.close() }
}

const RAW = /\{\{?\s*[\w.]+\s*\}?\}|%\(\w+\)s|\bundefined\b|\[object Object\]|\bNaN\b/
const letters = s => (s.match(/\p{L}/gu) || []).length
const round = 8 // pixels that two languages may differ without anybody seeing it
/** Compare one language with the source page at the same width. */
function judge(view, base, { locale, source, keep }) {
  const faults = view.faults.map(f => ({ ...f }))
  if (view === base) return faults.map(f => ({ ...f, level: LAYOUT.has(f.kind) && f.kind !== 'sideways' ? 'review' : KINDS[f.kind][0] }))
  const had = new Map(base.faults.map(f => [`${f.kind} ${f.path}`, f]))
  const out = faults.filter(f => {
    const before = LAYOUT.has(f.kind) && had.get(`${f.kind} ${f.path}`)
    if (!before) return true
    if (f.kind !== 'sideways' || f.over <= before.over + round) return false
    f.detail += `. In ${source} it is ${before.over} px`
    return true
  })
  const inherited = faults.length - out.length

  // A placeholder nobody filled in, or the name of a key
  const known = new Set([...base.texts, ...base.names].map(t => t.text))
  for (const t of [...view.texts, ...view.names]) if (!known.has(t.text) && (RAW.test(t.text) || /^[a-z][\w-]*(?:\.[a-z][\w-]*)+$/i.test(t.text) && !/\.(?:com|org|net|io|dev|app|js|de|fr|jp)$/.test(t.text)))
    out.push({ kind: 'raw', path: t.path, el: t.el, rect: t.rect, detail: 'a placeholder or a key that was not replaced', text: t.text.slice(0, 120) })

  if (languageOf(locale) !== languageOf(source)) {
    const strip = s => keep.reduce((t, k) => t.replaceAll(k, ' '), s).replace(/\s+/g, ' ').trim()
    const before = new Set([...base.texts, ...base.names].map(t => t.text)), other = scriptOf(locale) !== scriptOf(source)
    const says = t => letters(strip(t.text)) >= 2 && !/^[\p{Lu}\d\W]{2,5}$/u.test(t.text)
    const wordy = view.texts.filter(says), same = wordy.filter(t => before.has(t.text))
    if (wordy.length >= 3 && same.length === wordy.length) out.push({ kind: 'unchanged', path: '', el: 'html', rect: { x: 0, y: 0, w: view.width, h: 40 }, detail: `every text is the same as in ${source}. Is the pattern right?`, text: '' })
    else for (const t of [...same, ...view.names.filter(t => says(t) && before.has(t.text))]) {
      const words = strip(t.text).split(' ').filter(letters).length
      const kind = words >= (other ? 2 : 3) ? 'source' : other || words === 2 ? 'source-word' : null
      if (kind) out.push({ kind, path: t.path, el: t.el, rect: t.rect, detail: `${t.what ? `${t.what}, ` : ''}the same text as on the source page`, text: t.text.slice(0, 120) })
    }
  }
  const order = Object.keys(KINDS)
  return Object.assign(out.map(f => ({ ...f, level: KINDS[f.kind][0] })).sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || (a.rect?.y ?? 0) - (b.rect?.y ?? 0)), { inherited })
}

// Every file we write carries a mark, so that a later run replaces its own files and nobody else's.
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1; return n })
const PNG_MARK = Buffer.from('tEXtSoftware\0Wordwide', 'latin1')
function signed(png) {
  let crc = 0xffffffff
  for (const byte of PNG_MARK) crc = CRC[(crc ^ byte) & 255] ^ (crc >>> 8)
  const chunk = Buffer.alloc(PNG_MARK.length + 8)
  chunk.writeUInt32BE(PNG_MARK.length - 4, 0); PNG_MARK.copy(chunk, 4); chunk.writeUInt32BE((crc ^ 0xffffffff) >>> 0, PNG_MARK.length + 4)
  return Buffer.concat([png.subarray(0, 33), chunk, png.subarray(33)]) // after the header chunk
}
const pictureOf = (pages, n, width, locale) => `${pages.length > 1 ? `${n + 1}-` : ''}${width}-${locale}.png`
function guard(out, names) {
  if (!existsSync(out)) return
  if (!statSync(out).isDirectory()) throw new Error(`${out} is a file, not a folder`)
  const foreign = names.filter(n => {
    const path = join(out, n)
    if (!existsSync(path)) return false
    if (!statSync(path).isFile()) return true
    const start = readFileSync(path).subarray(0, 600)
    return !start.includes(n.endsWith('.png') ? PNG_MARK : `<meta name="generator" content="${MARK}">`)
  })
  if (foreign.length) throw new Error(`${out} already holds ${foreign.join(', ')}, not written by Wordwide. Choose another folder with --out`)
}

export async function look(targets, { locales, pattern, bare, source, widths = [390, 1440], keep = [], wait = 300, fold = false, out = 'wordwide-look', timeout = 45, chrome } = {}) {
  if (!locales?.length) throw new Error('Name the languages, for example --locales en,ar,de')
  for (const l of [...locales, ...(source ? [source] : []), ...(bare ? [bare] : [])]) if (!localeOf(l)) throw new Error(`"${l}" is not a language code`)
  source ??= locales[0]
  const order = [...new Set([source, ...locales])]
  if (!(timeout > 0)) throw new Error('--timeout is a number of seconds')
  if (widths.some(w => !Number.isInteger(w) || w < 200 || w > 4000)) throw new Error('Widths are numbers from 200 to 4000')
  const servers = [], pages = []
  let browser
  try {
    for (const t of targets) {
      if (/^https?:\/\//i.test(t)) { pages.push({ name: t, url: t }); continue }
      if (!existsSync(t)) throw new Error(`${t} is neither an address nor a folder`)
      const file = statSync(t).isFile(), s = await serve(file ? dirname(t) : t)
      servers.push(s); pages.push({ name: t.replace(/\/$/, ''), url: s.url + (file ? encodeURIComponent(basename(t)) : '') })
    }
    for (const p of pages) for (const l of order) plan(p.url, pattern, l, bare) // a wrong pattern stops here
    guard(out, ['wordwide.html', ...pages.flatMap((_, n) => widths.flatMap(w => order.map(l => pictureOf(pages, n, w, l))))])
    browser = await startBrowser(chrome, { timeout: timeout * 1000 })
    mkdirSync(out, { recursive: true })
    const views = []
    for (const [n, p] of pages.entries()) for (const width of widths) {
      let base = null
      for (const locale of order) {
        const v = await open(browser, plan(p.url, pattern, locale, bare), { width, height: width < 700 ? 844 : 900, locale, wait, fold, timeout: timeout * 1000 })
          .catch(e => { if (browser.closed) throw e; return { failed: e.message.split('\n')[0] } }) // one page that hangs does not end the run
        const row = { page: p.name, width, locale, faults: [], inherited: 0 }
        views.push(row)
        if (v.failed || v.status >= 400) {
          row.faults.push({ kind: 'status', level: 'fix', el: '', rect: null, detail: v.failed || `the server answered ${v.status}`, text: '' })
          if (locale === source) throw new Error(`${p.name} did not open in ${source}: ${v.failed || `status ${v.status}`}`)
          continue
        }
        base ??= v
        const faults = judge(v, base, { locale, source, keep })
        row.inherited = faults.inherited || 0
        row.faults = faults.map(({ path, over, ...f }) => f)
        row.picture = pictureOf(pages, n, width, locale)
        Object.assign(row, { height: v.shotHeight, small: v.small })
        writeFileSync(join(out, row.picture), signed(Buffer.from(v.png, 'base64')))
      }
    }
    const all = views.flatMap(v => v.faults)
    const result = { source, locales: order, pages: pages.map(p => p.name), widths, fix: all.filter(f => f.level === 'fix').length, review: all.filter(f => f.level === 'review').length, sheet: join(out, 'wordwide.html'), views }
    writeFileSync(result.sheet, sheet(result, KINDS))
    for (const v of views) delete v.small
    return result
  } finally {
    await browser?.close()
    for (const s of servers) s.close()
  }
}

export function format(o) {
  const L = [`${plural(o.pages.length, 'page')}, ${plural(o.locales.length, 'language')}, ${o.widths.join(' and ')} px: ${o.fix} to fix, ${o.review} to review`]
  for (const page of o.pages) for (const locale of o.locales) {
    const mine = o.views.filter(v => v.page === page && v.locale === locale)
    L.push('', `${o.pages.length > 1 ? `${page}  ` : ''}${locale}  ${nameOf(locale)}${mine.every(v => !v.faults.length) ? '  ok' : ''}`)
    // The same fault at two widths, or in several places of one kind, is one line
    const lines = new Map()
    for (const v of mine) for (const f of v.faults) { const id = `${f.kind} ${f.el}`, l = lines.get(id) ?? lines.set(id, { f, at: new Set(), texts: new Set() }).get(id); l.at.add(v.width); l.texts.add(f.text) }
    for (const { f, at, texts } of lines.values()) L.push(`  ${f.level.padEnd(6)}  ${KINDS[f.kind][1]}, ${[...at].join(' and ')} px${f.el ? `: ${f.el}` : ''}`, `          ${f.text ? `"${cut(f.text, 44)}" ` : ''}${f.detail}${texts.size > 1 ? `, and ${texts.size - 1} more like it` : ''}`)
    const old = Math.max(0, ...mine.map(v => v.inherited))
    if (old) L.push(`  ${plural(old, 'layout fault')} already in ${o.source}, not repeated here`)
  }
  L.push('', `Contact sheet: ${o.sheet}`, 'Not looked at: frames (iframe) and shadow DOM, menus, dialogs and steps that open after a click, other browsers, pages you did not name.')
  return L.join('\n')
}

export async function main(argv) {
  const text = { type: 'string' }
  const o = options(argv, { locales: text, pattern: text, bare: text, source: text, widths: text, keep: text, wait: text, out: text, timeout: text, fold: { type: 'boolean' } })
  if (o.help || !o._.length) { console.log(HELP); return o.help ? 0 : 2 }
  const r = await look(o._, { ...o, locales: list(o.locales), keep: list(o.keep), timeout: o.timeout === undefined ? undefined : Number(o.timeout), widths: o.widths ? list(o.widths).map(Number) : undefined, wait: o.wait === undefined ? undefined : Number(o.wait) || 0 })
  console.log(o.json ? JSON.stringify(r, null, 2) : format(r))
  return r.fix ? 1 : 0
}
direct(import.meta.url, main)
