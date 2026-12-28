#!/usr/bin/env node
const TOOLS = {
  scan: 'text written in the code, and code that breaks in other languages',
  check: 'translation files compared with the source language',
  pseudo: 'two fake languages, to find layout problems before translating',
  look: 'every page in every language, in a real browser',
}
const [name, ...rest] = process.argv.slice(2)
if (!Object.hasOwn(TOOLS, name ?? '')) {
  const asked = !name || name === '--help' || name === '-h'
  console.log(`${asked ? '' : `There is no tool called "${name}".\n\n`}Usage: wordwide <tool> [options]\n\n${Object.entries(TOOLS).map(([k, t]) => `  ${k.padEnd(7)} ${t}`).join('\n')}\n\nwordwide <tool> --help shows the options.`)
  process.exitCode = asked ? 0 : 2
} else {
  try { process.exitCode = await (await import(`../skills/wordwide/scripts/${name}.mjs`)).main(rest) }
  catch (e) { console.error(`Could not run: ${e.message}`); process.exitCode = 2 }
}
