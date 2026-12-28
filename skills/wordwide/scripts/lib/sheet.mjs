// One HTML file with every picture inside it: languages side by side, faults outlined and numbered.
import { nameOf, isRtl } from './langs.mjs'
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]))

/** Tells our own sheets from other people's files. */
export const MARK = 'Wordwide contact sheet'

export function sheet(o, KINDS) {
  const rows = o.pages.flatMap(page => o.widths.map(width => ({ page, width, views: o.views.filter(v => v.page === page && v.width === width) })))
  const view = v => {
    const boxes = v.faults.map((f, i) => {
      if (!f.rect || !v.height || f.rect.y > v.height) return ''
      const x = Math.max(0, Math.min(f.rect.x, v.width - 6)), y = Math.max(0, f.rect.y)
      const w = Math.max(6, Math.min(f.rect.x + f.rect.w, v.width) - x), h = Math.max(6, Math.min(f.rect.h, v.height - y))
      return `<a class="box ${f.level}" href="#${v.id}-${i}" style="left:${(x / v.width * 100).toFixed(2)}%;top:${(y / v.height * 100).toFixed(2)}%;width:${(w / v.width * 100).toFixed(2)}%;height:${(h / v.height * 100).toFixed(2)}%"><b>${i + 1}</b></a>`
    }).join('')
    const fix = v.faults.filter(f => f.level === 'fix').length, review = v.faults.length - fix
    return `<section class="view" style="flex-grow:${v.width}">
<h3>${esc(nameOf(v.locale))} <span>${esc(v.locale)}</span><em class="${fix ? 'bad' : 'good'}">${fix ? `${fix} to fix` : review ? `${review} to review` : 'ok'}</em></h3>
<div class="shot">${v.small ? `<img alt="${esc(`${v.page} in ${nameOf(v.locale)}, ${v.width} px`)}" src="data:image/jpeg;base64,${v.small}">` : '<p>No picture</p>'}${boxes}</div>
<ol>${v.faults.map((f, i) => `<li id="${v.id}-${i}" class="${f.level}"><strong>${esc(KINDS[f.kind][1])}</strong> ${f.text ? `<q dir="auto">${esc(f.text)}</q> ` : ''}<small>${esc([f.el, f.detail].filter(Boolean).join(': '))}</small></li>`).join('')}</ol>
</section>`
  }
  o.views.forEach((v, i) => { v.id = `v${i}` })
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="generator" content="${MARK}"><title>Wordwide contact sheet</title>
<style>
*{box-sizing:border-box;margin:0}body{font:15px/1.45 system-ui,"Segoe UI",sans-serif;background:#f4f2ec;color:#14150f;padding:28px 32px 60px}
header{display:flex;flex-wrap:wrap;gap:4px 28px;align-items:baseline;margin-bottom:26px}h1{font-size:26px;font-weight:750}header p{font-size:16px}
h2{font-size:17px;font-weight:700;padding:14px 0 12px;border-top:2px solid #14150f}
.row{display:flex;gap:18px;align-items:flex-start;margin-bottom:34px;overflow-x:auto}.view{flex:1 1 0;min-width:230px;max-width:760px}
h3{font-size:15px;font-weight:700;display:flex;gap:7px;align-items:baseline;margin-bottom:8px}h3 span{font-weight:400}h3 em{margin-left:auto;font-style:normal;font-weight:650;padding:1px 8px}
.bad{background:#6b3fd4;color:#fff}.good{background:#14150f;color:#fff}
.shot{position:relative;background:#fff;outline:1px solid #14150f}.shot img{display:block;width:100%}.shot p{padding:40px 16px}
.box{position:absolute;outline:3px solid #6b3fd4;background:rgb(107 63 212/.1)}.box.review{outline:2px dashed #14150f;background:none}
.box b{position:absolute;left:-3px;bottom:100%;font-size:11px;line-height:1;padding:2px 5px;background:#6b3fd4;color:#fff}.box.review b{background:#14150f}
.box:target,.box:hover{background:rgb(107 63 212/.3)}
ol{padding:12px 0 0 22px;font-size:13.5px}li{padding-bottom:8px}li:target{background:#fff}li.fix::marker{color:#6b3fd4;font-weight:700}q{quotes:none;background:#fff;padding:0 4px}small{display:block;color:#3f3e3c;font-size:12.5px;overflow-wrap:anywhere}
</style></head><body>
<header><h1>Wordwide contact sheet</h1><p>${o.fix} to fix, ${o.review} to review. ${esc(o.locales.length)} languages, source ${esc(nameOf(o.source))}${o.locales.some(isRtl) ? ', right-to-left included' : ''}.</p></header>
${rows.map(r => `<h2>${esc(r.page)}, ${r.width} px</h2>\n<div class="row">${r.views.map(view).join('\n')}</div>`).join('\n')}
</body></html>
`
  for (const v of o.views) delete v.id
  return html
}
