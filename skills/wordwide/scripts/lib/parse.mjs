// Small readers for JavaScript with JSX, HTML and CSS. They keep positions and never run anything.
// They are made for finding text, not for judging code: on code they cannot follow, they move on.

const WORD = /[\p{L}\p{Nl}$_][\p{L}\p{Nl}\p{N}$_\u200c\u200d]*/yu
const BEFORE_VALUE = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'await', 'yield', 'default', 'extends', 'instanceof'])
const OPS = ['===', '!==', '...', '=>', '==', '!=', '&&', '||', '??', '?.', '<=', '>=', '++', '--', '+=']
const unescape = s => s.replace(/\\(?:u\{([\da-f]+)\}|u([\da-f]{4})|x([\da-f]{2})|\r?\n|(.))/gi, (m, a, b, c, d) => {
  const hex = a || b || c
  if (hex) try { return String.fromCodePoint(parseInt(hex, 16)) } catch { return ' ' }
  return d === undefined ? '' : ({ n: '\n', t: '\t', r: ' ' }[d] ?? d)
})

/**
 * Tokens: { t: 'word' | 'num' | 'str' | 'tpl' | 'op' | 'regex', v, pos }, and for JSX
 * { t: 'open', tag, attrs }, { t: 'text', v }, { t: 'close' }, with { t: 'op', v: '{' } around expressions.
 * A template keeps its `texts` and its `holes` (each a list of tokens).
 */
export function readJs(src, { jsx = true, base = 0 } = {}) {
  let i = 0
  const comments = []
  const at = re => { re.lastIndex = i; return re.exec(src)?.[0] }
  const valueExpected = out => {
    const p = out.at(-1)
    if (!p) return true
    if (p.t === 'word') return BEFORE_VALUE.has(p.v) && out.at(-2)?.v !== '.'
    if (p.t === 'op') return ![')', ']', '}', '++', '--'].includes(p.v)
    return p.t === 'close'
  }
  const space = () => {
    for (;;) {
      const s = at(/\s+|\/\/[^\n]*|\/\*[^]*?(?:\*\/|$)/y)
      if (!s) return
      if (s[0] === '/') comments.push({ v: s, pos: base + i })
      i += s.length
    }
  }
  // <T>(x: T) => ... is a TypeScript type, unless a closing </T> follows.
  const genericType = () => { const m = /^<(\w+)>\(/.exec(src.slice(i, i + 80)); return m && !src.includes(`</${m[1]}`, i) }
  function template() {
    const pos = base + i++, texts = [''], holes = []
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') { texts[texts.length - 1] += unescape(src.slice(i, i + 2)); i += 2 }
      else if (src.startsWith('${', i)) { i += 2; holes.push(code('}')); i++; texts.push('') }
      else texts[texts.length - 1] += src[i++]
    }
    i++
    return { t: 'tpl', v: texts.join(' '), texts, holes, pos }
  }
  function tagName() { return at(/[\w$][\w$.:-]*/y) || '' }
  function element(out) {
    const pos = base + i++
    space()
    const tag = tagName(); i += tag.length
    const attrs = [], open = { t: 'open', tag, attrs, pos }
    out.push(open)
    for (;;) {
      space()
      if (i >= src.length) return
      if (src.startsWith('/>', i)) { i += 2; out.push({ t: 'close', tag, pos: base + i }); return }
      if (src[i] === '>') { i++; break }
      if (src[i] === '{') { i++; out.push({ t: 'op', v: '{', pos: base + i }, ...code('}'), { t: 'op', v: '}', pos: base + i }); i++; continue }
      const name = at(/[^\s=/>{}"']+/y)
      if (!name) { i++; continue }
      const attr = { name, pos: base + i, value: null, code: null }
      attrs.push(attr); i += name.length; space()
      if (src[i] !== '=') continue
      i++; space()
      if (src[i] === '"' || src[i] === "'") { const end = src.indexOf(src[i], i + 1); const stop = end < 0 ? src.length : end; attr.pos = base + i; attr.value = src.slice(i + 1, stop); i = stop + 1 }
      else if (src[i] === '{') {
        attr.pos = base + ++i; attr.code = code('}'); i++
        if (attr.code.length === 1 && attr.code[0].t === 'str') attr.value = attr.code[0].v
      } else if (src[i] === '<') { attr.code = []; element(attr.code) }
    }
    while (i < src.length) {
      if (src.startsWith('</', i)) { const end = src.indexOf('>', i); i = end < 0 ? src.length : end + 1; break }
      if (src[i] === '<') { element(out); continue }
      if (src[i] === '{') { i++; const p = base + i, inner = code('}'); i++; out.push({ t: 'op', v: '{', pos: p, jsx: true }, ...inner, { t: 'op', v: '}', pos: p, jsx: true }); continue }
      const text = at(/[^<{]+/y)
      out.push({ t: 'text', v: text, pos: base + i + /^\s*/.exec(text)[0].length }); i += text.length
    }
    out.push({ t: 'close', tag, pos: base + i })
  }
  function code(until) {
    const out = [], stack = []
    while (i < src.length) {
      space()
      const c = src[i], pos = base + i
      if (c === undefined) break
      if (until && !stack.length && c === until) return out
      if (c === '"' || c === "'") {
        let j = i + 1
        while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1
        out.push({ t: 'str', v: unescape(src.slice(i + 1, j)), pos }); i = j + 1; continue
      }
      if (c === '`') { out.push(template()); continue }
      const word = at(WORD)
      if (word) { out.push({ t: 'word', v: word, pos }); i += word.length; continue }
      const num = at(/\.?\d[\w.]*/y)
      if (num) { out.push({ t: 'num', v: num, pos }); i += num.length; continue }
      if (c === '/' && valueExpected(out)) {
        const re = at(/\/(?:[^\\/[\n]|\\.|\[(?:[^\]\\\n]|\\.)*\])+\/[a-z]*/y)
        if (re) { out.push({ t: 'regex', v: re, pos }); i += re.length; continue }
      }
      if (jsx && c === '<' && valueExpected(out) && /^<(?:>|[A-Za-z][\w.:-]*(?:\s*\/?>|\s+(?!extends\b)[^,]))/.test(src.slice(i, i + 80)) && !genericType()) { element(out); continue }
      const op = OPS.find(o => src.startsWith(o, i)) || c
      if ('([{'.includes(op)) stack.push(op)
      else if (')]}'.includes(op)) stack.pop()
      out.push({ t: 'op', v: op, pos }); i += op.length
    }
    return out
  }
  return { tokens: code(null), comments }
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr'])
const RAW = /^(script|style|textarea|title)$/i

/**
 * Walk HTML, or a Vue or Svelte template. Calls on.open(tag, attrs, pos, stack), on.text(text, pos, stack),
 * on.raw(tag, attrs, body, pos). The stack holds { tag, attrs } of the open elements.
 */
export function readHtml(src, on) {
  const stack = [], comments = []
  let i = 0
  while (i < src.length) {
    if (src.startsWith('<!--', i)) { const e = src.indexOf('-->', i); const stop = e < 0 ? src.length : e + 3; comments.push({ v: src.slice(i, stop), pos: i }); i = stop; continue }
    if (/^<[!?]/.test(src.slice(i, i + 2))) { const e = src.startsWith('<?', i) ? src.indexOf('?>', i) + 1 : src.indexOf('>', i); i = e <= 0 ? src.length : e + 1; continue }
    const end = /^<\/([\w:.-]+)\s*>/.exec(src.slice(i, i + 80))
    if (end) {
      const k = stack.findLastIndex(s => s.tag.toLowerCase() === end[1].toLowerCase())
      if (k >= 0) stack.length = k
      i += end[0].length; continue
    }
    const start = /^<([A-Za-z][\w:.-]*)/.exec(src.slice(i, i + 80))
    if (!start) {
      let j = i + 1
      while (j < src.length && !(src[j] === '<' && /[A-Za-z/!?]/.test(src[j + 1] || ''))) j++
      const text = src.slice(i, j)
      if (text.trim()) on.text?.(text, i + /^\s*/.exec(text)[0].length, stack)
      i = j; continue
    }
    const pos = i, tag = start[1], attrs = []
    i += start[0].length
    while (i < src.length && src[i] !== '>') {
      const m = /^\s*(?:\/(?=>)|([^\s=>"'/]+|\/)(?:\s*=\s*("[^"]*"|'[^']*'|\{(?:[^{}]|\{[^{}]*\})*\}|[^\s>]+))?|["'])/.exec(src.slice(i, i + 20000))
      if (!m || !m[0]) { i++; continue }
      if (m[1]) {
        const raw = m[2] || '', quoted = /^["']/.test(raw)
        attrs.push({ name: m[1], value: quoted ? raw.slice(1, -1) : raw, pos: i + m[0].length - raw.length + (quoted ? 1 : 0) })
      }
      i += m[0].length
    }
    const selfClosed = src[i - 1] === '/'
    i++
    on.open?.(tag, attrs, pos, stack)
    if (RAW.test(tag) && !selfClosed) {
      const e = src.slice(i).search(new RegExp(`</${tag}\\s*>`, 'i'))
      const stop = e < 0 ? src.length : i + e
      on.raw?.(tag.toLowerCase(), attrs, src.slice(i, stop), i, stack)
      i = stop + (e < 0 ? 0 : src.slice(stop).indexOf('>') + 1); continue
    }
    if (!VOID.has(tag.toLowerCase()) && !selfClosed) {
      if (/^(p|li|dt|dd|option|tr|td|th)$/i.test(tag) && stack.at(-1)?.tag.toLowerCase() === tag.toLowerCase()) stack.pop()
      stack.push({ tag, attrs })
    }
  }
  return { comments }
}

/** Rules of a stylesheet, also nested (SCSS): { selector, parents, decls: [{ prop, value, pos }] }. */
export function readCss(src) {
  const comments = []
  const css = src.replace(/\/\*[^]*?(?:\*\/|$)|(?<=^|[\s;{}])\/\/[^\n]*/g, (m, pos) => { comments.push({ v: m, pos }); return m.replace(/[^\n]/g, ' ') })
  const rules = [], stack = []
  let from = 0, depth = 0, quote = null
  const decl = to => {
    const raw = css.slice(from, to), m = /^\s*([-\w]+)\s*:\s*([^]*?)\s*$/.exec(raw)
    if (m && m[2]) stack.at(-1)?.decls.push({ prop: m[1].toLowerCase(), value: m[2].replace(/\s*!important$/i, '').toLowerCase(), pos: from + raw.search(/\S/) })
  }
  for (let i = 0; i < css.length; i++) {
    const c = css[i]
    if (quote) { if (c === '\\') i++; else if (c === quote || c === '\n') quote = null; continue }
    if (c === '"' || c === "'") quote = c
    else if (c === '(') depth++
    else if (c === ')') depth = Math.max(0, depth - 1)
    else if (depth) continue
    else if (c === '{') {
      const rule = { selector: css.slice(from, i).replace(/\s+/g, ' ').trim(), parents: stack.map(r => r.selector), decls: [], pos: from }
      rules.push(rule); stack.push(rule); from = i + 1
    } else if (c === ';') { decl(i); from = i + 1 }
    else if (c === '}') { decl(i); stack.pop(); from = i + 1 }
  }
  return { rules, comments }
}
