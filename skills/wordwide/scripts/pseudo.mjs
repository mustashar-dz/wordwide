#!/usr/bin/env node
// Writes two fake languages that make layout problems visible before anything is translated.
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from 'node:fs'
import { join, dirname, basename, resolve, relative, sep } from 'node:path'
import { read, pluralGroups, flatten } from './lib/messages.mjs'
import { pluralForms, localeOf, languageOf } from './lib/langs.mjs'
import { options, plural, direct } from './lib/cli.mjs'

const HELP = `Usage: wordwide pseudo <source.json> [options]

Writes two pseudo-locales next to the source file:
  en-XA.json   accented letters and about 40% more text, in [brackets]. A cut bracket means cut text.
  ar-XB.json   Arabic letters without meaning, to test right-to-left before any translation exists.
If the source is locales/en/pages/home.json, they go to locales/en-XA/pages/home.json and locales/ar-XB/pages/home.json.
An existing file is replaced only if Wordwide wrote it. The key "$wordwide" marks those files.
Placeholders, tags, entities and plural blocks stay as they are.

  --out <folder>       write there instead
  --source <locale>    language of the source file (default: en)
  --json               list the files as data

Exit code: 0 written, 2 could not run.`

const plain = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
const accent = [...'ÅƁÇÐÉƑĜĤÎĴĶĻṀÑÖÞǪŔŠŢÛṼŴẊÝŽåƀçðéƒĝĥîĵķļɱñöþǫŕšţûṽŵẋýž']
const arabic = [...'ابجدهفغحيجكلمنوبقرستوفوخيزابجدهفغحيجكلمنوبقرستوفوخيز']
const swap = (s, to) => [...s.normalize('NFD').replace(/\p{M}/gu, '')].map(c => { const i = plain.indexOf(c); return i < 0 ? c : to[i] }).join('')

/** Double vowels, then letters, until the words are 40% longer. */
function longer(s) {
  let room = Math.ceil((s.match(/\p{L}/gu) || []).length * 0.4)
  let out = s.replace(/[aeiouy]/gi, c => (room-- > 0 ? c + c : c))
  if (room > 0) out = out.replace(/\p{L}(?!\p{L})/gu, c => { const n = Math.min(room, 3); room -= n; return c + c.repeat(Math.max(n, 0)) })
  return out
}

export function pseudo(msg, kind = 'long') {
  const { parts } = read(msg)
  const body = parts.map(p => (p.type !== 'text' ? p.s : kind === 'rtl' ? swap(p.s, arabic) : swap(longer(p.s), accent))).join('')
  return kind === 'long' && parts.some(p => p.type === 'text' && /\p{L}/u.test(p.s)) ? `[${body}]` : body
}

export function pseudoFile(data, kind) {
  const forms = Object.keys(pluralForms(kind === 'rtl' ? 'ar' : 'en'))
  const walk = node => {
    if (typeof node === 'string') return pseudo(node, kind)
    if (Array.isArray(node)) return node.map(walk)
    if (!node || typeof node !== 'object') return node
    const out = {}
    for (const [k, v] of Object.entries(node)) out[k] = walk(v)
    // i18next keeps plural forms in separate keys, and Arabic has more of them than English.
    for (const [base, g] of pluralGroups(Object.entries(node))) if (g.type === 'cardinal' && typeof node[g.forms.other] === 'string')
      for (const f of forms) if (!(`${base}_${f}` in node)) out[`${base}_${f}`] = walk(node[g.forms.other])
    return out
  }
  return walk(data)
}

const MARK = '$wordwide'
const ours = path => { try { return MARK in JSON.parse(readFileSync(path, 'utf8')) } catch { return false } }

/** Where the pseudo version of a file belongs: beside en.json, or in the same place below the language folder. */
export function targetOf(file, tag, { out, source = 'en' } = {}) {
  if (localeOf(basename(file).replace(/\.json$/i, ''))) return join(out || dirname(file), `${tag}.json`)
  const parts = resolve(file).split(sep), folders = parts.slice(0, -1)
  let at = folders.findLastIndex(p => localeOf(p) && languageOf(localeOf(p)) === languageOf(source))
  if (at < 0) at = folders.findLastIndex((p, i) => i === folders.length - 1 && localeOf(p))
  if (at < 0) return join(out || dirname(file), tag, basename(file)) // no language folder: make one here
  const base = parts.slice(0, at).join(sep) || sep
  return join(out || relative(process.cwd(), base) || '.', tag, ...parts.slice(at + 1))
}

export async function main(argv) {
  const o = options(argv, { out: { type: 'string' }, source: { type: 'string' } })
  if (o.help || o._.length !== 1) { console.log(HELP); return o.help ? 0 : 2 }
  const file = o._[0]
  if (!existsSync(file) || !statSync(file).isFile()) throw new Error(`${file} is not a file`)
  const data = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
  if (o.source && !localeOf(o.source)) throw new Error(`"${o.source}" is not a language code`)
  const jobs = [['en-XA', 'long'], ['ar-XB', 'rtl']].map(([tag, kind]) => ({ kind, to: targetOf(file, tag, o) }))
  const foreign = jobs.filter(j => existsSync(j.to) && !ours(j.to)).map(j => j.to)
  if (foreign.length) throw new Error(`${foreign.join(' and ')} exists and was not written by Wordwide. Move it away, or use --out`)
  const written = []
  for (const { kind, to } of jobs) {
    mkdirSync(dirname(to), { recursive: true })
    const result = pseudoFile(data, kind)
    writeFileSync(to, JSON.stringify(Array.isArray(result) ? result : { [MARK]: 'Generated pseudo-locale. Delete it before you publish.', ...result }, null, 2) + '\n')
    written.push(to)
  }
  const keys = flatten(data).size
  console.log(o.json ? JSON.stringify({ keys, written }, null, 2) : `${plural(keys, 'key')}\n${written.map(w => `  ${w}`).join('\n')}\n\nOpen the app in en-XA and ar-XB. Text that is still plain English is not in your translation files.\nDelete both files before you publish.`)
  return 0
}
direct(import.meta.url, main)
