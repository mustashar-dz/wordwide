const LANGUAGES = { en: 'English', ar: 'العربية', de: 'Deutsch', ja: '日本語', fr: 'Français', hi: 'हिन्दी' }
const PRODUCTS = [
  { id: 'harbour', price: 89, colours: 'ink lime' },
  { id: 'meadow', price: 64, colours: 'violet stone' },
  { id: 'lighthouse', price: 119, colours: 'white ink lime' },
  { id: 'nightbus', price: 72, colours: 'white stone violet' },
]
const REPAIR_DATE = new Date(2027, 2, 12)
const $ = selector => document.querySelector(selector)
const texts = {}
let lang = 'en', inBag = 2, turns = 0

/** Text for a key, with {{placeholders}} filled in. With a count, the plural form of the language is used. */
function t(key, values = {}) {
  const find = k => k.split('.').reduce((node, part) => node?.[part], texts[lang])
  const form = values.count === undefined ? '' : `_${new Intl.PluralRules(lang).select(values.count)}`
  const text = (values.count === 0 && find(`${key}_zero`)) || find(key + form)
  return text.replace(/\{\{(\w+)\}\}/g, (_, name) => values[name])
}
const number = n => new Intl.NumberFormat(lang).format(n)
const price = n => new Intl.NumberFormat(lang, { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n)
const day = d => new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long' }).format(d)

function showBag() {
  $('#bag').textContent = t('bag', { count: inBag }).replace(String(inBag), number(inBag))
}

function show() {
  document.documentElement.lang = lang
  document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
  // The translations are our own files, so their <b> tags may be used as HTML.
  for (const el of document.querySelectorAll('[data-i18n]')) el.innerHTML = t(el.dataset.i18n)
  for (const el of document.querySelectorAll('[data-i18n-placeholder]')) el.placeholder = t(el.dataset.i18nPlaceholder)
  for (const el of document.querySelectorAll('[data-i18n-aria-label]')) el.setAttribute('aria-label', t(el.dataset.i18nAriaLabel))
  $('.langs').setAttribute('aria-label', t('language'))
  $('#mended').textContent = t('repairs.mended', { date: day(REPAIR_DATE) })
  for (const tile of document.querySelectorAll('.tile')) {
    const { id, price: euros } = PRODUCTS[tile.dataset.at]
    tile.querySelector('h3').textContent = t(`products.${id}.name`)
    tile.querySelector('.note').textContent = t(`products.${id}.note`)
    tile.querySelector('.price').textContent = price(euros)
    tile.querySelector('button').textContent = t('add')
  }
  for (const b of document.querySelectorAll('.langs button')) b.setAttribute('aria-pressed', b.lang === lang)
  showBag()
}

/** Change the language without a reload: setLang('ar'). */
window.setLang = code => {
  if (!texts[code]) return
  lang = code
  show()
  turns += document.documentElement.dir === 'rtl' ? -1 : 1
  document.documentElement.style.setProperty('--turn', `${turns * 45}deg`)
}

function build() {
  for (const [code, name] of Object.entries(LANGUAGES)) {
    const b = document.createElement('button')
    b.type = 'button'; b.lang = code; b.textContent = name
    b.onclick = () => { window.setLang(code); history.replaceState(null, '', `?lang=${code}`) }
    $('.langs').append(b)
  }
  PRODUCTS.forEach(({ id, colours }, at) => {
    const tile = document.createElement('article')
    tile.className = `tile ${id}`
    tile.dataset.at = at
    tile.innerHTML = `<svg data-umbrella="${colours}" aria-hidden="true"></svg><div class="row"><h3></h3><p class="price"></p></div><p class="note"></p><button type="button"></button>`
    tile.querySelector('button').onclick = () => {
      inBag++; showBag()
      $('#toast').textContent = t('added', { name: t(`products.${id}.name`) })
      $('#toast').classList.add('on')
      clearTimeout(build.timer); build.timer = setTimeout(() => $('#toast').classList.remove('on'), 2200)
    }
    $('.tiles').append(tile)
  })
  document.querySelectorAll('[data-umbrella]').forEach(drawUmbrella)
}

const load = async code => { texts[code] = await (await fetch(`locales/${code}.json`)).json() }
Promise.all(Object.keys(LANGUAGES).map(load)).then(() => {
  build()
  const asked = new URLSearchParams(location.search).get('lang')
  if (texts[asked]) lang = asked
  show()
})
