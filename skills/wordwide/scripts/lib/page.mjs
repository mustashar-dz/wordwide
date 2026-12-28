/* This function runs inside the page. It must not use anything from outside itself. */
export function measure({ locale, rtl }) {
  const W = document.documentElement.clientWidth, sx = scrollX, sy = scrollY
  const out = [], texts = [], hidden = []
  const clean = s => s.replace(/[\u00ad\u200b]/g, '').replace(/\s+/g, ' ').trim()
  const JOINED = /[\p{Script=Arabic}\p{Script=Syriac}\p{Script=Mongolian}\p{Script=Nko}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Gurmukhi}]/u
  const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thaana}\p{Script=Syriac}]/u
  const css = new Map()
  const style = el => css.get(el) ?? css.set(el, getComputedStyle(el)).get(el)
  // The place of an element in the page, to compare the same element in two languages.
  const pathOf = el => { const p = []; for (; el && el !== document.documentElement; el = el.parentElement) p.unshift(`${el.localName}${[...(el.parentElement?.children || [])].indexOf(el)}`); return p.join('/') }
  const nameOf = el => {
    const one = e => e.localName + (e.id ? `#${e.id}` : typeof e.className === 'string' && e.className.trim() ? `.${e.className.trim().split(/\s+/)[0]}` : '')
    const own = one(el)
    if (/[#.]/.test(own)) return own
    for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) if (/[#.]/.test(one(p))) return `${one(p)} ${own}`
    return own
  }
  const page = r => ({ x: Math.round(r.left + sx), y: Math.round(r.top + sy), w: Math.round(r.right - r.left), h: Math.round(r.bottom - r.top) })
  const union = rs => ({ left: Math.min(...rs.map(r => r.left)), top: Math.min(...rs.map(r => r.top)), right: Math.max(...rs.map(r => r.right)), bottom: Math.max(...rs.map(r => r.bottom)) })
  const say = (kind, el, rect, detail, text, more) => out.push({ ...more, kind, path: pathOf(el), el: nameOf(el), rect: page(rect), detail, text: clean(text || '').slice(0, 120) })
  const outer = (el, position) => { // the next box that really holds this one
    if (position === 'fixed') return null
    let p = el.parentElement
    if (position === 'absolute') while (p && style(p).position === 'static' && style(p).transform === 'none') p = p.parentElement
    return p
  }
  const seen = el => el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true })
  const painted = s => (s.backgroundColor !== 'transparent' && !/, 0\)$/.test(s.backgroundColor)) || (parseFloat(s.borderLeftWidth) > 0 && parseFloat(s.borderRightWidth) > 0 && s.borderLeftStyle !== 'none') || s.backgroundImage !== 'none'

  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
  const items = []
  for (let n; (n = walker.nextNode());) {
    const el = n.parentElement, text = clean(n.data)
    if (!text || !el || /^(script|style|noscript|template|option|textarea|title|desc)$/i.test(el.localName) || !seen(el)) continue
    const range = document.createRange(); range.selectNodeContents(n)
    const rects = [...range.getClientRects()].filter(r => r.width > 0.5 && r.height > 0.5)
    if (!rects.length) continue
    // What the boxes around the text leave visible
    const views = rects.map(r => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom }))
    let gone = false, cutBy = null, scrolls = false, soft = false, fixed = false, turned = false, box = null
    for (let b = el, position = null; b; ) {
      const s = style(b)
      position = s.position
      if (position === 'fixed' || position === 'sticky') fixed = true
      if (s.transform !== 'none') { const m = new DOMMatrix(s.transform); if (Math.abs(m.b) > 0.01 || Math.abs(m.c) > 0.01) turned = true }
      if (s.rotate && s.rotate !== 'none') turned = true
      // Clipped to nothing on purpose: text for screen readers, skip links
      if (/^inset\((?:[5-9]\d|100)(?:\.\d+)?%/.test(s.clipPath)) gone = true
      if (position === 'absolute' || position === 'fixed') { const c = /^rect\((.+)\)$/.exec(s.clip)?.[1].split(/,?\s+/).map(parseFloat); if (c && (c[1] - c[3] < 2 || c[2] - c[0] < 2)) gone = true }
      if (s.display !== 'inline' && b !== document.body && b !== document.documentElement) {
        const r = b.getBoundingClientRect()
        const hideX = s.overflowX !== 'visible', hideY = s.overflowY !== 'visible'
        const scrollX = /auto|scroll/.test(s.overflowX) && b.scrollWidth > b.clientWidth + 1, scrollY = /auto|scroll/.test(s.overflowY) && b.scrollHeight > b.clientHeight + 1
        if (scrollX || scrollY) scrolls = true
        if (hideX || hideY) {
          const left = r.left + b.clientLeft, top = r.top + b.clientTop
          const inner = { left, top, right: left + b.clientWidth, bottom: top + b.clientHeight }
          let cuts = false
          views.forEach((v, i) => {
            const o = rects[i]
            if (hideX) { const before = v.right - v.left; v.left = Math.max(v.left, inner.left); v.right = Math.min(v.right, inner.right); if (!scrollX && before - (v.right - v.left) > 3) cuts = true }
            // A line box is taller than its letters, so a few pixels are not a fault.
            if (hideY) { const before = v.bottom - v.top; v.top = Math.max(v.top, inner.top); v.bottom = Math.min(v.bottom, inner.bottom); if (!scrollY && before - (v.bottom - v.top) > (o.bottom - o.top) * 0.35) cuts = true }
          })
          if (cuts && !cutBy) { cutBy = b; soft = s.textOverflow === 'ellipsis' || (s.webkitLineClamp && s.webkitLineClamp !== 'none') }
        }
        if (!box && painted(s) && !turned) box = { b, r }
        if (!box && (position === 'absolute' || position === 'fixed')) box = { b: null }
      }
      b = outer(b, position)
    }
    const visible = gone ? [] : views.filter(v => v.right - v.left > 2 && v.bottom - v.top > 2)
    if (!visible.length) { hidden.push({ el, what: 'hidden text', text }); continue } // on purpose: menus, slides, text for screen readers
    items.push({ n, el, text, rects, visible, fixed, turned, scrolls })

    if (cutBy) say(soft ? 'shortened' : 'clipped', el, union(visible), soft ? 'ends with three dots' : `cut by ${nameOf(cutBy)}`, text)
    else if (box?.b && !scrolls) { // may be dropped below, when it also leaves the screen
      const u = union(rects), dx = Math.max(box.r.left - u.left, u.right - box.r.right)
      if (dx > 2) say('spills', el, u, `${Math.round(dx)} px outside ${nameOf(box.b)}`, text)
    }
    if (!turned && !scrolls) {
      const u = union(visible), dx = Math.max(-(u.left + sx), u.right + sx - W)
      if (dx > 2 && u.right + sx > 2 && u.left + sx < W - 2) { if (out.at(-1)?.kind === 'spills' && out.at(-1).path === pathOf(el)) out.pop(); say('outside', el, u, `${Math.round(dx)} px outside the screen`, text) }
    }
    const s = style(el), gap = parseFloat(s.letterSpacing)
    if (gap && JOINED.test(text)) say('spacing', el, union(visible), `letter-spacing ${s.letterSpacing}, which some browsers use to pull the letters apart`, text)
    if (s.textAlign === 'left' && s.direction === 'rtl' && RTL.test(text)) {
      let b = el; while (b.parentElement && style(b).display === 'inline') b = b.parentElement
      const r = b.getBoundingClientRect(), bs = style(b), u = union(rects)
      // Only when it shows: there is more room on the right of the text than on its left.
      const free = r.right - parseFloat(bs.paddingRight) - u.right, before = u.left - r.left - parseFloat(bs.paddingLeft)
      if (free > 12 && before < free / 2) say('align', el, union(visible), 'text-align: left', text)
    }
  }

  // Placeholders are not text nodes. Measure them with a canvas.
  const pen = document.createElement('canvas').getContext('2d')
  for (const el of document.querySelectorAll('input[placeholder], textarea[placeholder]')) {
    if (!el.placeholder.trim() || el.value || !seen(el) || el.closest('[translate=no], .notranslate')) continue
    const s = style(el), r = el.getBoundingClientRect(), text = clean(el.placeholder)
    if (r.width < 3 || r.height < 3) continue
    texts.push({ path: pathOf(el), el: nameOf(el), text, rect: page(r) })
    if (el.localName !== 'input') continue
    pen.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`
    const room = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), need = pen.measureText(text).width
    if (need > room + 2) say('clipped', el, r, `placeholder needs ${Math.round(need)} px and has ${Math.round(room)}`, text)
  }

  // Text on text. Lines are shrunk first, because the boxes of two close lines always touch.
  const lines = items.filter(i => !i.turned).flatMap(i => i.visible.map(v => { const h = v.bottom - v.top; return { i, left: v.left + 1, right: v.right - 1, top: v.top + h * 0.22, bottom: v.bottom - h * 0.22 } })).sort((a, b) => a.top - b.top).slice(0, 4000)
  const opaque = s => /^rgb\(|, 1\)$/.test(s.backgroundColor) || s.backgroundImage !== 'none'
  const covers = (el, stop, r) => { for (; el && el !== stop; el = el.parentElement) { const b = el.getBoundingClientRect(); if (opaque(style(el)) && b.left <= r.left && b.right >= r.right && b.top <= r.top && b.bottom >= r.bottom) return true } return false }
  const told = new Set()
  for (let a = 0; a < lines.length; a++) for (let b = a + 1; b < lines.length && lines[b].top < lines[a].bottom; b++) {
    const p = lines[a], q = lines[b]
    if (p.i.n === q.i.n || p.i.fixed !== q.i.fixed) continue
    const r = { left: Math.max(p.left, q.left), right: Math.min(p.right, q.right), top: Math.max(p.top, q.top), bottom: Math.min(p.bottom, q.bottom) }
    if (r.right - r.left < 4 || r.bottom - r.top < Math.min(p.bottom - p.top, q.bottom - q.top) * 0.3) continue
    const id = [p.i.el, q.i.el].map(pathOf).sort().join('|')
    if (told.has(id)) continue
    told.add(id)
    let stop = p.i.el; while (stop && !stop.contains(q.i.el)) stop = stop.parentElement
    if (covers(p.i.el, stop, r) || covers(q.i.el, stop, r)) continue // a menu, a dialog or a label with its own ground
    say('overlap', q.i.el, union([p, q]), `on top of "${p.i.text.slice(0, 40)}"`, q.i.text)
  }

  // The page itself
  const root = document.documentElement, wide = root.scrollWidth - W
  const scrollable = !/hidden|clip/.test(style(root).overflowX) && !(style(root).overflowX === 'visible' && /hidden|clip/.test(style(document.body).overflowX))
  if (wide > 1 && scrollable) {
    // Hide one element after the other, and go down to the smallest one that makes the page wide.
    let cause = document.body, over = wide
    for (;;) {
      let best = null
      for (const el of [...cause.children].slice(0, 300)) {
        if (!el.style || !seen(el)) continue
        const r = el.getBoundingClientRect(), old = el.getAttribute('style')
        el.style.setProperty('display', 'none', 'important')
        const left = Math.max(0, root.scrollWidth - W)
        old === null ? el.removeAttribute('style') : el.setAttribute('style', old)
        const reach = Math.max(r.right + sx - W, -(r.left + sx))
        if (left < over - 1 && (!best || left < best.left || (left === best.left && reach > best.reach))) best = { el, left, reach }
      }
      if (!best || best.left > 1 && best.left > over / 2) break
      cause = best.el
    }
    const all = cause === document.body, r = cause.getBoundingClientRect()
    say('sideways', cause, all ? { left: 0, top: 0, right: W, bottom: 40 } : r, `the page is ${wide} px wider than the screen${all ? '' : `, because of ${nameOf(cause)}`}`, all ? '' : cause.textContent.slice(0, 80), { over: wide })
  }
  const direction = style(document.body).direction, lang = root.lang
  const top = { left: 0, top: -sy, right: W, bottom: 40 - sy }
  if (!lang) say('lang', root, top, '<html> has no lang')
  else if (lang.toLowerCase().split(/[-_]/)[0] !== locale.toLowerCase().split(/[-_]/)[0]) say('lang', root, top, `<html lang="${lang}"> on the ${locale} page`)
  if (rtl && direction !== 'rtl') say('dir', root, top, 'the page is not set to right-to-left')
  if (!rtl && direction === 'rtl') say('dir', root, top, 'the page is set to right-to-left')

  const kept = el => el.closest('[translate=no], .notranslate, code, pre, kbd, samp')
  for (const i of items) if (!kept(i.el)) texts.push({ path: pathOf(i.el), el: nameOf(i.el), text: i.text, rect: page(union(i.visible)) })
  for (const el of document.querySelectorAll('input[type=submit], input[type=button], input[type=reset]')) if (el.value.trim() && seen(el) && !kept(el)) texts.push({ path: pathOf(el), el: nameOf(el), text: clean(el.value), rect: page(el.getBoundingClientRect()) })
  // What is read aloud or shown elsewhere: the tab title, picture descriptions, labels
  const names = []
  const name = (el, what, text, rect) => { if (clean(text) && !kept(el) && !el.closest('[aria-hidden=true]')) names.push({ path: `${pathOf(el)} ${what}`, el: nameOf(el), what, text: clean(text), rect }) }
  const head = document.querySelector('head > title')
  if (head) name(head, 'page title', document.title, null)
  for (const h of hidden) name(h.el, h.what, h.text, page(h.el.getBoundingClientRect()))
  for (const [attribute, what] of [['alt', 'alt text'], ['aria-label', 'aria-label'], ['title', 'title attribute'], ['aria-description', 'aria-description']])
    for (const el of document.body.querySelectorAll(`[${attribute}]`)) if (seen(el) && !(attribute === 'aria-label' && clean(el.getAttribute('placeholder') || '') === clean(el.getAttribute(attribute)))) name(el, what, el.getAttribute(attribute), page(el.getBoundingClientRect()))
  return { faults: out, texts, names, width: W, height: Math.ceil(Math.max(root.scrollHeight, document.body.scrollHeight)), lang, direction, title: document.title }
}
