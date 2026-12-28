import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { findBrowser } from '../skills/wordwide/scripts/lib/chrome.mjs'

export const lab = name => fileURLToPath(new URL(`../lab/${name}`, import.meta.url))
export const bin = fileURLToPath(new URL('../cli/wordwide.mjs', import.meta.url))
export const skip = findBrowser() ? false : 'no Chrome, Chromium or Edge on this computer'
export const temp = t => { const d = mkdtempSync(join(tmpdir(), 'wordwide-look-test-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d }
export const pattern = '?lang={locale}'
