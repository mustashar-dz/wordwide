// Starts an installed Chrome, Chromium or Edge with its own temporary profile and talks to it over
// the DevTools protocol, with Node's own WebSocket. Whatever happens, the browser is closed at the end.
import { spawn, execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const wait = ms => new Promise(r => setTimeout(r, ms))

export function findBrowser() {
  if (process.env.CHROME_PATH) return existsSync(process.env.CHROME_PATH) ? process.env.CHROME_PATH : null
  if (process.platform === 'darwin') return ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Google Chrome Canary'].map(n => `/Applications/${n}.app/Contents/MacOS/${n}`).find(existsSync) || null
  if (process.platform === 'win32') return [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean)
    .flatMap(d => ['Google/Chrome/Application/chrome.exe', 'Chromium/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].map(p => join(d, p))).find(existsSync) || null
  for (const n of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'])
    try { return execFileSync('which', [n], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() } catch { /* try the next one */ }
  return null
}

/** On a busy computer a browser sometimes never gets going. Then it is stopped, and a new one with a new profile gets one more chance. */
export async function startBrowser(path = findBrowser(), { timeout = 45000, start = 30000 } = {}) {
  try { return await launch(path, timeout, start) } catch (e) { if (!e.silent) throw e }
  return launch(path, timeout, start)
}
async function launch(path, timeout, start) {
  if (!path) throw new Error('No Chrome, Chromium or Edge was found. Install one, or set CHROME_PATH')
  const profile = mkdtempSync(join(tmpdir(), 'wordwide-'))
  const child = spawn(path, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions',
    '--disable-background-networking', '--disable-component-update', '--disable-sync', '--mute-audio', '--hide-scrollbars', '--force-color-profile=srgb',
    ...(process.platform === 'darwin' ? ['--use-mock-keychain'] : []), ...(process.env.CI ? ['--no-sandbox', '--disable-dev-shm-usage'] : []), 'about:blank',
  ], { stdio: 'ignore', detached: process.platform !== 'win32' })
  let ended = false, failure = null
  child.on('exit', () => { ended = true })
  child.on('error', e => { failure = e; ended = true })

  // The whole group is stopped, so no helper process stays behind.
  const kill = () => {
    if (child.pid) try { process.platform === 'win32' ? execFileSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }) : process.kill(-child.pid, 'SIGKILL') } catch { /* already gone */ }
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }) } catch { /* removed by the system later */ }
  }
  const stop = signal => { kill(); process.exit(128 + { SIGHUP: 1, SIGINT: 2, SIGTERM: 15 }[signal]) }
  const SIGNALS = ['SIGHUP', 'SIGINT', 'SIGTERM'] // SIGHUP: the terminal window was closed
  process.once('exit', kill); for (const s of SIGNALS) process.once(s, stop)
  const release = () => { process.off('exit', kill); for (const s of SIGNALS) process.off(s, stop) }

  try {
    const portFile = join(profile, 'DevToolsActivePort')
    let address = null
    for (const until = Date.now() + start; !address && Date.now() < until;) {
      if (ended) throw new Error(`The browser did not start: ${failure?.message || path}`)
      if (existsSync(portFile)) { const [port, route] = readFileSync(portFile, 'utf8').split('\n'); if (route) address = `ws://127.0.0.1:${port}${route}` }
      if (!address) await wait(100)
    }
    if (!address) throw Object.assign(new Error(`The browser did not answer within ${start / 1000} seconds`), { silent: true })
    const socket = new WebSocket(address)
    await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = () => no(new Error('No connection to the browser')) })

    let id = 0
    const waiting = new Map(), listeners = new Set()
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(data)
      if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); clearTimeout(w?.timer); m.error ? w?.no(new Error(`${w.method}: ${m.error.message}`)) : w?.ok(m.result) }
      else for (const l of listeners) l(m)
    }
    socket.onclose = () => { for (const w of waiting.values()) { clearTimeout(w.timer); w.no(new Error('The browser closed')) } waiting.clear() }
    const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
      if (socket.readyState !== 1) return no(new Error('The browser closed'))
      const n = ++id, timer = setTimeout(() => { waiting.delete(n); no(new Error(`${method} took more than ${timeout / 1000} seconds`)) }, timeout)
      waiting.set(n, { ok, no, method, timer })
      socket.send(JSON.stringify({ id: n, method, params, sessionId }))
    })
    return {
      send, wait,
      get closed() { return ended || socket.readyState !== 1 },
      /** A tab in its own private window, so that cookies and storage of one language never reach the next. */
      async page() {
        const { browserContextId } = await send('Target.createBrowserContext', { disposeOnDetach: true })
        const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId })
        const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
        const mine = new Set()
        return {
          send: (method, params) => send(method, params, sessionId),
          on(fn) { const l = m => { if (m.sessionId === sessionId) fn(m) }; mine.add(l); listeners.add(l) },
          async close() { for (const l of mine) listeners.delete(l); await send('Target.disposeBrowserContext', { browserContextId }).catch(() => {}) },
        }
      },
      async close() {
        await Promise.race([send('Browser.close').catch(() => {}), wait(2000)])
        try { socket.close() } catch { /* closed */ }
        for (let i = 0; i < 20 && !ended; i++) await wait(50)
        kill(); release()
      },
    }
  } catch (e) { kill(); release(); throw e }
}
