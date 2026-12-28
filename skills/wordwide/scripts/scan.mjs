#!/usr/bin/env node
// Reads source code and lists what will not translate, or will break in another language.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, sep, extname, basename, resolve } from 'node:path'
import { readJs, readHtml, readCss } from './lib/parse.mjs'
import { localeOf, languageOf, isRtl } from './lib/langs.mjs'
import { options, list, plural, cut, direct } from './lib/cli.mjs'

const HELP = `Usage: wordwide scan <folder or file> [options]

Finds text that is written straight into the code, and code that breaks in other languages.
Reads HTML, JS, TS, JSX, TSX, Vue, Svelte, CSS, SCSS and Less.

  --source <locale>   the language the code is written in (default: en)
  --keep <a,b>        names that are never translated, such as brands
  --skip <a,b>        files or folders to leave out, relative to the folder
  --all               show every line, not only the first 8 of each kind
  --json              data instead of text

Put "wordwide-ignore" in a comment on a line, or on the line above, to silence it.
Exit code: 0 nothing to fix, 1 something to fix, 2 could not run. "review" alone gives 0.`

export const KINDS = {
  text: ['fix', 'Text written in the code'],
  attribute: ['fix', 'Attribute written in the code'],
  message: ['fix', 'Message written in the code'],
  maybe: ['review', 'Probably text for people'],
  concat: ['fix', 'Sentence built from pieces'],
  plural: ['fix', 'Home-made plural'],
  lang: ['fix', 'Page without a language'],
  dir: ['fix', 'Right-to-left page without a direction'],
  css: ['fix', 'CSS that does not turn around in right-to-left'],
  tailwind: ['fix', 'Class that does not turn around in right-to-left'],
  format: ['fix', 'Date or number without a language'],
  'no-dir': ['review', 'Nothing in the code sets the direction'],
  position: ['review', 'left or right position'],
  spacing: ['review', 'letter-spacing pulls joined letters apart'],
  uppercase: ['review', 'Capitals do not exist in many scripts'],
  'fixed-locale': ['review', 'Format tied to one language'],
}

const SKIP_DIR = /^(node_modules|bower_components|vendor|dist|build|out|coverage|__tests__|__mocks__|__snapshots__|storybook-static|\..+)$/
const SKIP_FILE = /\.(test|spec|stories|story|min|bundle|config)\.\w+$|\.d\.ts$|-min\.(js|css)$/i
const READ = new Set(['.html', '.htm', '.js', '.mjs', '.cjs', '.jsx', '.ts', '.tsx', '.vue', '.svelte', '.css', '.scss', '.less'])
const ATTRS = new Set(['placeholder', 'title', 'alt', 'aria-label', 'aria-description', 'aria-placeholder', 'aria-roledescription', 'aria-valuetext'])
// Component properties and object keys that usually hold text: label, helperText, confirmText, emptyTitle
const TEXT_KEY = /^(?:label|heading|header|title|subtitle|subheading|subheader|headline|tagline|description|caption|tooltip|hint|message|text|summary|legend|cta|placeholder|alt|error|question|answer)$|[a-z](?:Text|Label|Title|Subtitle|Message|Placeholder|Description|Heading|Caption|Tooltip|Hint)$/
// Where a string is a name or a setting, however much it looks like a sentence
const NOT_TEXT_KEY = /^(?:key|id|href|src|url|path|d|style|cssText|transform|font|fontFamily|background|boxShadow|transition|animation|gridTemplate\w*|viewBox|displayName|type|kind|variant|role|rel|media|sizes|accept|pattern|format|query|sql|selector|userAgent|testID|testId|className|class|event|eventName|action)$/i
const COMMON = new Set('en ar fr de es ja zh pt it ru hi tr ko he fa ur nl pl sv uk cs el vi th'.split(' '))
const META = /^(?:description|og:title|og:description|og:image:alt|og:site_name|twitter:title|twitter:description|twitter:image:alt)$/i
const T_CALL = /^(?:.*\.)?(?:t|\$t|\$_|_|__|i18n|tc|\$tc|te|gettext|ngettext|translate|formatMessage|msg|trans)$/

// ---- What counts as text for people ----

export function human(s, keep = []) {
  let t = s.replace(/&(?:#\w+|\w+);/g, ' ').replace(/\s+/g, ' ').trim()
  if (/^(©|\(c\))/i.test(t) || /^&copy;/.test(s.trim())) t = t.split(/[.|·]\s/).slice(1).join(' ')
  for (const k of keep) t = t.replaceAll(k, ' ')
  t = t.replace(/%%\w+%%|\b__\w+__\b|\[\[\w+\]\]/g, ' ')
  if (/\{[^{}]*[\w-]+\s*:[^{}]*\}/.test(t)) return false // CSS or JSON
  if (/^#(?:include|define|if|ifdef|ifndef|endif|extension|version)\b|\b(?:void main|uniform \w+|vec[234]\()/.test(t)) return false // shader code
  t = t.replace(/\b(?:https?:\/\/|www\.)\S+|\S+@\S+\.\w+|\b[\w-]+\.(?:com|org|net|io|dev|app|js|ts|css|html|json|md|png|svg)\b/gi, ' ').trim()
  t = t.replace(/(?<![\p{L}\d])\d[\d.,]*\s?(?:px|em|rem|vh|vw|ms|s|kb|mb|gb|km|cm|mm|kg|g|ml|h|min|x|k)\b\+?/giu, ' ').replace(/^[^\p{L}]+|[^\p{L}\p{M}\d.!?]+$/gu, '')
  if (!/\p{L}{2}/u.test(t)) return false
  if (/^[\p{Lu}\d][\p{Lu}\d.&/+-]{0,5}$/u.test(t)) return false // API, USD, H1
  if (!t.includes(' ') && (/^\w+-\w+-[\w-]+$/.test(t) && t === t.toLowerCase() || /[_\\/=<>{}|]|\w\.\w|[a-z][A-Z]|^[-#.@]|--/.test(t))) return false // a key, a path, an id
  return true
}
const START = /^["“«„'¿¡(]*[\p{Lu}\p{Lo}]/u
/** Several words that begin like a sentence. Title Case alone may be a font or a product, so it needs a telling key. */
function prose(s) {
  const t = s.trim(), words = t.match(/\p{L}[\p{L}\p{M}'’-]*/gu) || []
  return words.length >= 2 && START.test(t) && !/[{}<>=;_\\|`]|:\/\/|\w\/\w+\/|\bsans-serif\b|\bserif\b|\bmonospace\b|^[A-Z]+ [/*]|^(?:SELECT|INSERT|UPDATE|DELETE|CREATE|WITH) |^Mozilla\/|^(?:Bearer|Basic) /.test(t)
    && (words.slice(1).some(w => /^\p{Ll}{2}/u.test(w)) || /\p{Lo}/u.test(t))
}
const HOLE = '\u0000'
/** A sentence with a hole in it, such as "You have " + n + " items". Class names, URLs and code are not sentences. */
function sentence(whole) {
  const t = whole.join(HOLE), pieces = whole
  if (/[={}<>_\\#]|:\/\/|[\w-]\/|--|;\s*$|\b\w+\(|\$|\w-\u0000|\u0000-\w|^\s*[.@[]/.test(t.replace(/\$\u0000/g, HOLE))) return false
  const around = pieces.some((p, i) => (i > 0 && /^\s?[\p{L}'’]/u.test(p) && /^ |^['’]s\b/.test(p)) || (i < pieces.length - 1 && /\p{L}[,:]?\s$/u.test(p)))
  const words = t.replaceAll(HOLE, ' ').match(/(?<![\w-])\p{L}[\p{L}'’]+(?![\w-])/gu) || []
  return around && (words.length >= 2 || (words.length === 1 && /^\p{Lu}\p{Ll}/u.test(words[0])))
}

/** Cut a string of HTML where one block ends and the next begins. Inline tags stay part of the sentence. */
function blocks(pieces) {
  if (!pieces.some(p => /<[a-z/]/i.test(p))) return [pieces]
  return pieces.join(HOLE).replace(/<\/?(?:b|i|em|strong|a|small|bdi|mark|u|s|sup|sub)\b[^<>]*>/gi, '').replace(/<[^<>]*(?:>|$)|^[^<>]*>/g, '\n').split('\n').map(s => s.split(HOLE))
}

// ---- Classes and CSS ----

const SIDE = { left: 'start', right: 'end' }
const CORNER = { 'top-left': 'start-start', 'top-right': 'start-end', 'bottom-left': 'end-start', 'bottom-right': 'end-end' }
const CLASS = [
  [/^(-?)(scroll-)?(m|p)(l|r)-(.+)$/, m => [`${m[2] || ''}${m[3]}`, m[4] === 'l' ? 'left' : 'right', m[5], `${m[1]}${m[2] || ''}${m[3]}${m[4] === 'l' ? 's' : 'e'}-${m[5]}`]],
  [/^(-?)(left|right)-((?:\d|\[|px$|full$|auto$|\().*|px|full|auto)$/, m => ['inset', m[2], m[3], `${m[1]}${SIDE[m[2]]}-${m[3]}`]],
  [/^border-(l|r)(-.+)?$/, m => ['border', m[1] === 'l' ? 'left' : 'right', m[2] || '', `border-${m[1] === 'l' ? 's' : 'e'}${m[2] || ''}`]],
  [/^rounded-(l|r|tl|tr|bl|br)(-.+)?$/, m => [`rounded-${m[1].length > 1 ? m[1][0] : ''}`, m[1].endsWith('l') ? 'left' : 'right', m[2] || '', `rounded-${{ l: 's', r: 'e', tl: 'ss', tr: 'se', bl: 'es', br: 'ee' }[m[1]]}${m[2] || ''}`]],
  [/^(text|float|clear)-(left|right)$/, m => [m[1], m[2], '', `${m[1]}-${SIDE[m[2]]}`]],
]
export function classFaults(value) {
  const all = value.split(/\s+/).filter(Boolean).map(c => {
    const parts = c.split(/:(?![^[]*\])/), last = parts.pop().replace(/^!|!$/g, '')
    for (const [re, make] of CLASS) { const m = re.exec(last); if (m) { const [prop, side, v, to] = make(m); return { c, variant: parts.join(':'), prop, side, v, minus: last[0] === '-', to: [...parts, to].join(':') } } }
    return null
  }).filter(Boolean)
  const centred = /-translate-x-1\/2/.test(value), directed = /(?:^|[\s:])(?:rtl|ltr):/.test(value)
  return all.filter(a => !/\b(?:rtl|ltr)\b/.test(a.variant) && !directed
    && !(a.prop === 'inset' && (centred || a.v === 'auto' || (a.v === '0' && /(?:^|\s)w-(?:full|screen)(?:\s|$)/.test(value))))
    && !all.some(b => b !== a && b.variant === a.variant && b.prop === a.prop && b.side !== a.side && b.v === a.v && b.minus === a.minus))
}

/** The logical version of a CSS declaration, or null when it is fine. */
function logical(prop, value) {
  let m
  if ((m = /^(scroll-)?(margin|padding)-(left|right)$/.exec(prop))) return `${m[1] || ''}${m[2]}-inline-${SIDE[m[3]]}`
  if ((m = /^border-(left|right)(-\w+)?$/.exec(prop))) return `border-inline-${SIDE[m[1]]}${m[2] || ''}`
  if ((m = /^border-(top|bottom)-(left|right)-radius$/.exec(prop))) return `border-${CORNER[`${m[1]}-${m[2]}`]}-radius`
  if (/^(left|right)$/.test(prop)) return `inset-inline-${SIDE[prop]}`
  if (/^(text-align|float|clear)$/.test(prop) && SIDE[value]) return prop === 'text-align' ? `text-align: ${SIDE[value]}` : `${prop}: inline-${SIDE[value]}`
  return null
}
const other = s => s.replace(/left|right/, x => (x === 'left' ? 'right' : 'left'))
const family = d => (/^(left|right)$/.test(d.prop) ? 'inset' : d.prop.replace(/-(left|right)/, ''))
const ZERO = /^-?0[a-z%]*$/
const DIRECTED = /\[dir|:dir\(|:lang\(|\[lang|(?:^|[\s.])(?:is-)?(?:rtl|ltr)\b|html\.ar\b/i

export function cssFaults(rules) {
  const out = []
  // What a right-to-left or language rule already takes care of, by the end of its selector.
  const covered = new Map()
  const tails = r => r.selector.split(/,(?![^(]*\))/).map(s => s.trim().replace(/\s+/g, ' '))
  const context = r => [...r.parents, r.selector]
  const directed = r => context(r).some(s => DIRECTED.test(s))
  for (const r of rules) if (directed(r)) for (const s of tails(r)) {
    const tail = s.replace(/(?:html|body|:root)?(?:\[(?:dir|lang)[^\]]*\]|:dir\([^)]*\)|:lang\([^)]*\)|\.(?:is-)?(?:rtl|ltr)\b)/gi, '').trim()
    const set = covered.get(tail) ?? covered.set(tail, new Set()).get(tail)
    for (const d of r.decls) set.add(family(d))
  }
  const everywhere = prop => [...covered].some(([tail, set]) => set.has(prop) && /^(|\*|body|html|:root|&)$|\*/.test(tail))
  for (const r of rules) {
    if (directed(r) || context(r).some(s => /^@(?:[\w-]+-)?(keyframes|font-face|page|property)|^@media print/i.test(s))) continue
    const get = p => r.decls.findLast(d => d.prop === p)?.value
    const mine = tails(r)
    const handled = fam => mine.every(s => covered.get(s)?.has(fam))
    if (get('direction') === 'ltr') continue // a deliberate left-to-right island: code, phone numbers
    const half = get('left') === '50%' || get('right') === '50%'
    const centred = /translate(?:x|3d)?\(\s*-50%/.test(get('transform') || '') || /^-50%/.test(get('translate') || '')
    for (const d of r.decls) {
      const to = logical(d.prop, d.value)
      if (/safe-area-inset/.test(d.value)) continue // the notch does not change sides
      if (to) {
        const opposite = get(other(d.prop))
        if (/^(left|right)$/.test(d.prop)) {
          const twin = opposite ?? null
          if (/^(auto|50%|inherit|initial|unset)$/.test(d.value) || centred || twin === d.value || (ZERO.test(d.value) && /^(100%|100vw)$/.test(get('width') || get('min-width') || ''))) continue
          if (!handled('inset')) out.push({ kind: 'position', pos: d.pos, text: `${d.prop}: ${cut(d.value, 30)}`, fix: `${to}, unless it is only decoration` })
          continue
        }
        if (/-(left|right)/.test(d.prop) && opposite === d.value) continue
        if (/^(border-(left|right)(-width|-style)?|border-\w+-(left|right)-radius|(margin|padding)-(left|right))$/.test(d.prop) && (ZERO.test(d.value) || d.value === 'none')) continue
        if (handled(family(d)) || (half && /^margin/.test(d.prop))) continue
        out.push({ kind: 'css', pos: d.pos, text: `${d.prop}: ${cut(d.value, 30)}`, fix: to })
      } else if (/^(margin|padding)$/.test(d.prop)) {
        const v = d.value.match(/(?:[\w-]+\([^()]*(?:\([^()]*\)[^()]*)*\)|[^\s()]+)/g) || []
        if (v.length === 4 && v[1] !== v[3] && !(half && d.prop === 'margin') && !handled(d.prop) && !handled(`${d.prop}-inline`)) out.push({ kind: 'css', pos: d.pos, text: `${d.prop}: ${cut(d.value, 30)}`, fix: `${d.prop}-block and ${d.prop}-inline: ${v[3]} ${v[1]}` })
      } else if (d.prop === 'letter-spacing' && !/^(normal|0\w*|inherit|initial|unset)$/.test(d.value)) {
        if (!handled('letter-spacing') && !everywhere('letter-spacing')) out.push({ kind: 'spacing', pos: d.pos, text: `letter-spacing: ${cut(d.value, 30)}`, fix: 'letter-spacing: 0 for :lang(ar) and other joined scripts' })
      } else if (d.prop === 'text-transform' && d.value === 'uppercase') {
        if (!handled('text-transform') && !everywhere('text-transform')) out.push({ kind: 'uppercase', pos: d.pos, text: 'text-transform: uppercase', fix: 'show the emphasis with weight, size or colour as well' })
      }
    }
  }
  return out
}

// ---- JavaScript ----

const MESSAGE_CALL = /^(?:window\.)?(?:alert|confirm|prompt)$|^(?:.*\.)?(?:toast|showToast|addToast|notify|enqueueSnackbar|showSnackbar|snackbar|flash|showNotification|showMessage|showError|showAlert)(?:\.(?:success|error|info|warning|warn|loading|message|show|add|open))?$|^(?:message|notification)\.(?:success|error|info|warning|loading|open)$|^Swal\.fire$/i
const NOT_SHOWN = /^(?:console\.\w+|(?:\w*\.)?(?:log|logger|debug)(?:\.\w+)?|(?:new )?(?!set)\w*Error|assert(?:\.\w+)?|invariant|warning|require|import|fetch|(?:.*\.)?(?:querySelector(?:All)?|getElementById|matchMedia|addEventListener|getItem|setItem|removeItem|test|match|classList\.\w+|querySelector|closest|matches|write|rule|insertRule|query|exec|prepare|raw|postMessage|join|split|track|capture|captureMessage))$/
const CLASS_NAME = /^(?:class|className|classList|cls|classes|cn|clsx|cx|classNames|classnames|cva|tv|twMerge|twJoin|tw)$/
const SHOWN = new Set(['textContent', 'innerText', 'placeholder', 'title', 'alt', 'ariaLabel', 'innerHTML', 'outerHTML'])
const COUNT = /count|length|total|qty|quantity|num|size|items|^n$|^left$|remaining/i
const DATE_PATTERN = /^(?:[MDYdy]{1,4}[/.-]){1,2}[MDYdy]{1,4}\b/
const NO_TEXT = new Set(['code', 'pre', 'kbd', 'samp', 'script', 'style', 'Trans', 'FormattedMessage', 'FormattedHTMLMessage', 'Translate', 'T', 'Code', 'CodeBlock', 'SyntaxHighlighter'])

/** Does this token say something to a person, now that it stands at the end of `x === 1 ? a : b`? */
const said = t => (t?.t === 'str' || t?.t === 'tpl' ? t.v.trim() : null)

/** Two values side by side: the line ended without a semicolon. */
const newStatement = (a, b) => ['word', 'str', 'num', 'tpl'].includes(b.t) && (['str', 'num', 'tpl'].includes(a.t) || [')', ']', '}'].includes(a.v) || (a.t === 'word' && !/^(new|await|typeof|void)$/.test(a.v) && b.t !== 'tpl'))

function jsFaults(tokens, { keep, say, ui, strings = ui }) {
  // const texts = { en: {...}, fr: {...} } is a dictionary already
  const tongues = new Set(tokens.filter((t, k) => (t.t === 'word' || t.t === 'str') && COMMON.has(t.v) && tokens[k + 1]?.v === ':').map(t => t.v))
  const show = (kind, pos, text, fix) => say(kind, pos, text, fix)
  const calleeAt = (toks, k) => { // the name before an opening bracket: toast.success, new Intl.NumberFormat
    let j = k - 1, name = ''
    if (toks[j]?.v === '?.') j--
    while (toks[j]?.t === 'word') { name = toks[j].v + name; if (toks[j - 1]?.v === '.' || toks[j - 1]?.v === '?.') { name = '.' + name; j -= 2; if (toks[j]?.v === ')' || toks[j]?.v === ']') break } else { j--; break } }
    if (toks[j]?.t === 'word' && toks[j].v === 'new') name = `new ${name}`
    return name
  }
  /** Walk one list of tokens. `ctx` tells what is around it. */
  const visit = (toks, ctx) => {
    const calls = [], elements = [...ctx.elements], keys = []
    const muted = () => ctx.muted || calls.some(c => NOT_SHOWN.test(c) || T_CALL.test(c)) || elements.some(e => e.silent)
    const inClass = () => ctx.cls || calls.some(c => CLASS_NAME.test(c.split('.').pop()))
    let done = -1 // tokens up to here belong to a joined sentence already read
    let owner = null // the property or variable that receives the value
    for (let k = 0; k < toks.length; k++) {
      const t = toks[k], next = toks[k + 1], prev = toks[k - 1]
      if (t.t === 'op') {
        if (t.v === '(') calls.push(calleeAt(toks, k))
        else if (t.v === ')') calls.pop()
        else if (t.v === '{' || t.v === '[') keys.push(prev?.v === ':' ? toks[k - 2]?.v : null)
        else if (t.v === '}' || t.v === ']') keys.pop()
        else if (t.v === '=' || t.v === '+=' || t.v === ':') owner = prev?.v ?? null
        else if (t.v === ';' || t.v === ',') owner = null
      }
      // Home-made plural: count === 1 ? "item" : "items"
      if (t.t === 'op' && /^([!=]==?|>)$/.test(t.v) && next?.v === '1') {
        let j = k + 2
        while (toks[j]?.v === ')') j++
        if (toks[j]?.v === '?') {
          const a = said(toks[j + 1]), b = toks[j + 2]?.v === ':' ? said(toks[j + 3]) : null
          const counted = COUNT.test(prev?.v || '') || (prev?.v === ')' && COUNT.test(toks[k - 3]?.v || ''))
          if (a !== null && b !== null && !inClass() && !muted()) {
            let same = 0
            while (same < Math.min(a.length, b.length) && a[same] === b[same]) same++
            const ending = (!a || !b) && /^(s|es|ies|n|en|e|x)$/i.test(a || b)
            const alike = same >= 3 && Math.max(a.length, b.length) - same <= 3 && !/[-_/#]/.test(a + b)
            const words = counted && human(a || b, keep) && (/\s/.test(a + b) || (alike && a && b))
            if (ending || (alike && counted) || words) { show('plural', t.pos, `${prev?.v ?? ''} ${t.v} 1 ? "${cut(a, 20)}" : "${cut(b, 20)}"`, 'use the plural forms of the i18n library, or Intl.PluralRules'); done = Math.max(done, j + 3) }
          }
        }
      }
      if (t.t === 'word' && next?.v === '(') {
        const arg = toks[k + 2], method = prev?.v === '.' || prev?.v === '?.'
        const none = arg?.v === ')' || arg?.v === 'undefined' || (arg?.t === 'op' && arg.v === '[' && toks[k + 3]?.v === ']')
        const isFormat = (method && /^toLocale(Date|Time)?String$/.test(t.v)) || (/^(NumberFormat|DateTimeFormat|RelativeTimeFormat|ListFormat)$/.test(t.v) && toks[k - 2]?.v === 'Intl')
        if (isFormat && none && toks[k + 4]?.v !== 'resolvedOptions') show('format', t.pos, `${t.v}()`, 'pass the language of the page')
        else if (isFormat && arg?.t === 'str' && localeOf(arg.v) && [')', ','].includes(toks[k + 3]?.v)) show('fixed-locale', t.pos, `${t.v}("${arg.v}")`, 'pass the language of the page')
        else if (method && t.v === 'format' && arg?.t === 'str' && DATE_PATTERN.test(arg.v)) show('fixed-locale', t.pos, `format("${arg.v}")`, 'the order of day, month and year changes with the language')
      }
      if (t.t === 'word' && next?.v === ':' && /^(margin|padding)(Left|Right)$|^border(Left|Right)(Width|Color|Style)?$|^border(Top|Bottom)(Left|Right)Radius$/.test(t.v) && ui) {
        const css = t.v.replace(/[A-Z]/g, c => `-${c.toLowerCase()}`), v = toks[k + 2]
        const twin = toks.findIndex((x, i) => x.t === 'word' && x.v === t.v.replace(/Left|Right/, s => (s === 'Left' ? 'Right' : 'Left')) && toks[i + 1]?.v === ':' && toks[i + 2]?.v === v?.v && Math.abs(i - k) < 12)
        if (twin < 0 && v?.v !== '0') show('css', t.pos, `${t.v}: ${cut(String(v?.v ?? ''), 20)}`, logical(css).replace(/-(\w)/g, (_, c) => c.toUpperCase()))
      }
      if (t.t === 'word' && t.v === 'textAlign' && next?.v === ':' && SIDE[toks[k + 2]?.v] && ui) show('css', t.pos, `textAlign: "${toks[k + 2].v}"`, `textAlign: "${SIDE[toks[k + 2].v]}"`)

      if (t.t === 'str' || t.t === 'tpl') {
        for (const h of t.holes || []) visit(h, { ...ctx, elements, muted: muted(), cls: inClass() })
        if (ui && (inClass() || CLASS_NAME.test(owner || '') || /\s/.test(t.v))) for (const f of classFaults(t.v)) if (inClass() || CLASS_NAME.test(owner || '') || ctx.classy) show('tailwind', t.pos, f.c, f.to)
      }

      // Sentences: "You have " + n + " items", or the same in a template
      if ((ui || strings) && k > done && (t.t === 'str' || t.t === 'tpl')) {
        const pieces = t.t === 'tpl' ? [...t.texts] : [t.v]
        const tagged = t.t === 'tpl' && (prev?.t === 'word' && !['return', 'case', 'default', 'of', 'in', 'await', 'yield', 'else'].includes(prev.v))
        let j = k, joined = pieces.length > 1
        // operands on the left, up to the start of the expression
        if (prev?.v === '+' && t.t === 'str') { pieces.unshift(''); joined = true }
        while (toks[j + 1]?.v === '+') {
          let e = j + 2, depth = 0
          const start = e
          while (e < toks.length && !(depth === 0 && ((toks[e].t === 'op' && [',', ';', '+', ')', ']', '}', ':', '?', '&&', '||', '='].includes(toks[e].v)) || (e > start && newStatement(toks[e - 1], toks[e]))))) { if (toks[e].t === 'op') { if ('([{'.includes(toks[e].v)) depth++; else if (')]}'.includes(toks[e].v)) depth-- } e++ }
          if (e === start) break
          if (e === start + 1 && toks[start].t === 'str') pieces.push(pieces.pop() + toks[start].v)
          else if (e === start + 1 && toks[start].t === 'tpl') { const x = toks[start].texts; pieces.push(pieces.pop() + x[0], ...x.slice(1)) }
          else pieces.push('')
          joined ||= pieces.length > 1
          j = e - 1
        }
        const text = pieces.join('...')
        const sink = SHOWN.has(owner) && toks.slice(Math.max(0, k - 12), k).some(x => x.v === '=' || x.v === '+=') && (prev?.v === '=' || prev?.v === '+=' || prev?.v === '+' || prev?.v === '?' || prev?.v === ':')
        const name = calls.at(-1) || '', first = prev?.v === '(' || (prev?.t === 'op' && ['?', ':', '||', '??', '+'].includes(prev.v))
        const named = ['word', 'str'].includes(toks[k - 2]?.t) && (prev?.v === '=' || (prev?.v === ':' && ['{', ',', undefined].includes(toks[k - 3]?.v))) ? toks[k - 2].v : null
        const setter = /(?:^|\.)set\w*(?:Error|Message|Status|Text|Title|Label|Notice|Warning|Info|Feedback|Hint|Description|Alert)$/.test(name) && (first || prev?.v === ',')
        const dictionary = tongues.size > 1 && (keys.some(x => tongues.has(x)) || tongues.has(named))
        const aria = /(?:^|\.)setAttribute$/.test(name) && prev?.v === ',' && ATTRS.has(toks[k - 2]?.v)
        const shown = (sink && toks[k - 2]?.v === owner && toks[k - 3]?.v === '.') || (MESSAGE_CALL.test(name) && (first || (prev?.v === ':' && /^(title|text|message|description|content)$/.test(toks[k - 2]?.v || '')))) || aria || (ctx.jsxHole && (!prev || (prev.t === 'op' && ['?', ':', '&&', '||', '??'].includes(prev.v))) && !calls.length)
        if (dictionary || tagged || muted() || inClass() || CLASS_NAME.test(owner || '')) { /* not for people */ }
        else if (ui && joined && pieces.length > 1 && blocks(pieces).some(sentence) && !/^(?:key|id|href|src|url|path|d|style|cssText|transform|font|background|boxShadow|transition|animation|gridTemplate\w*|viewBox)$/i.test(owner || '')) { show('concat', t.pos, cut(blocks(pieces).find(sentence).join('...').replace(/\.{6,}/g, '...')), 'one message with placeholders'); done = j }
        else if (ui && /<\w+[^<>]*>/.test(text) && blocks(pieces).some(b => b.some(x => human(x, keep) && !/[=;{}"]/.test(x)))) { show('message', t.pos, cut(blocks(pieces).flat().find(x => human(x, keep) && !/[=;{}"]/.test(x))), 'move it to the translation files'); done = j }
        else if (setter && human(text, keep) && /\s/.test(text.trim())) { show('message', t.pos, cut(text), 'move it to the translation files'); done = j }
        else if (ui && shown) {
          const plain = owner === 'innerHTML' || owner === 'outerHTML' ? text.replace(/<[^>]*>/g, ' ') : text
          if (human(plain, keep) && !(owner === 'innerHTML' && /[{}=;]/.test(plain))) { show('message', t.pos, cut(plain), 'move it to the translation files'); done = j }
        }
        else if (!joined && human(t.v, keep) && !NOT_TEXT_KEY.test(named || '') && !ctx.muted) {
          const compared = [prev, next].some(x => x?.t === 'op' && /^(?:[!=]==?|\|)$/.test(x.v)) || ['case', 'import', 'from', 'typeof', 'in'].includes(prev?.v)
          const isKey = next?.v === ':' && ['{', ',', undefined].includes(prev?.v)
          const schema = named === 'description' && toks.slice(Math.max(0, k - 9), k + 9).some((x, i, l) => x.v === 'type' && l[i + 1]?.v === ':' && /^(?:string|object|array|number|integer|boolean)$/.test(l[i + 2]?.v)) // JSON schema
          const telling = named && TEXT_KEY.test(named) && (/\s/.test(t.v.trim()) || START.test(t.v.trim()))
          if (!compared && !isKey && !schema && (telling || prose(t.v))) show('maybe', t.pos, `${named ? `${named}: ` : ''}"${cut(t.v)}"`, 'move it to the translation files')
        }
        if (joined) done = Math.max(done, j)
      }
      // t("you_have") + n + t("items")
      if (t.t === 'op' && t.v === '+' && prev?.v === ')' && k > done) {
        const back = toks.slice(Math.max(0, k - 12), k), fwd = toks.slice(k + 1, k + 14)
        const isT = l => l.some((x, i) => x.t === 'word' && /^(t|\$t|i18n|__)$/.test(x.v) && l[i + 1]?.v === '(' && l[i + 2]?.t === 'str')
        const stop = fwd.findIndex(x => [';', ',', '?', ':'].includes(x.v)), near = stop < 0 ? fwd : fwd.slice(0, stop)
        const lastStop = back.findLastIndex(x => [';', ',', '=', '=>', 'return', '?', ':'].includes(x.v))
        if (isT(back.slice(lastStop + 1)) && isT(near)) { show('concat', t.pos, 't(...) + ... + t(...)', 'one message with placeholders'); done = k + 13 }
      }

      if (t.t === 'open') {
        const attr = n => t.attrs.find(a => a.name === n)
        const silent = NO_TEXT.has(t.tag) || attr('translate')?.value === 'no' || /\bnotranslate\b/.test(attr('className')?.value || '')
        elements.push({ tag: t.tag, silent, kids: [] })
        if (t.tag === 'html') say.html(t.pos, attr('lang')?.value ?? (attr('lang') || t.attrs.length === 0 && next?.v === '{' ? undefined : null), !!attr('dir'))
        const component = /^[A-Z]|\./.test(t.tag), meta = t.tag === 'meta' && META.test(attr('name')?.value || attr('property')?.value || '')
        for (const a of t.attrs) {
          const told = component && TEXT_KEY.test(a.name) || meta && a.name === 'content'
          const cls = /^class(Name)?$|ClassName$/.test(a.name)
          if (a.value !== null) {
            if (cls) for (const f of classFaults(a.value)) show('tailwind', a.pos, f.c, f.to)
            else if (ATTRS.has(a.name) && !elements.some(e => e.silent) && human(a.value, keep)) show('attribute', a.pos, `${a.name}="${cut(a.value)}"`, 'move it to the translation files')
            else if (told && !elements.some(e => e.silent) && human(a.value, keep)) show(meta || /\s/.test(a.value.trim()) || START.test(a.value) ? 'attribute' : 'maybe', a.pos, `${a.name}="${cut(a.value)}"`, 'move it to the translation files')
          } else if (a.code) visit(a.code, { elements, muted: ctx.muted || /^(key|href|src|id|to|on[A-Z]\w*|data-.*|d|viewBox|transform)$/.test(a.name) && !/^on/.test(a.name), cls, classy: cls, jsxHole: ATTRS.has(a.name) || told })
        }
      } else if (t.t === 'text') {
        const e = elements.at(-1)
        if (human(t.v, keep) && !elements.some(x => x.silent)) show('text', t.pos, cut(t.v), 'move it to the translation files')
        if (e && t.v.trim()) e.kids.push('text')
      } else if (t.t === 'close') {
        elements.pop(); elements.at(-1)?.kids.push('element')
      } else if (t.jsx && t.v === '{') {
        // {t("you_have")} {count} {t("items")}
        let depth = 1, j = k + 1
        while (j < toks.length && depth) { if (toks[j].jsx || toks[j].t === 'op') { if (toks[j].v === '{') depth++; else if (toks[j].v === '}') depth-- } j++ }
        const inner = toks.slice(k + 1, j - 1), e = elements.at(-1)
        const kind = inner[0]?.t === 'word' && T_CALL.test(inner[0].v) && inner[1]?.v === '(' ? 't' : inner.length === 1 && inner[0].t === 'str' ? 'text' : inner.some(x => x.t === 'open') || !inner.length ? 'element' : 'value'
        if (e) { e.kids.push(kind); if (/(^|,)t,value,t$/.test(e.kids.slice(-3).join())) show('concat', t.pos, '{t(...)} {...} {t(...)}', 'one message with placeholders') }
        const simple = inner.length && !inner.some(x => x.t === 'open')
        if (simple) { visit(inner, { elements, muted: ctx.muted, jsxHole: true, cls: false, classy: false }); k = j - 1 }
      }
    }
  }
  visit(tokens, { elements: [], muted: false, cls: false })
}

// ---- HTML, Vue and Svelte ----

const TRANSLATED = a => /^(?:data-i18n|data-l10n-id|i18n|v-t|data-translate|data-lang-key|x-text|x-html|v-text|v-html|data-key|data-trans|data-intl)$/i.test(a.name)
const spaces = m => m.replace(/[^\n]/g, ' ')
const maskServer = s => s.replace(/<\?(?:php|=)?[^]*?(?:\?>|$)|<%[^]*?%>|\{%[^]*?%\}|\{#[^]*?#\}/g, spaces)

function htmlFaults(src, kind, { keep, say, translatedPage }) {
  const component = kind === 'vue' || kind === 'svelte'
  const text = component ? src : maskServer(src)
  const get = (attrs, n) => attrs.find(a => a.name.toLowerCase() === n)
  const silent = s => /^(code|pre|kbd|samp|noscript|template)$/i.test(s.tag) && !(component && s.tag === 'template') || s.attrs.some(TRANSLATED) || get(s.attrs, 'translate')?.value === 'no' || /\bnotranslate\b/.test(get(s.attrs, 'class')?.value || '')
  const code = (s, base) => jsFaults(readJs(s, { jsx: false, base }).tokens, { keep, say, ui: true })
  const holes = (s, base) => {
    const re = kind === 'svelte' ? /\{(?![#/:@])((?:[^{}`]|`[^`]*`|\{[^{}]*\})*)\}/g : /\{\{([^]*?)\}\}/g
    if (component) for (const m of s.matchAll(re)) code(m[1], base + m.index + (kind === 'svelte' ? 1 : 2))
    return s.replace(kind === 'svelte' ? /\{(?:[^{}`]|`[^`]*`|\{[^{}]*\})*\}/g : /\{\{[^]*?\}\}/g, m => ' '.repeat(m.length))
  }
  const { comments } = readHtml(text, {
    open(tag, attrs, pos, stack) {
      if (tag.toLowerCase() === 'html') say.html(pos, get(attrs, 'lang')?.value || (get(attrs, ':lang') ? undefined : null), !!get(attrs, 'dir'), /\S/.test(src.slice(pos, pos + 400).match(/<html[^>]*(<\?|<%|\{)/)?.[0] || ''))
      const own = [...stack, { tag, attrs }]
      const quiet = translatedPage || own.some(s => get(s.attrs, 'translate')?.value === 'no')
      const describes = tag.toLowerCase() === 'meta' && META.test(get(attrs, 'name')?.value || get(attrs, 'property')?.value || '')
      const custom = component && /^[A-Z]|-/.test(tag)
      const named = get(attrs, 'data-i18n-attr') || get(attrs, 'data-i18n')?.value.includes('[')
      for (const a of attrs) {
        const n = a.name.toLowerCase()
        if (n === 'class') for (const f of classFaults(a.value)) say('tailwind', a.pos, f.c, f.to)
        else if (n === 'style') { for (const f of cssFaults(readCss(`x{${a.value}}`).rules)) say(f.kind, a.pos, f.text, f.fix) }
        else if ((ATTRS.has(n) || (describes && n === 'content' && !attrs.some(TRANSLATED)) || (custom && TEXT_KEY.test(a.name.replace(/-(\w)/g, (_, c) => c.toUpperCase())))) && !quiet && !named && !attrs.some(b => b.name === `data-i18n-${n}` || b.name === `i18n-${n}`)) {
          const rest = holes(a.value, a.pos)
          if (human(rest, keep)) say('attribute', a.pos, `${n}="${cut(a.value)}"`, 'move it to the translation files')
        } else if (component && /^(:|v-bind:|v-if|v-text)/.test(n)) code(a.value, a.pos)
        else if (kind === 'svelte' && /^\{/.test(a.value)) code(a.value.slice(1, -1), a.pos + 1)
        else if (/^on/.test(n) && !component) code(a.value, a.pos)
      }
      if (tag.toLowerCase() === 'input' && !quiet && /^(submit|button|reset)$/i.test(get(attrs, 'type')?.value || '') && human(get(attrs, 'value')?.value || '', keep) && !own.some(s => s.attrs.some(b => /^data-i18n/.test(b.name)))) say('attribute', pos, `value="${cut(get(attrs, 'value').value)}"`, 'move it to the translation files')
    },
    text(t, pos, stack) {
      const lead = /^\s*/.exec(t)[0].length, rest = holes(t.slice(lead), pos)
      if (kind === 'svelte' && stack.length === 0 && !rest.trim()) return
      if (!translatedPage && !stack.some(silent) && human(rest, keep)) say('text', pos + /^\s*/.exec(rest)[0].length, cut(rest), 'move it to the translation files')
    },
    raw(tag, attrs, body, pos, stack) {
      if (tag === 'script' && !/json|template|x-|importmap|glsl|shader/i.test(get(attrs, 'type')?.value || '')) jsFaults(readJs(body, { jsx: false, base: pos }).tokens, { keep, say: translatedPage ? Object.assign((k, ...r) => { if (!['message', 'maybe', 'concat', 'plural'].includes(k)) say(k, ...r) }, { html() {} }) : say, ui: true })
      else if (tag === 'style') say.css(readCss(body), pos)
      else if (tag === 'title' && !translatedPage && !attrs.some(TRANSLATED) && !stack.some(s => s.tag === 'svg') && human(holes(body, pos), keep)) say('text', pos, cut(body), 'move it to the translation files')
    },
  })
  return comments
}

// ---- The project ----

function files(root, skip, skipped) {
  if (statSync(root).isFile()) return [root]
  const out = []
  const walk = dir => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, e.name), rel = relative(root, path).split(sep).join('/')
      if (skip.some(s => rel === s || rel.startsWith(`${s}/`))) continue
      if (e.isDirectory()) { if (!SKIP_DIR.test(e.name)) walk(path); else if (/^(vendor|dist|build|out|coverage)$/.test(e.name)) skipped.push(rel) }
      else if (e.isFile() && READ.has(extname(e.name).toLowerCase()) && !SKIP_FILE.test(e.name)) out.push(path)
    }
  }
  walk(root)
  return out.sort()
}

export function scan(root, { source = 'en', keep = [], skip = [] } = {}) {
  if (!existsSync(root)) throw new Error(`${root} does not exist`)
  const base = statSync(root).isFile() ? resolve(root, '..') : root
  const findings = [], sheets = [], notes = { minified: [], translated: 0, skipped: [] }
  const all = files(root, skip.map(s => s.replace(/^\.\/|\/$/g, '')), notes.skipped)
  const app = all.some(f => /\.(jsx|tsx|vue|svelte)$/i.test(f))
  let setsDir = false, firstHtml = null
  const names = new Set(all.map(f => relative(base, f).split(sep).join('/')))
  const sourceLang = languageOf(source)

  for (const file of all) {
    const rel = relative(base, file).split(sep).join('/')
    const src = readFileSync(file, 'utf8').replace(/^\uFEFF/, ' ')
    const ext = extname(file).toLowerCase()
    if (src.length > 1500 && src.length / (src.split('\n').length) > 600 && !/html?$/.test(ext)) { notes.minified.push(rel); continue }
    if (/(?:\.dir\s*=|setAttribute\(\s*['"]dir['"]|<\w+[^>]*\sdir\s*=|\bdir=\{|:dir=|\bdir:\s*['"`\w])/.test(src)) setsDir = true

    const starts = [0]
    for (let i = src.indexOf('\n'); i >= 0; i = src.indexOf('\n', i + 1)) starts.push(i + 1)
    const lineOf = pos => { let a = 0, b = starts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (starts[m] <= pos) a = m; else b = m - 1 } return a + 1 }
    const mine = []
    const say = (kind, pos, text, fix) => mine.push({ level: KINDS[kind][0], kind, file: rel, line: lineOf(pos), text, fix })
    say.html = (pos, lang, dir, dynamic) => {
      firstHtml ??= { file: rel, line: lineOf(pos) }
      if (dynamic || lang === undefined) return
      if (!lang) say('lang', pos, '<html> has no lang', 'lang="..." with the language of the page')
      else if (localeOf(lang) && isRtl(lang) && !dir) say('dir', pos, `<html lang="${lang}"> has no dir`, 'dir="rtl"')
    }
    const styles = []
    say.css = (sheet, offset = 0) => styles.push({ ...sheet, offset })
    let comments = []

    if (/^\.(css|scss|less)$/.test(ext)) { const s = readCss(src); say.css(s); comments = s.comments }
    else if (/^\.(html?|vue|svelte)$/.test(ext)) {
      // A page that already exists once per language is translated as a page, not through a key.
      const lang = /<html[^>]*\slang\s*=\s*["']?([\w-]+)/i.exec(src)?.[1]
      const parts = rel.split('/'), swap = parts.some((p, i) => localeOf(p) && i < parts.length - 1)
      const twin = [...names].some(n => { const p = n.split('/'); return p.length === parts.length + 1 && localeOf(p[p.length - parts.length - 1 + 0]) && p.slice(1).join('/') === rel })
      const translatedPage = /html?$/.test(ext) && (/<link[^>]+hreflang/i.test(src) || swap || twin || (lang && localeOf(lang) && languageOf(lang) !== sourceLang))
      if (translatedPage) notes.translated++
      comments = htmlFaults(src, ext.replace(/^\.|m$/g, '').replace('htm', 'html'), { keep, say, translatedPage })
    } else {
      const jsx = ext !== '.ts'
      const { tokens, comments: c } = readJs(src, { jsx })
      comments = c
      // Only code that touches a page is read for text. Server code and scripts have other readers.
      const ui = tokens.some((t, k) => t.t === 'open' || (t.t === 'word' && /^(document|window)$/.test(t.v) && tokens[k + 1]?.v === '.') || (t.t === 'word' && /^(toast|enqueueSnackbar)$/.test(t.v)) || (t.t === 'str' && /^(react|vue|svelte|preact|solid-js)$/.test(t.v) && tokens[k - 1]?.v === 'from'))
      // In an app with components, texts also sit in plain modules: menus, form rules, page settings.
      const server = /^#!|\bfrom ['"](?:node:|fs|path|http|express|fastify|koa|child_process)|\brequire\(['"](?:node:|fs|path|http|express|child_process)|\bprocess\.(?:argv|stdout|exit)\b/m.test(src)
      const words = /(?:^|\/)(?:locales?|i18n|langs?|languages?|translations?|messages)(?:\/|\.\w+$)/i.test(rel) || !!localeOf(basename(file, ext))
      jsFaults(tokens, { keep, say: words ? Object.assign((k, ...r) => { if (!['message', 'maybe', 'concat', 'plural', 'attribute'].includes(k)) say(k, ...r) }, { html: say.html }) : say, ui, strings: ui || (app && !server) })
    }
    const quiet = new Set()
    for (const c of comments) if (/wordwide-ignore/.test(c.v)) { const l = lineOf(c.pos + c.v.length - 1); quiet.add(lineOf(c.pos)); quiet.add(l); quiet.add(l + 1) }
    for (const f of mine) if (!quiet.has(f.line)) findings.push(f)
    for (const s of styles) sheets.push({ ...s, rel, lineOf, quiet })
  }

  // Style sheets are judged together, because a right-to-left sheet can repair another one.
  const rules = sheets.flatMap(s => s.rules.map(r => Object.assign(r, { sheet: s })))
  for (const r of rules) for (const d of r.decls) d.pos = { sheet: r.sheet, at: r.sheet.offset + d.pos }
  if (rules.some(r => DIRECTED.test(r.selector) && /rtl/i.test(r.selector))) setsDir ||= sheets.length === all.length
  for (const f of cssFaults(rules)) {
    const line = f.pos.sheet.lineOf(f.pos.at)
    if (!f.pos.sheet.quiet.has(line)) findings.push({ level: KINDS[f.kind][0], kind: f.kind, file: f.pos.sheet.rel, line, text: f.text, fix: f.fix })
  }
  if (firstHtml && !setsDir) findings.push({ level: 'review', kind: 'no-dir', ...firstHtml, text: 'no dir attribute anywhere', fix: 'set dir="rtl" together with lang for Arabic, Hebrew, Persian and Urdu' })

  const order = Object.keys(KINDS), seen = new Set()
  const unique = findings.filter(f => { const id = [f.kind, f.file, f.line, f.text].join('\n'); return !seen.has(id) && seen.add(id) })
  unique.sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind) || a.file.localeCompare(b.file) || a.line - b.line)
  return { folder: basename(resolve(root)), files: all.length, fix: unique.filter(f => f.level === 'fix').length, review: unique.filter(f => f.level === 'review').length, notes, findings: unique }
}

export function format(o, { all = false } = {}) {
  const L = [`${o.folder}: ${o.fix} to fix, ${o.review} to review (${plural(o.files, 'file')})`]
  for (const kind of Object.keys(KINDS)) {
    const mine = o.findings.filter(f => f.kind === kind)
    if (!mine.length) continue
    L.push('', `${KINDS[kind][0].padEnd(6)}  ${KINDS[kind][1]}: ${mine.length}`)
    const show = all ? mine : mine.slice(0, 8), wide = Math.min(44, Math.max(...show.map(f => `${f.file}:${f.line}`.length)))
    for (const f of show) L.push(`  ${`${f.file}:${f.line}`.padEnd(wide)}  ${f.text}${/translation files/.test(f.fix) ? '' : `  ->  ${f.fix}`}`)
    if (mine.length > show.length) L.push(`  and ${mine.length - show.length} more, see --all`)
  }
  L.push('')
  if (o.notes.translated) L.push(`${plural(o.notes.translated, 'page')} already exist per language. Their text was not listed.`)
  if (o.notes.minified.length) L.push(`Not read, minified: ${o.notes.minified.slice(0, 5).join(', ')}${o.notes.minified.length > 5 ? ` and ${o.notes.minified.length - 5} more` : ''}`)
  if (o.notes.skipped.length) L.push(`Not read, folders with built or foreign code: ${o.notes.skipped.slice(0, 6).join(', ')}${o.notes.skipped.length > 6 ? ` and ${o.notes.skipped.length - 6} more` : ''}`)
  L.push('Not read: text in the database or a CMS, text inside pictures, emails, server code, templates other than HTML.')
  L.push('Can be missed: single words and lowercase text in variables, texts in unusual component properties, plain .js and .ts files that touch no page.')
  return L.join('\n')
}

export async function main(argv) {
  const o = options(argv, { source: { type: 'string' }, keep: { type: 'string' }, skip: { type: 'string' }, all: { type: 'boolean' } })
  if (o.help || o._.length !== 1) { console.log(HELP); return o.help ? 0 : 2 }
  if (o.source && !localeOf(o.source)) throw new Error(`"${o.source}" is not a language code`)
  const result = scan(o._[0], { source: o.source, keep: list(o.keep), skip: list(o.skip) })
  if (!result.files) throw new Error(`No file to read in ${o._[0]}`)
  console.log(o.json ? JSON.stringify(result, null, 2) : format(result, o))
  return result.fix ? 1 : 0
}
direct(import.meta.url, main)
