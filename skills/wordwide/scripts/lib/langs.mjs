// What Node already knows about languages, plus the few things it does not say.
const RTL = new Set(['Arab', 'Hebr', 'Thaa', 'Syrc', 'Nkoo', 'Adlm', 'Rohg', 'Mand', 'Samr'])
const SCRIPT = {
  Arab: 'Arabic', Hebr: 'Hebrew', Thaa: 'Thaana', Syrc: 'Syriac', Deva: 'Devanagari', Beng: 'Bengali', Guru: 'Gurmukhi', Gujr: 'Gujarati',
  Taml: 'Tamil', Telu: 'Telugu', Knda: 'Kannada', Mlym: 'Malayalam', Sinh: 'Sinhala', Thai: 'Thai', Laoo: 'Lao', Khmr: 'Khmer', Mymr: 'Myanmar',
  Cyrl: 'Cyrillic', Grek: 'Greek', Geor: 'Georgian', Armn: 'Armenian', Ethi: 'Ethiopic', Latn: 'Latin',
}
const MANY = { Jpan: '[\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}]', Kore: '[\\p{Script=Hangul}\\p{Script=Han}]', Hans: '\\p{Script=Han}', Hant: '\\p{Script=Han}' }

/** The canonical language tag of a file or folder name such as pt_BR, or null when it is not one. */
export function localeOf(name) {
  if (!/^[a-z]{2,3}([-_][a-z0-9]{2,8})*$/i.test(name)) return null
  try {
    const tag = Intl.getCanonicalLocales(name.replaceAll('_', '-'))[0]
    const lang = new Intl.Locale(tag).language
    return new Intl.DisplayNames('en', { type: 'language', fallback: 'none' }).of(lang) ? tag : null
  } catch { return null }
}
export const languageOf = tag => new Intl.Locale(tag.replaceAll('_', '-')).language
export const scriptOf = tag => new Intl.Locale(tag.replaceAll('_', '-')).maximize().script || 'Latn'
export const isRtl = tag => RTL.has(scriptOf(tag))
export const nameOf = tag => { try { return new Intl.DisplayNames('en', { type: 'language' }).of(tag) } catch { return tag } }
/** en-XA and ar-XB are the usual names of generated pseudo-locales. */
export const isPseudo = tag => /-X[AB]$/i.test(tag)

/** A pattern for one letter of the script this language is written in, or null when we do not know it. */
export function letterOf(tag) {
  const s = scriptOf(tag)
  const p = MANY[s] || (SCRIPT[s] && `\\p{Script=${SCRIPT[s]}}`)
  return p ? new RegExp(p, 'gu') : null
}

const cache = new Map()
/**
 * The plural forms this language needs for whole numbers up to 1000, with sample numbers.
 * Forms used only for decimals or millions (French "many", Czech "many") are left out.
 */
export function pluralForms(tag, type = 'cardinal') {
  const id = `${tag} ${type}`
  if (cache.has(id)) return cache.get(id)
  const rules = new Intl.PluralRules(tag, { type }), forms = {}
  for (let n = 0; n <= 1000; n++) (forms[rules.select(n)] ??= []).push(n)
  cache.set(id, forms)
  return forms
}
