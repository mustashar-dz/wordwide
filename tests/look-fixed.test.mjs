import test from 'node:test'
import assert from 'node:assert/strict'
import { look } from '../skills/wordwide/scripts/look.mjs'
import { lab, skip, temp, pattern } from './helpers.mjs'

test('look: the fixed shop has no finding in six languages', { skip }, async t => {
  const o = await look([lab('fixed')], { locales: ['en', 'ar', 'de', 'ja', 'fr', 'hi'], pattern, out: temp(t) })
  assert.deepEqual(o.views.flatMap(v => v.faults.map(f => [v.locale, v.width, f.kind, f.el, f.detail])), [])
})
