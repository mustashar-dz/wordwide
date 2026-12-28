// Shows the lab in your own browser. The tools do not need it: they serve the folders themselves.
import { fileURLToPath } from 'node:url'
import { serve } from '../skills/wordwide/scripts/look.mjs'

const port = Number(process.env.PORT) || 4020
try {
  const { url } = await serve(fileURLToPath(new URL('.', import.meta.url)), port)
  console.log(`Fixed shop   ${url}fixed/?lang=ar\nBroken shop  ${url}broken/?lang=ar\n\nIn the browser console, setLang('de') changes the language without a reload. Ctrl+C stops.`)
} catch (e) {
  console.error(e.code === 'EADDRINUSE' ? `Port ${port} is in use. Choose another one: PORT=4021 node lab/server.mjs` : `Could not start: ${e.message}`)
  process.exitCode = 2
}
