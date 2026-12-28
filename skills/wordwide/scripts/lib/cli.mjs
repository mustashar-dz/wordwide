import { realpathSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'

/** Parse options. A wrong option stops with exit code 2 and a clear sentence. */
export function options(argv, spec) {
  const { values, positionals } = parseArgs({ args: argv, allowPositionals: true, options: { json: { type: 'boolean' }, help: { type: 'boolean', short: 'h' }, ...spec } })
  return { ...values, _: positionals }
}
export const list = s => (s || '').split(',').map(x => x.trim()).filter(Boolean)
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
export const cut = (s, n = 60) => { const t = s.replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 3)}...` : t }

/** Run main() when the file is started directly, not when it is imported. */
export function direct(url, main) {
  if (!process.argv[1] || realpathSync(process.argv[1]) !== fileURLToPath(url)) return
  main(process.argv.slice(2)).then(c => { process.exitCode = c }, e => { console.error(`Could not run: ${e.message}`); process.exitCode = 2 })
}
