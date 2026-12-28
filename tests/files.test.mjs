import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, readdirSync, cpSync, symlinkSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:net'
import { fileURLToPath } from 'node:url'
import { scan, classFaults } from '../skills/wordwide/scripts/scan.mjs'
import { check } from '../skills/wordwide/scripts/check.mjs'
import { pseudo } from '../skills/wordwide/scripts/pseudo.mjs'
import { plan, serve } from '../skills/wordwide/scripts/look.mjs'
import { read } from '../skills/wordwide/scripts/lib/messages.mjs'
import { isRtl, localeOf } from '../skills/wordwide/scripts/lib/langs.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const temp = t => { const d = mkdtempSync(join(tmpdir(), 'wordwide-test-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d }
const put = (dir, files) => { for (const [n, c] of Object.entries(files)) { mkdirSync(dirname(join(dir, n)), { recursive: true }); writeFileSync(join(dir, n), typeof c === 'string' ? c : JSON.stringify(c)) } return dir }
const cli = (...a) => spawnSync(process.execPath, [join(root, 'cli/wordwide.mjs'), ...a], { encoding: 'utf8', cwd: root })
const found = (dir, options) => scan(dir, options).findings.map(f => `${f.kind} ${f.file}:${f.line} ${f.text}`)
const kinds = (t, files, options) => scan(put(temp(t), files), options).findings.map(f => f.kind)
const checked = (t, files, options) => check(put(temp(t), files), options).findings.map(f => `${f.locale} ${f.kind} ${f.key ?? f.file}`)

// ---- scan ----

test('scan: finds every fault planted in the broken shop', () => {
  const all = found(join(root, 'lab/broken')).join('\n')
  for (const re of [/^text .*Book a repair/m, /^attribute .*placeholder=/m, /^attribute .*aria-label=/m, /^message .*Added to your bag/m, /^concat .*in your bag/m, /^plural .*inBag/m, /^lang /m,
    /^css .*margin-left/m, /^css .*padding-left/m, /^css .*border-left/m, /^css .*text-align: left/m, /^format .*toLocaleString/m, /^format .*toLocaleDateString/m,
    /^position .*right: -90px/m, /^position .*right: 28px/m, /^position .*left: 72px/m, /^spacing /m, /^uppercase /m]) assert.match(all, re)
})
test('scan: every line it names in the broken shop is marked as a fault', () => {
  for (const f of scan(join(root, 'lab/broken')).findings) {
    const lines = readFileSync(join(root, 'lab/broken', f.file), 'utf8').split('\n')
    const near = lines.slice(Math.max(0, f.line - 3), f.line + 1).join('\n')
    // The phone rules at the end repeat the faults above them.
    if (!(f.kind === 'position' && f.line > 75)) assert.match(near, /FAULT/, `${f.file}:${f.line} ${f.text}`)
  }
})
test('scan: the fixed shop has no finding', () => assert.deepEqual(found(join(root, 'lab/fixed')), []))

test('scan: JSX', t => {
  const d = put(temp(t), { 'App.tsx': `import { toast } from 'sonner'
type Handler = <T>(x: T) => void
const first = <T,>(list: T[]) => list[0]
export function App({ items, user }: Props) {
  const count = items.length
  if (count < 3 && count > 0) toast.success('Saved to your list')
  return <main className="ml-4 md:pl-2 text-left">
    <h1>Welcome back, friend</h1>
    <img src="/a.png" alt="A red umbrella" />
    <p>{count === 1 ? 'item' : 'items'}</p>
    <p>{t('you_have')} {count} {t('things')}</p>
    <p>{user.created.toLocaleDateString()}</p>
    <div style={{ marginLeft: 8, textAlign: 'left' }}>{\`\${user.name} sent you a message\`}</div>
  </main>
}` })
  const all = found(d)
  assert.deepEqual(all.map(f => f.split(' ')[0]), ['text', 'attribute', 'message', 'concat', 'concat', 'plural', 'css', 'css', 'tailwind', 'tailwind', 'tailwind', 'format'])
  assert.ok(all.includes('text App.tsx:8 Welcome back, friend'))
})
test('scan: Vue and Svelte', t => {
  assert.deepEqual(kinds(t, { 'A.vue': '<template><div class="pl-4"><p>{{ $t("a") }}</p><p>Hello there</p><p>{{ n === 1 ? "day" : "days" }}</p></div></template>\n<script setup>\nconst n = 1\n</script>\n<style scoped>.x { margin-left: 3px }</style>' }), ['text', 'plural', 'css', 'tailwind'])
  assert.deepEqual(kinds(t, { 'A.svelte': '<script>let n = 1</script>\n{#if n > 0}<p class="text-left">Good morning</p>{:else}<p>{$t("none")}</p>{/if}\n<input placeholder="Search here">' }), ['text', 'attribute', 'tailwind'])
})
test('scan: ordinary code gives no finding', t => {
  assert.deepEqual(kinds(t, {
    'App.jsx': `import { useTranslation } from 'react-i18next'
import styles from './app.module.css'
const API = 'https://example.com/api/v1/items'
const QUERY = 'SELECT * FROM users WHERE id = ' + id
export default function App({ step, tab, items, size, lang }) {
  const { t, i18n } = useTranslation()
  if (a < b && c > d) throw new Error('Could not load ' + API + ' in time')
  console.log('Loaded ' + items.length + ' items')
  const cls = 'card active ' + size
  const active = step === 1 ? 'active' : ''
  const box = 'translate(' + size + 'px, 0)'
  const shadow = '0 1px ' + size + 'px rgba(0,0,0,.2)'
  document.querySelector('.menu a').classList.toggle('is open')
  localStorage.setItem('last tab', tab)
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const re = /["'<]/g, half = size / 2
  return <section id="top" className={\`grid \${tab === 1 ? 'grid-cols-1' : 'grid-cols-2'} mx-auto ms-4 left-0 right-0\`} data-state="is open now" key={'row ' + step}>
    <h1>{t('title')}</h1>
    <Trans i18nKey="hello">Hello <b>friend</b></Trans>
    <p>{t('bag', { count: items.length })}</p>
    <p>{new Intl.NumberFormat(i18n.language).format(size)} · {date.toLocaleDateString(lang)}</p>
    <code>npm install thing</code>
    <img src="/logo.svg" alt="" /><input placeholder={t('email')} type="email" />
    <span className="absolute left-1/2 -translate-x-1/2 ml-2 rtl:mr-2 rtl:ml-0">&copy; 2026</span>
    <kbd>Ctrl</kbd> 12px 100% → API
  </section>
}`,
    'server.js': `import { readFile } from 'node:fs/promises'
export const report = n => 'Read ' + n + ' files from disk'
// The browser window. A document. Nothing here is shown on a page`,
    'site.css': `.a { margin-left: auto; margin-right: auto }
.b { left: 0; right: 0 } .c { left: 50%; transform: translateX(-50%) } .d { left: 0; width: 100% }
.e { margin-left: 4px } [dir="rtl"] .e { margin-left: 0; margin-right: 4px }
.f { padding: 0 12px; margin: 1px 2px 3px 2px; inset-inline-start: 4px; text-align: center }
.g { left: 50%; margin-left: -40px } .h { direction: ltr; text-align: left }
h1 { letter-spacing: -.02em } :lang(ar) h1, [dir=rtl] h1 { letter-spacing: 0 }
.i { background: url("a;b{left:3px}.png"); padding-left: env(safe-area-inset-left) }
/* .z { margin-left: 3px } */
@keyframes slide { from { left: 0 } to { left: 40px } }`,
    'index.html': `<!doctype html><html lang="en" dir="ltr"><head><title data-i18n="title">Shop</title><script type="application/ld+json">{"name":"A shop for all"}</script></head>
<body><p data-i18n="hello">Hello there</p><input data-i18n-placeholder="email" placeholder="Your email"><pre>some code here</pre><button translate="no">Deutsch</button><p>{{ user.name }} · 24/7</p></body></html>`,
  }), [])
})
test('scan: a page that exists once per language is not a list of hardcoded texts', t => {
  const page = l => `<!doctype html><html lang="${l}"${l === 'ar' ? ' dir="rtl"' : ''}><title>Shop</title><p>Some long text</p></html>`
  const o = scan(put(temp(t), { 'about.html': page('en'), 'ar/about.html': page('ar'), 'de/about.html': page('de') }))
  assert.deepEqual(o.findings, []); assert.equal(o.notes.translated, 3)
})
test('scan: lang, dir, options and comments', t => {
  assert.deepEqual(kinds(t, { 'a.html': '<html lang="ar"><p data-i18n="a"></p></html>' }), ['dir', 'no-dir'])
  assert.deepEqual(kinds(t, { 'a.html': '<html lang="en" dir="ltr"><p>Pluvelo</p><!-- wordwide-ignore --><p>Hello you</p>\n<p>Hello them</p></html>' }, { keep: ['Pluvelo'] }), [])
  assert.deepEqual(kinds(t, { 'old/a.html': '<html lang="en" dir="ltr"><p>Hello you</p></html>', 'b.html': '<html lang="en" dir="ltr"></html>' }, { skip: ['old/'] }), [])
})
test('scan: Tailwind classes', () => {
  const to = s => classFaults(s).map(f => f.to)
  assert.deepEqual(to('ml-4 -mr-2 md:hover:pl-[3px] rounded-tl-lg border-l-2 text-right right-0 float-left'), ['ms-4', '-me-2', 'md:hover:ps-[3px]', 'rounded-ss-lg', 'border-s-2', 'text-end', 'end-0', 'float-start'])
  assert.deepEqual(to('ml-auto mr-auto left-0 w-full inset-x-0 text-center place-left ms-3 pl-4 pr-4 ltr:ml-2'), [])
})

test('scan: everyday React text in properties, variables, objects and page settings', t => {
  const d = put(temp(t), {
    'App.tsx': `export const metadata = { title: 'Umbrellas for everyone', description: 'Made by hand' }
export function App({ loading, user }) {
  const [error, setError] = useState('')
  const status = loading ? 'Loading your orders' : 'Your orders are ready'
  const menu = [{ label: 'Home page', href: '/' }]
  const save = () => setError('Please enter your email')
  if (!user) return 'You must sign in first'
  return <Card heading="Your account" tone="Soft and light"><Button label="Save" confirmText={loading ? 'Saving' : 'Save changes'} /><Input helperText="We never share it" /></Card>
}`,
    'rules.ts': `export const email = v => v ? null : 'Please enter a valid email'`,
    'index.html': `<!doctype html><html lang="en" dir="ltr"><head><meta name="description" content="Umbrellas made by hand"><meta property="og:title" content="Umbrella shop"><meta property="og:type" content="website"><meta name="viewport" content="width=device-width"></head></html>`,
  })
  const all = found(d)
  for (const s of ['title: "Umbrellas for everyone"', 'description: "Made by hand"', '"Loading your orders"', '"Your orders are ready"', 'label: "Home page"', '"You must sign in first"', '"Please enter a valid email"']) assert.ok(all.some(f => f.startsWith('maybe ') && f.endsWith(s)), s)
  for (const s of ['attribute App.tsx:8 heading="Your account"', 'attribute App.tsx:8 label="Save"', 'attribute App.tsx:8 helperText="We never share it"', 'message App.tsx:8 Save changes', 'message App.tsx:6 Please enter your email', 'attribute index.html:1 content="Umbrellas made by hand"', 'attribute index.html:1 content="Umbrella shop"']) assert.ok(all.includes(s), s)
  assert.ok(!all.some(f => /website|device-width|Soft and light/.test(f)))
})
test('scan: strings that only look like text', t => {
  assert.deepEqual(kinds(t, {
    'App.tsx': `'use client'
type Kind = { label: 'Primary button' | 'Second one' }
const font = { fontFamily: 'Avenir Next', stack: 'Segoe UI, sans-serif' }
const sql = 'SELECT name FROM users', agent = 'Mozilla/5.0 like Gecko', head = { Authorization: 'Bearer of news' }
const texts = { en: { hello: 'Hello my friend' }, fr: { hello: 'Bonjour mon ami' }, de: ['Hallo mein Freund'] }
const schema = { type: 'object', properties: { a: { type: 'string', description: 'The name of the thing' } } }
App.displayName = 'Main app view'
export function App({ tab }) { if (tab === 'Second page here') console.log('Opened the page'); setValue('email', 'x'); return <Row label={t('a')} title={t('b')} name="Main row of it" /> }`,
    'locales/en.ts': `export default { hello: 'Hello my friend' }`,
    'cli.ts': `import { join } from 'node:path'\nexport const usage = 'Give the name of a folder'`,
  }), [])
})
test('scan: names the folders it left out', t => {
  const o = scan(put(temp(t), { 'a.css': '', 'dist/a.html': '<p>Hello you</p>', 'web/build/a.html': '<p>Hello you</p>', 'node_modules/x/a.js': '' }))
  assert.deepEqual(o.findings, []); assert.deepEqual(o.notes.skipped, ['dist', 'web/build'])
})

// ---- check ----

test('check: finds every fault planted in the broken translations', () => {
  const o = check(join(root, 'lab/broken/locales'))
  assert.deepEqual(o.findings.map(f => `${f.locale} ${f.kind} ${f.key}`), ['ar missing repairs.carry', 'ar plural bag', 'ar script hero.choose', 'de placeholder repairs.mended', 'de long letter.subscribe', 'fr tag letter.text', 'hi same hero.text', 'ja empty products.meadow.note'])
  assert.match(o.findings[1].detail, /zero.*two.*few.*many/)
})
test('check: the fixed translations have no finding', () => assert.deepEqual(check(join(root, 'lab/fixed/locales')).findings, []))
test('check: folders, flat keys, missing files and broken JSON', t => {
  assert.deepEqual(checked(t, { 'en/common.json': { 'a.b': 'Save the file' }, 'en/shop.json': { c: 'Go' }, 'de/common.json': { 'a.b': 'Datei speichern' }, 'fr/common.json': '{ "a.b": ', 'fr/shop.json': { c: 'Y aller', d: 'De trop' } }),
    ['de file de/shop.json', 'fr json fr/common.json', 'fr extra d'])
})
test('check: placeholders of every kind', t => {
  const en = { a: 'Hi {name}', b: 'Hi {{ name }}', c: '%s of %(total)s', d: 'See $t(common.link)', e: 'Up to 100% done', f: 'Hi {name}', g: '%1$s and %2$s' }
  const ok = { a: 'Hallo {name}', b: 'Hallo {{name}}', c: '%s von %(total)s', d: 'Siehe $t(common.link)', e: 'Bis zu 100 % fertig', f: '{name}, hallo', g: '%2$s und %1$s' }
  assert.deepEqual(checked(t, { 'en.json': en, 'de.json': ok }), [])
  assert.deepEqual(checked(t, { 'en.json': en, 'de.json': { ...ok, a: 'Hallo {Name}', b: 'Hallo {name}', c: '%s von %(gesamt)s', d: 'Siehe $t(allgemein.link)' } }), ['de placeholder a', 'de placeholder b', 'de placeholder c', 'de placeholder d'])
})
test('check: ICU plurals follow the language', t => {
  const en = { n: '{count, plural, one {# file in {place}} other {# files in {place}}}' }
  const of = (tag, n) => checked(t, { 'en.json': en, [`${tag}.json`]: { n } })
  assert.deepEqual(of('ja', '{count, plural, other {{place}のファイル#件}}'), [])
  assert.deepEqual(of('ru', '{count, plural, one {# файл в {place}} other {# файла в {place}}}'), ['ru plural n'])
  assert.deepEqual(of('ru', '{count, plural, one {# файл в {place}} few {# файла в {place}} many {# файлов в {place}} other {# файла в {place}}}'), [])
  assert.deepEqual(of('ar', '{count, plural, =0 {لا ملفات في {place}} =1 {ملف في {place}} two {ملفان في {place}} few {# ملفات في {place}} many {# ملفًا في {place}} other {# ملف في {place}}}'), [])
  assert.deepEqual(of('de', '{count, plural, one {# Datei} other {# Dateien}}'), ['de placeholder n'])
  assert.deepEqual(of('de', '{count, plural, one {# Datei in {place} other {# Dateien in {place}}}'), ['de syntax n'])
})
test('check: i18next plurals', t => {
  const en = { bag_one: '{{count}} umbrella in {{shop}}', bag_other: '{{count}} umbrellas in {{shop}}', step_one: 'The first step' }
  assert.deepEqual(checked(t, { 'en.json': en, 'ja.json': { bag_other: '{{shop}}に傘{{count}}本', step_one: '最初の一歩' } }), [])
  assert.deepEqual(checked(t, { 'en.json': en, 'pl.json': { bag_one: '{{count}} parasol w {{shop}}', bag_few: 'parasole w {{shop}}', bag_other: '{{count}} parasola w {{shop}}', step_one: 'Pierwszy krok' } }), ['pl placeholder bag_few', 'pl plural bag'])
})
test('check: untranslated text, scripts and brands', t => {
  const en = { a: 'Send us a message', b: 'Pluvelo', c: 'Contact', d: 'OK', e: 'https://example.com/a', f: 'Open Pluvelo Cloud', g: '{n} km' }
  assert.deepEqual(checked(t, { 'en.json': en, 'ar.json': { a: 'Send us a message', b: 'Pluvelo', c: 'اتصل بنا', d: 'OK', e: en.e, f: 'افتح Pluvelo Cloud', g: '{n} km' }, 'fr.json': { ...en, a: 'Отправить нам', f: 'Ouvrir Pluvelo Cloud' } }, { keep: ['Pluvelo'] }), ['ar same a', 'fr script a'])
  assert.deepEqual(checked(t, { 'en.json': en, 'en-GB.json': en }), [])
})
test('check: ordinary keys that end in _other are not plurals', t => {
  const en = { gender_male: 'Man', gender_other: 'Another answer', contact_email: 'By email', contact_other: 'In another way', cart_other: '{{count}} things' }
  const ru = { gender_male: 'Мужчина', gender_other: 'Другой ответ', contact_email: 'По почте', contact_other: 'Другим способом' }
  assert.deepEqual(checked(t, { 'en.json': en, 'ru.json': { ...ru, cart_one: '{{count}} вещь', cart_few: '{{count}} вещи', cart_many: '{{count}} вещей', cart_other: '{{count}} вещи' } }), [])
  assert.deepEqual(checked(t, { 'en.json': en, 'ru.json': { ...ru, cart_other: '{{count}} вещи' } }), ['ru plural cart'])
})
test('check: only a form that stands for one number may leave the number out', t => {
  const en = { cart_one: '{{count}} item', cart_other: '{{count}} items', icu: '{n, plural, one {# item} other {# items}}' }
  const ru = { cart_one: '{{count}} товар', cart_few: '{{count}} товара', cart_many: '{{count}} товаров', cart_other: '{{count}} товара', icu: '{n, plural, one {# товар} few {# товара} many {# товаров} other {# товара}}' }
  assert.deepEqual(checked(t, { 'en.json': en, 'ru.json': ru }), [])
  assert.deepEqual(checked(t, { 'en.json': en, 'ru.json': { ...ru, cart_one: 'один товар', icu: ru.icu.replace('one {#', 'one {один') } }), ['ru placeholder icu', 'ru placeholder cart_one'])
  assert.deepEqual(checked(t, { 'en.json': en, 'de.json': { cart_one: 'ein Artikel', cart_other: '{{count}} Artikel', icu: '{n, plural, one {ein Artikel} other {# Artikel}}' } }), [])
})
test('check: swapped and repeated placeholders', t => {
  const en = { a: '%s has %d points', b: 'Hi {name}, {name}!', c: '%s and %s' }
  assert.deepEqual(checked(t, { 'en.json': en, 'de.json': { a: '%d Punkte hat %s', b: 'Hallo {name}!', c: '%s und %s' } }), ['de placeholder a', 'de repeat b'])
  assert.deepEqual(checked(t, { 'en.json': en, 'de.json': { a: '%2$d Punkte hat %1$s', b: '{name}, hallo {name}!', c: '%2$s und %1$s' } }), [])
  assert.equal(check(put(temp(t), { 'en.json': { b: en.b }, 'de.json': { b: 'Hallo {name}!' } })).fix, 0)
})
test('check: refuses what it cannot compare', t => {
  assert.throws(() => check(put(temp(t), { 'de.json': {} })), /No en\.json/)
  assert.throws(() => check(put(temp(t), { 'en.json': {} })), /nothing to compare/)
  assert.throws(() => check(join(root, 'nowhere')), /not a folder/)
})

// ---- pseudo and languages ----

test('pseudo: placeholders, tags and plural blocks survive', () => {
  for (const m of ['Hi {name}, <b>welcome</b> &amp; enjoy', '{n, plural, one {# item} other {# items in {place}}}', 'Up to 100% of %s and %(x)s', '$t(a.b) and {{count}}', "It''s {n, select, a {one} other {two}}"]) for (const kind of ['long', 'rtl']) {
    const holes = s => read(s).parts.filter(p => p.type !== 'text').map(p => p.s)
    assert.deepEqual(holes(pseudo(m, kind)), holes(m), pseudo(m, kind))
    assert.doesNotMatch(read(pseudo(m, kind)).parts.filter(p => p.type === 'text').map(p => p.s).join(''), /[a-z]/)
  }
  const s = 'Add your address to the list', grown = pseudo(s).length / s.length
  assert.ok(grown > 1.25 && grown < 1.6, String(grown))
})
test('pseudo: writes both files, and the source folder still passes the check', t => {
  const d = temp(t)
  cpSync(join(root, 'lab/fixed/locales'), d, { recursive: true })
  assert.equal(cli('pseudo', join(d, 'en.json')).status, 0)
  assert.ok(readdirSync(d).includes('en-XA.json') && readdirSync(d).includes('ar-XB.json'))
  assert.ok(JSON.parse(readFileSync(join(d, 'ar-XB.json'))).bag_few)
  assert.equal(check(d).findings.length, 0)
  put(d, { 'x/en/app.json': { a: 'Hello' } })
  assert.equal(cli('pseudo', join(d, 'x/en/app.json')).status, 0)
  assert.ok(readdirSync(join(d, 'x')).includes('ar-XB'))
})
test('pseudo: ordinary _other keys get no plural forms', t => {
  const d = put(temp(t), { 'en.json': { gender_male: 'Man', gender_other: 'Another', bag_other: '{{count}} things' } })
  assert.equal(cli('pseudo', join(d, 'en.json')).status, 0)
  const keys = Object.keys(JSON.parse(readFileSync(join(d, 'ar-XB.json'))))
  assert.deepEqual(keys.filter(k => k.startsWith('gender')), ['gender_male', 'gender_other'])
  assert.equal(keys.filter(k => k.startsWith('bag')).length, 6)
})
test('pseudo: nested folders, and files of others stay', t => {
  const d = put(temp(t), { 'locales/en/pages/home.json': { a: 'Hello' }, 'x/en.json': { a: 'Hello' }, 'x/ar-XB.json': { a: 'mine' } })
  for (let i = 0; i < 2; i++) assert.equal(cli('pseudo', join(d, 'locales/en/pages/home.json')).status, 0)
  assert.ok(JSON.parse(readFileSync(join(d, 'locales/en-XA/pages/home.json'))).a && JSON.parse(readFileSync(join(d, 'locales/ar-XB/pages/home.json'))).a)
  assert.deepEqual(readdirSync(join(d, 'locales/en')), ['pages'])
  const r = cli('pseudo', join(d, 'x/en.json'))
  assert.equal(r.status, 2); assert.match(r.stderr, /not written by Wordwide/)
  assert.deepEqual(readdirSync(join(d, 'x')).sort(), ['ar-XB.json', 'en.json'])
  assert.equal(JSON.parse(readFileSync(join(d, 'x/ar-XB.json'))).a, 'mine')
})
test('languages: right-to-left and file names', () => {
  for (const l of ['ar', 'he', 'fa', 'ur', 'ps', 'sd', 'ug', 'yi', 'dv', 'ckb', 'ar-XB', 'pa-PK', 'az-Arab']) assert.ok(isRtl(l), l)
  for (const l of ['en', 'tr', 'pa', 'az', 'hi', 'ja', 'ku']) assert.ok(!isRtl(l), l)
  assert.equal(localeOf('pt_BR'), 'pt-BR'); assert.equal(localeOf('zh-Hans-CN'), 'zh-Hans-CN')
  for (const n of ['common', 'index', 'qqq', 'shared']) assert.equal(localeOf(n), null, n)
})

// ---- look without a browser, and the command line ----

test('look: how a language reaches the page', () => {
  const u = 'https://example.com/about?a=1'
  assert.equal(plan(u, '?lang={locale}', 'ar').url, 'https://example.com/about?a=1&lang=ar')
  assert.equal(plan(u, '/{locale}/', 'ar').url, 'https://example.com/ar/about?a=1')
  assert.equal(plan(u, '/{locale}/', 'en', 'en').url, u)
  assert.equal(plan('https://example.com/{locale}/about', undefined, 'de').url, 'https://example.com/de/about')
  assert.deepEqual(plan(u, 'cookie:NEXT_LOCALE={locale}', 'de').cookie, { name: 'NEXT_LOCALE', value: 'de' })
  assert.deepEqual(plan(u, 'localStorage:lang={locale}', 'de').storage, { name: 'lang', value: 'de' })
  assert.equal(plan(u, 'js:setLang("{locale}")', 'de').script, 'setLang("de")')
  assert.equal(plan(u, 'header', 'de').header, 'de')
  assert.throws(() => plan(u, undefined, 'de'), /how the page learns/); assert.throws(() => plan(u, '?lang=de', 'de'), /\{locale\}/)
})
test('local server: refuses hidden files, links that lead outside and folders without a page', async t => {
  const d = put(temp(t), { 'site/index.html': 'home', 'site/.env': 'SECRET', 'site/.git/config': 'x', 'site/odd/index.html/a.txt': 'x', 'site/about.html': 'about', 'secret.txt': 'outside' })
  symlinkSync(join(d, 'secret.txt'), join(d, 'site/link.txt')); symlinkSync(join(d, 'site/index.html'), join(d, 'site/good.html'))
  const s = await serve(join(d, 'site'))
  try {
    const get = async p => { const r = await fetch(s.url + p); return [r.status, await r.text()] }
    assert.deepEqual(await get(''), [200, 'home']); assert.deepEqual(await get('about'), [200, 'about']); assert.deepEqual(await get('good.html'), [200, 'home'])
    for (const [p, status] of [['.env', 404], ['.git/config', 404], ['%2eenv', 404], ['odd/', 404], ['link.txt', 403], ['%2e%2e%2fsecret.txt', 403], ['none', 404]]) { const [got, body] = await get(p); assert.equal(got, status, p); assert.doesNotMatch(body, /SECRET|outside/) }
    if (process.platform !== 'win32' && process.getuid() !== 0) { put(d, { 'site/shut.txt': 'x' }); spawnSync('chmod', ['000', join(d, 'site/shut.txt')]); assert.equal((await get('shut.txt'))[0], 500) }
    assert.equal((await get(''))[0], 200)
  } finally { s.close() }
})
test('lab: a port in use gives one clear line', async () => {
  const s = createServer(); await new Promise(r => s.listen(0, '127.0.0.1', r))
  try {
    const r = spawnSync(process.execPath, [join(root, 'lab/server.mjs')], { encoding: 'utf8', env: { ...process.env, PORT: String(s.address().port) } })
    assert.equal(r.status, 2); assert.match(r.stderr, /^Port \d+ is in use\. .*\n$/)
  } finally { s.close() }
})
test('command line: help, exit codes and JSON', () => {
  for (const tool of ['scan', 'check', 'pseudo', 'look']) { const r = cli(tool, '--help'); assert.equal(r.status, 0); assert.match(r.stdout, new RegExp(`Usage: wordwide ${tool}`)); assert.equal(cli(tool).status, 2) }
  assert.equal(cli('--help').status, 0); assert.equal(cli('nothing').status, 2)
  assert.equal(cli('scan', 'lab/broken').status, 1); assert.equal(cli('scan', 'lab/fixed').status, 0)
  assert.equal(cli('check', 'lab/broken/locales').status, 1); assert.equal(cli('check', 'lab/fixed/locales').status, 0)
  assert.equal(cli('scan', 'nowhere').status, 2); assert.equal(cli('scan', '.', '--wrong').status, 2)
  assert.equal(JSON.parse(cli('scan', 'lab/broken', '--json').stdout).fix, 13)
  assert.equal(JSON.parse(cli('check', 'lab/broken/locales', '--json').stdout).source, 'en')
})
