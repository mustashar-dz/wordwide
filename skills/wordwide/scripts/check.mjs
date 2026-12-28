#!/usr/bin/env node
// Compares translation files with the source language.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { localeOf, languageOf, scriptOf, letterOf, pluralForms, isPseudo, nameOf } from './lib/langs.mjs'
import { read, wordsOf, tagFault, flatten, pluralKey, pluralGroups } from './lib/messages.mjs'
import { options, list, plural, cut, direct } from './lib/cli.mjs'

const HELP = `Usage: wordwide check <locales folder> [options]

Compares every translation with the source language: missing keys, changed placeholders, missing plural
forms, broken tags, empty or untranslated text, wrong script, and text that became much longer.
Reads JSON, nested or flat, as locales/ar.json or locales/ar/common.json.

  --source <locale>   the language you write in (default: en)
  --only <a,b>        check only these languages
  --keep <a,b>        names that stay the same in every language, such as brands
  --json              data instead of text

Exit code: 0 nothing to fix, 1 something to fix, 2 could not run. "review" alone gives 0.`

export const KINDS = {
  json: ['fix', 'Not valid JSON'],
  file: ['fix', 'Missing file'],
  missing: ['fix', 'Missing key'],
  empty: ['fix', 'Empty translation'],
  placeholder: ['fix', 'Placeholder changed'],
  plural: ['fix', 'Plural form missing'],
  syntax: ['fix', 'Message cannot be read'],
  tag: ['fix', 'Tags broken or changed'],
  script: ['fix', 'Wrong script'],
  same: ['fix', 'Not translated'],
  'same-short': ['review', 'Same as the source'],
  repeat: ['review', 'Placeholder used more or less often'],
  extra: ['review', 'Key that the source does not have'],
  long: ['review', 'Much longer than the source'],
}

function jsonFiles(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(e =>
    e.isDirectory() ? jsonFiles(join(dir, e.name)) : e.name.endsWith('.json') ? [join(dir, e.name)] : [])
}

/** { ar: { files: Map(name -> path) } }, for ar.json and for ar/*.json. */
function findLocales(root) {
  const found = {}
  const add = (tag, name, path) => { (found[tag] ??= new Map()).set(name, path) }
  for (const e of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, e.name)
    if (e.isDirectory()) { const tag = localeOf(e.name); if (tag) for (const f of jsonFiles(path)) add(tag, relative(path, f).split(sep).join('/'), f) }
    else if (e.name.endsWith('.json')) { const tag = localeOf(e.name.slice(0, -5)); if (tag) add(tag, '', path) }
  }
  return found
}

/** %s and %d without a number are filled in by position, so they get the number they stand for. */
const holesOf = parts => { let n = 0; return parts.filter(p => p.type === 'hole' && p.id !== '#').map(p => (/^%(?![\d]+\$|\()/.test(p.id) ? p.id.replace('%', `%${++n}$`) : p.id)) }
const difference = (a, b) => { const rest = [...b]; return a.filter(x => { const i = rest.indexOf(x); if (i < 0) return true; rest.splice(i, 1); return false }) }
/** Columns on screen: Chinese, Japanese and Korean letters take two, combining marks take none. */
const width = s => [...s].reduce((n, c) => n + (/\p{M}/u.test(c) ? 0 : /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\u3000-\u303f\uff00-\uffef]/u.test(c) ? 2 : 1), 0)

/** Rules for one message. `form` is set when it is one form of a plural. Returns [kind, detail] pairs. */
function compare(source, target, tag, sourceTag, keep, form) {
  const out = []
  const a = read(source), b = read(target)
  if (b.error && !a.error) return [['syntax', b.error]]

  // Names used by the message. A plural may leave the number out: Arabic says "two umbrellas" in one word.
  const names = m => [...new Set([...holesOf(m.parts), ...m.plurals.map(p => `{${p.name}}`)])]
  // A form that stands for one number only may say it in words. Russian "one" is also 21 and 31, so it may not.
  const single = (f, type) => f === 'zero' || pluralForms(tag, type)[f]?.length === 1
  const nested = a.plurals.length || b.plurals.length
  const from = names(a), to = names(b)
  let lost = difference(from, to), added = difference(to, from)
  if (form) {
    const number = /^\W*count\W*$|^%\S*[du]$/
    if (single(form.form, form.type)) lost = lost.filter(x => !number.test(x))
    added = added.filter(x => !number.test(x))
  }
  if (lost.length || added.length) out.push(['placeholder', [lost.length && `lost ${lost.join(' ')}`, added.length && `added ${added.join(' ')}`].filter(Boolean).join(', ')])
  else if (!nested) {
    const times = m => JSON.stringify(holesOf(m.parts).sort())
    if (!form && times(a) !== times(b)) out.push(['repeat', `${holesOf(a.parts).join(' ')} in the source, ${holesOf(b.parts).join(' ')} here`])
  }
  for (const p of b.plurals.filter(p => p.type !== 'select')) {
    const twin = a.plurals.find(x => x.name === p.name && x.type === p.type), number = parts => parts.some(x => x.id === '#' || x.id === `{${p.name}}`)
    if (!twin?.forms.other || !number(twin.forms.other)) continue
    const without = Object.keys(p.forms).filter(f => f[0] !== '=' && !number(p.forms[f]) && pluralForms(tag, p.type === 'plural' ? 'cardinal' : 'ordinal')[f] && !single(f, p.type === 'plural' ? 'cardinal' : 'ordinal'))
    if (without.length) out.push(['placeholder', `lost the number in ${without.join(', ')}`])
  }

  for (const p of b.plurals.filter(p => p.type !== 'select')) {
    const type = p.type === 'plural' ? 'cardinal' : 'ordinal'
    const gone = Object.entries(pluralForms(tag, type)).filter(([f, samples]) => !p.forms[f] && !(samples.length < 5 && samples.every(n => p.forms[`=${n}`])))
    if (!p.forms.other && !gone.some(([f]) => f === 'other')) gone.push(['other', []])
    if (gone.length) out.push(['plural', `${p.name} needs ${gone.map(([f, n]) => f + (n.length ? ` (${n.slice(0, 3).join(', ')}${n.length > 3 ? '...' : ''})` : '')).join(', ')}`])
  }
  for (const p of b.plurals.filter(p => p.type === 'select')) {
    const twin = a.plurals.find(x => x.type === 'select' && x.name === p.name)
    const gone = twin ? difference(Object.keys(twin.forms), Object.keys(p.forms)) : []
    if (gone.length) out.push(['syntax', `the choice ${gone.join(', ')} of ${p.name} is gone`])
  }

  const tags = m => m.parts.filter(p => p.type === 'tag').map(p => p.id)
  const ta = tags(a), tb = tags(b), fault = tagFault(b.parts)
  if (fault && !tagFault(a.parts)) out.push(['tag', fault])
  else if (!nested) {
    const gone = difference(ta, tb), more = difference(tb, ta)
    if (gone.length || more.length) out.push(['tag', [gone.length && `lost ${gone.join(' ')}`, more.length && `added ${more.join(' ')}`].filter(Boolean).join(', ')])
  } else {
    const gone = [...new Set(ta)].filter(x => !tb.includes(x))
    if (gone.length) out.push(['tag', `lost ${gone.join(' ')}`])
  }

  let words = wordsOf(b.parts), sourceWords = wordsOf(a.parts)
  for (const k of keep) { words = words.replaceAll(k, ' '); sourceWords = sourceWords.replaceAll(k, ' ') }
  const count = (words.match(/\p{L}[\p{L}\p{M}'’-]+/gu) || []).length
  const otherScript = scriptOf(tag) !== scriptOf(sourceTag)
  if (words.trim() === sourceWords.trim() && languageOf(tag) !== languageOf(sourceTag)) {
    if (count >= 3) out.push(['same', `"${cut(target)}"`])
    else if (count === 2 || (count === 1 && otherScript && /\p{L}{4}/u.test(words) && /\p{Ll}/u.test(words))) out.push(['same-short', `"${cut(target)}"`])
  } else {
    const own = letterOf(tag)
    const letters = words.match(/\p{L}/gu)?.length || 0, right = own ? words.match(own)?.length || 0 : letters
    if (own && right === 0 && (words.match(/\p{L}{3,}/gu) || []).length >= (scriptOf(tag) === 'Latn' ? 1 : 2)) out.push(['script', `${nameOf(tag)} text without one ${scriptOf(tag) === 'Latn' ? 'Latin' : nameOf(tag)} letter: "${cut(target)}"`])
    if (!nested && letters) {
      const w0 = width(sourceWords.trim()), w1 = width(words.trim())
      if (w1 - w0 > 12 && w1 > w0 * (w0 < 12 ? 2.5 : 1.8)) out.push(['long', `${w0} to ${w1} columns: "${cut(target)}"`])
    }
  }
  return out
}

export function check(root, { source = 'en', only = [], keep = [] } = {}) {
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`${root} is not a folder`)
  const tagOf = s => { const t = localeOf(s); if (!t) throw new Error(`"${s}" is not a language code`); return t }
  const sourceTag = tagOf(source), wanted = only.map(tagOf)
  const found = findLocales(root)
  if (!found[sourceTag]) throw new Error(`No ${sourceTag}.json and no ${sourceTag}/ folder in ${root}. Found: ${Object.keys(found).join(', ') || 'no language'}`)
  const gone = wanted.filter(t => !found[t])
  if (gone.length) throw new Error(`No file for ${gone.join(', ')}`)
  const tags = Object.keys(found).filter(t => t !== sourceTag && !isPseudo(t) && (!wanted.length || wanted.includes(t))).sort()
  if (!tags.length) throw new Error(`Only ${sourceTag} was found in ${root}: nothing to compare`)

  const findings = []
  const report = (locale, kind, file, key, detail) => findings.push({ locale, level: KINDS[kind][0], kind, file: relative(root, file).split(sep).join('/'), key, detail })
  const load = (tag, path) => {
    try {
      const data = JSON.parse(readFileSync(path, 'utf8').replace(/^\uFEFF/, ''))
      if (!data || typeof data !== 'object') throw new Error('the file holds no keys')
      return flatten(data)
    } catch (e) { report(tag, 'json', path, null, e.message); return null }
  }

  let keys = 0
  for (const [name, sourcePath] of found[sourceTag]) {
    const from = load(sourceTag, sourcePath)
    if (!from) continue
    keys += from.size
    const groups = pluralGroups(from)
    const groupOf = k => { const p = pluralKey(k); return p && groups.get(p.base) && p }

    for (const tag of tags) {
      const path = found[tag].get(name)
      if (!path) {
        if ([...found[tag].keys()].includes('') !== (name === '')) continue
        report(tag, 'file', join(root, tag, name), null, plural(from.size, 'key')); continue
      }
      const to = load(tag, path)
      if (!to) continue
      const say = (kind, key, detail) => report(tag, kind, path, key, detail)
      const one = (key, sourceText, form) => {
        const text = to.get(key)
        if (typeof sourceText !== 'string') return
        if (text === null || (typeof text === 'string' && !text.trim())) { if (sourceText.trim()) say('empty', key, `source: "${cut(sourceText)}"`); return }
        if (typeof text !== 'string') return
        for (const [kind, detail] of compare(sourceText, text, tag, sourceTag, keep, form)) say(kind, key, detail)
      }
      for (const [key, text] of from) {
        if (groupOf(key)) continue
        if (!to.has(key)) say('missing', key, `source: "${cut(String(text))}"`)
        else one(key, text)
      }
      for (const [base, g] of groups) {
        const has = f => to.has(`${base}_${f}`)
        const need = Object.entries(pluralForms(tag, g.type)).filter(([f]) => !has(f))
        if (!Object.keys(g.forms).some(has) && !['zero', 'one', 'two', 'few', 'many', 'other'].some(has)) { say('missing', `${base}_*`, `source: "${cut(String(from.get(g.forms.other)))}"`); continue }
        if (need.length) say('plural', base, `needs ${need.map(([f, n]) => `${f} (${n.slice(0, 3).join(', ')}${n.length > 3 ? '...' : ''})`).join(', ')}`)
        for (const f of ['zero', 'one', 'two', 'few', 'many', 'other']) if (has(f)) one(`${base}_${f}`, from.get(g.forms[f] || g.forms.other), { form: f, type: g.type })
      }
      for (const key of to.keys()) if (!from.has(key) && !groupOf(key)) say('extra', key, `"${cut(String(to.get(key)))}"`)
    }
  }
  const order = Object.keys(KINDS)
  findings.sort((a, b) => a.locale.localeCompare(b.locale) || order.indexOf(a.kind) - order.indexOf(b.kind))
  return { source: sourceTag, locales: tags, keys, fix: findings.filter(f => f.level === 'fix').length, review: findings.filter(f => f.level === 'review').length, findings }
}

export function format(o) {
  const L = [`${plural(o.keys, 'key')} in ${o.source}, ${plural(o.locales.length, 'translation')}: ${o.fix} to fix, ${o.review} to review`]
  for (const tag of [...new Set([o.source, ...o.locales])]) {
    const mine = o.findings.filter(f => f.locale === tag)
    if (tag === o.source && !mine.length) continue
    L.push('', `${tag}  ${nameOf(tag)}${mine.length ? '' : '  ok'}`)
    for (const f of mine) L.push(`  ${f.level.padEnd(6)}  ${KINDS[f.kind][1]}: ${f.key ?? f.file}`, `          ${f.detail}`)
  }
  L.push('', 'This compares form, not meaning. A person who speaks the language still has to read the text.')
  return L.join('\n')
}

export async function main(argv) {
  const o = options(argv, { source: { type: 'string' }, only: { type: 'string' }, keep: { type: 'string' } })
  if (o.help || o._.length !== 1) { console.log(HELP); return o.help ? 0 : 2 }
  const result = check(o._[0], { source: o.source, only: list(o.only), keep: list(o.keep) })
  console.log(o.json ? JSON.stringify(result, null, 2) : format(result))
  return result.fix ? 1 : 0
}
direct(import.meta.url, main)
