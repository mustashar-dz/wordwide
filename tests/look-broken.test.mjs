import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { look } from '../skills/wordwide/scripts/look.mjs'
import { lab, skip, temp, pattern } from './helpers.mjs'

const of = (o, locale, width) => o.views.find(v => v.locale === locale && v.width === width).faults.map(f => `${f.kind} ${f.el} ${f.text}`).join('\n')

test('look: finds what is broken on the screen of the broken shop', { skip }, async t => {
  const out = temp(t)
  const o = await look([lab('broken')], { locales: ['en', 'ar', 'de', 'hi'], pattern, out })
  assert.match(of(o, 'en', 390), /^lang /m)
  assert.match(of(o, 'ar', 390), /^overlap p\.price/m)
  assert.match(of(o, 'ar', 390), /^source a\.btn Book a repair/m)
  assert.match(of(o, 'ar', 390), /^source .*Carry it for ten more years/m)
  assert.match(of(o, 'ar', 390), /^spacing p\.over/m)
  assert.match(of(o, 'ar', 1440), /^align p\.note/m)
  assert.match(of(o, 'ar', 1440), /^outside section#repairs h2/m)
  assert.match(of(o, 'de', 390), /^sideways section#letter button/m)
  assert.match(of(o, 'de', 390), /^clipped a\.btn Jetzt Schirm aussuchen/m)
  assert.match(of(o, 'de', 390), /^raw li#mended .*undefined/m)
  assert.match(of(o, 'hi', 1440), /^source p\.lead/m)
  assert.doesNotMatch(of(o, 'de', 1440), /^(sideways|overlap|outside)/m)
  for (const v of o.views) assert.ok(existsSync(join(out, v.picture)))
  const page = readFileSync(o.sheet, 'utf8')
  assert.equal(page.match(/src="data:image\/jpeg/g).length, 8)
  assert.doesNotMatch(page, /(?:src|href)="(?!data:|#)/)
})
