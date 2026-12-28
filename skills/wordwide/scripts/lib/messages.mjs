// Reads a translation message: which parts are words, and which parts a program fills in.
const ICU = /\{\s*[\w.-]+\s*,\s*(?:plural|select|selectordinal)\s*,/
const TOKENS = [
  [/\$t\([^)]*\)/y, m => m.replace(/\s+/g, '').replace(/,.*\)$/, ')')],
  [/\{\{\{?-?\s*[^{}]+?\s*\}?\}\}/y, m => `{{${m.replace(/[{}\s]/g, '').replace(/^-/, '').split(',')[0]}}}`],
  [/[$%#]\{\s*[^{}]+\s*\}/y, m => m.replace(/\s+/g, '')],
  [/\{\s*[\w.$-]+\s*(?:,\s*(?:number|date|time|list)\b[^{}]*)?\}/y, m => `{${m.replace(/[{}\s]/g, '').split(',')[0]}}`],
  [/%\([\w.]+\)[-+ 0#]*[\d.]*[a-zA-Z]/y, m => m.replace(/\)[^a-zA-Z]*/, ')')],
  [/%(?:\d+\$)?[+-]?(?:\d*\.\d+|\d+)?(?:l{0,2}[du]|[sdifuxX@])(?![\p{L}\d])/yu, m => m],
  [/@:(?:\([^)]+\)|[\w.]+)/y, m => m],
]
const TAG = /<\/?[A-Za-z0-9][\w.:-]*(?:\s[^<>]*)?\/?>/y
const ENTITY = /&(?:#\d+|#x[\da-f]+|[a-z]\w*);/iy

/**
 * Split a message into parts: { type: 'text' | 'hole' | 'tag' | 'entity' | 'syntax', s, id }.
 * Joined together, the parts always give the message back. `plurals` lists its ICU plural and select blocks.
 */
export function read(msg) {
  const parts = [], plurals = []
  const icu = ICU.test(msg)
  let i = 0, error = null
  const push = (type, s, id) => {
    const last = parts.at(-1)
    if (type === 'text' && last?.type === 'text') last.s += s
    else parts.push({ type, s, ...(id && { id }) })
  }
  const at = re => { re.lastIndex = i; return re.exec(msg)?.[0] }

  const walk = depth => {
    while (i < msg.length) {
      if (depth && msg[i] === '}') return
      if (icu && msg[i] === "'") {
        const quoted = at(/'(?:'|[{}#](?:[^']|'')*')/y)
        if (quoted) { push('syntax', quoted); i += quoted.length; continue }
      }
      const head = icu && at(/\{\s*([\w.-]+)\s*,\s*(plural|select|selectordinal)\s*,\s*(?:offset:\s*\d+\s*)?/y)
      if (head) {
        const [, name, type] = /\{\s*([\w.-]+)\s*,\s*(\w+)/.exec(head)
        const block = { name, type, forms: {} }
        plurals.push(block); push('syntax', head, `{${name}}`); i += head.length
        for (;;) {
          const key = at(/\s*(=\d+|[\w-]+)\s*\{/y)
          if (!key) break
          push('syntax', key); i += key.length
          const from = parts.length
          walk(depth + 1)
          block.forms[key.replace(/[\s{]/g, '')] = parts.slice(from)
          if (msg[i] !== '}') { error = 'a { is never closed'; return }
          push('syntax', '}'); i++
        }
        const end = at(/\s*\}/y)
        if (!end) { error = `the ${type} block of ${name} cannot be read`; push('text', msg.slice(i)); i = msg.length; return }
        push('syntax', end); i += end.length
        continue
      }
      if (icu && depth && msg[i] === '#') { push('hole', '#', '#'); i++; continue }
      const token = TOKENS.find(([re]) => at(re))
      if (token) { const s = at(token[0]); push('hole', s, token[1](s)); i += s.length; continue }
      const tag = at(TAG)
      if (tag) {
        const name = /^<\/?([\w.:-]+)/.exec(tag)[1]
        push('tag', tag, tag[1] === '/' ? `</${name}>` : /\/>$|^<(br|hr|img|wbr|input)\b/i.test(tag) ? `<${name}/>` : `<${name}>`)
        i += tag.length; continue
      }
      const entity = at(ENTITY)
      if (entity) { push('entity', entity); i += entity.length; continue }
      const c = String.fromCodePoint(msg.codePointAt(i))
      push('text', c); i += c.length
    }
  }
  walk(0)
  if (icu && !error) {
    const bare = msg.replace(/'[{}#](?:[^']|'')*'/g, '')
    if (bare.split('{').length !== bare.split('}').length) error = 'a { or } is missing'
  }
  return { parts, plurals, icu, error }
}

/** Only the words, with one space where something is filled in. */
export const wordsOf = parts => parts.map(p => (p.type === 'text' ? p.s : p.type === 'tag' ? '' : ' ')).join('')
  .replace(/\b(?:https?:\/\/|www\.)\S+|\S+@\S+\.\w+/g, ' ').replace(/\s+/g, ' ').trim()

/** Are the inline tags opened and closed in order? Returns a reason, or null. */
export function tagFault(parts) {
  const open = []
  for (const { type, id } of parts) {
    if (type !== 'tag' || id.endsWith('/>')) continue
    if (id[1] !== '/') open.push(id.slice(1, -1))
    else if (open.pop() !== id.slice(2, -1)) return `${id} closes nothing that is open`
  }
  return open.length ? `<${open.at(-1)}> is never closed` : null
}

/** Nested or flat JSON to a Map of full key to value. Arrays use their position. */
export function flatten(data, prefix = '', out = new Map()) {
  for (const [k, v] of Object.entries(data)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (v && typeof v === 'object') flatten(v, key, out)
    else out.set(key, v)
  }
  return out
}
const FORM = /^(.+?)(_ordinal)?_(zero|one|two|few|many|other)$/
/** i18next style plural keys: cart_one, cart_other, place_ordinal_two. */
export const pluralKey = key => { const m = FORM.exec(key); return m && { base: m[1] + (m[2] || ''), type: m[2] ? 'ordinal' : 'cardinal', form: m[3] } }
/**
 * The i18next plurals in a list of [key, text]: base -> { type, forms: { one: key, other: key } }.
 * "gender_other" next to "gender_male" is an ordinary key. A plural has a second form, or a {{count}} in its text.
 */
export function pluralGroups(entries) {
  const groups = new Map(), texts = new Map(entries)
  for (const k of texts.keys()) { const p = pluralKey(k); if (p) (groups.get(p.base) ?? groups.set(p.base, { type: p.type, forms: {} }).get(p.base)).forms[p.form] = k }
  for (const [base, { forms }] of groups) if (!forms.other || !(Object.keys(forms).length > 1 || /\{\{-?\s*count\b|\{\s*count\s*[},]/.test(texts.get(forms.other)))) groups.delete(base)
  return groups
}
