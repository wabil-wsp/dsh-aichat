/**
 * dsh-aichat — host half.
 *
 * Owns the loopback reverse proxy process (see ../proxy.cjs) that makes vendor
 * chat sites embeddable, and serves one JSON route the browser half uses for
 * proxy status, restart, and the remembered window geometry.
 *
 * One proxy process, one loopback port per PROXIED chat site (defaults shown;
 * shift them all with AICHAT_BASE_PORT when another instance owns the range):
 *   deepseek -> chat.deepseek.com : 41873
 *   glm      -> chatglm.cn       : 41874
 *   qwen     -> www.qianwen.com  : 41875
 *   kimi     -> www.kimi.com     : direct embed, no proxy port
 *
 * Composition row (profiles/web/cordis.patch.yml):
 *   - id: dsh-aichat
 *     name: dsh-aichat
 *
 * This package deliberately has NO runtime dependencies: the only Node APIs it
 * touches are built-ins, so it installs cleanly into any harness profile.
 */
import { spawn } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-aichat'
export const inject = ['webServer']

const ROUTE = '/dsh-aichat'
const PROXY_SCRIPT = fileURLToPath(new URL('../proxy.cjs', import.meta.url))
const LOG_LIMIT = 2400
const DEFAULT_BASE_PORT = 41873

/**
 * One embedded chat site. Proxied targets get a loopback `port` assigned at
 * startup (base + slot); `direct: true` targets send no framing-blocking
 * headers, so the panel loads the real site in the iframe (first-party cookies,
 * real SSO) instead of paying for a reverse proxy.
 */
const TARGETS = [
  { key: 'deepseek', label: 'DeepSeek', host: 'chat.deepseek.com', port: 0, site: 'https://chat.deepseek.com/' },
  { key: 'glm', label: '智谱 GLM', host: 'chatglm.cn', port: 0, site: 'https://chatglm.cn/' },
  { key: 'qwen', label: '千问', host: 'www.qianwen.com', port: 0, site: 'https://www.qianwen.com/', multiHost: true },
  { key: 'kimi', label: 'Kimi', host: 'www.kimi.com', port: 0, site: 'https://www.kimi.com/', direct: true },
]

/** Assign base+slot ports, honouring AICHAT_BASE_PORT for multi-instance setups. */
function assignPorts() {
  const raw = Number(process.env.AICHAT_BASE_PORT)
  let next = Number.isInteger(raw) && raw > 1024 && raw < 65000 ? raw : DEFAULT_BASE_PORT
  for (const target of TARGETS) {
    if (target.direct === true) {
      target.port = 0
      continue
    }
    target.port = next
    next += 1
  }
}
assignPorts()

/** The proxy child is told exactly which ports to serve. */
function proxyTargetSpec() {
  return TARGETS
    .filter((target) => target.direct !== true)
    .map((target) => `${target.key}=${target.host}:${target.port}`)
    .join(',')
}

let child = null
let logTail = ''
let lastError = ''

function messageOf(error) {
  return error && error.message ? String(error.message) : String(error)
}

function appendLog(chunk) {
  logTail = (logTail + String(chunk)).slice(-LOG_LIMIT)
}

/** `<DSH_HOME>/storages/dsh-aichat.json`, with a plain-home fallback. */
function statePath() {
  const home = process.env.DSH_HOME && String(process.env.DSH_HOME).trim() !== ''
    ? String(process.env.DSH_HOME)
    : join(homedir(), '.dsh')
  return join(home, 'storages', 'dsh-aichat.json')
}

function urlOf(target) {
  // A direct target is loaded from its real origin; a proxied one from loopback.
  if (target.direct === true) return target.site
  return `http://127.0.0.1:${target.port}/`
}

function running() {
  return child !== null && child.exitCode === null && child.killed === false
}

function start() {
  if (running()) return
  try {
    const proc = spawn(process.execPath, [PROXY_SCRIPT], {
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
      // The proxy listens on exactly the ports this half chose, so a shifted
      // AICHAT_BASE_PORT (another instance on the same machine) stays coherent.
      env: Object.assign({}, process.env, { AICHAT_TARGETS: proxyTargetSpec() }),
    })
    proc.stdout.setEncoding('utf8')
    proc.stderr.setEncoding('utf8')
    proc.stdout.on('data', appendLog)
    proc.stderr.on('data', appendLog)
    proc.on('error', (error) => {
      lastError = messageOf(error)
      appendLog(`\n[spawn error] ${lastError}`)
    })
    proc.on('exit', (code, signal) => {
      appendLog(`\n[proxy exited code=${code} signal=${signal}]`)
      if (child === proc) child = null
    })
    child = proc
    lastError = ''
  } catch (error) {
    lastError = messageOf(error)
    appendLog(`\n[start failed] ${lastError}`)
  }
}

function stop() {
  const proc = child
  child = null
  if (proc === null) return
  try { proc.kill() } catch (error) {}
}

async function probeTarget(target) {
  try {
    const response = await fetch(`${urlOf(target)}__aichat/health`, { signal: AbortSignal.timeout(1500) })
    if (!response.ok) return false
    const data = await response.json()
    return data !== null && typeof data === 'object' && data.ok === true
  } catch (error) {
    return false
  }
}

/** Health of one target: proxied targets are probed, direct ones need no proxy. */
async function probeAllTargets() {
  return Promise.all(TARGETS.map((target) => (target.direct === true ? Promise.resolve(true) : probeTarget(target))))
}

/** Poll every target's health endpoint until all answer or the budget runs out. */
async function waitUntilReady(budgetMs = 6000) {
  const deadline = Date.now() + budgetMs
  let results = await probeAllTargets()
  while (results.some((ok) => ok !== true) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250))
    results = await probeAllTargets()
  }
  return results
}

async function readJsonBody(request) {
  const chunks = []
  for await (const chunk of request) chunks.push(chunk)
  const text = Buffer.concat(chunks).toString('utf8')
  if (text.trim() === '') return null
  try {
    return JSON.parse(text)
  } catch (error) {
    return null
  }
}

function sendJson(response, status, value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8')
  response.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'content-length': String(body.length),
    'cache-control': 'no-store',
  })
  response.end(body)
}

function normalizeRect(value) {
  if (value === null || typeof value !== 'object') return null
  const out = {}
  for (const key of ['x', 'y', 'w', 'h']) {
    if (typeof value[key] === 'number' && Number.isFinite(value[key])) out[key] = value[key]
  }
  return Object.keys(out).length === 0 ? null : out
}

async function loadGeometry() {
  try {
    const text = await readFile(statePath(), 'utf8')
    if (text.trim() === '') return null
    const data = JSON.parse(text)
    if (data === null || typeof data !== 'object') return null
    return {
      pill: normalizeRect(data.pill),
      panel: normalizeRect(data.panel),
      tab: typeof data.tab === 'string' ? data.tab : null,
      // Whether the window itself was open / maximized when the app last ran.
      open: data.open === true,
      maximized: data.maximized === true,
    }
  } catch (error) {
    return null
  }
}

async function saveGeometry(value) {
  const file = statePath()
  await mkdir(dirname(file), { recursive: true })
  const payload = {
    version: 3,
    pill: normalizeRect(value && value.pill),
    panel: normalizeRect(value && value.panel),
    tab: value && typeof value.tab === 'string' ? value.tab : null,
    open: Boolean(value && value.open === true),
    maximized: Boolean(value && value.maximized === true),
  }
  await writeFile(file, JSON.stringify(payload, null, 2), 'utf8')
}

function targetView(healthy) {
  const out = []
  for (let index = 0; index < TARGETS.length; index += 1) {
    const target = TARGETS[index]
    out.push({
      key: target.key,
      label: target.label,
      url: urlOf(target),
      site: target.site,
      ok: healthy[index] === true,
    })
  }
  return out
}

/** True only for the official pages of the configured chat sites. */
function isAllowedSite(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return false
  let parsed = null
  try {
    parsed = new URL(raw)
  } catch (error) {
    return false
  }
  if (parsed.protocol !== 'https:') return false
  for (const target of TARGETS) {
    if (parsed.hostname === target.host) return true
  }
  return false
}

/** The platform's "open this URL in the default browser" command. */
function openerOf(url) {
  if (process.platform === 'win32') return { command: 'cmd.exe', args: ['/c', 'start', '', url] }
  if (process.platform === 'darwin') return { command: 'open', args: [url] }
  return { command: 'xdg-open', args: [url] }
}

export function apply(ctx) {
  start()
  ctx.effect(() => () => stop())

  ctx.effect(() =>
    ctx.webServer.register({
      kind: 'prefix',
      path: ROUTE,
      async handler(request, response) {
        let pathname = ROUTE
        try {
          pathname = new URL(request.url || ROUTE, 'http://localhost').pathname
        } catch (error) {
          pathname = ROUTE
        }
        try {
          if (pathname === ROUTE || pathname === `${ROUTE}/api`) {
            if (!running()) start()
            const healthy = await waitUntilReady()
            const geometry = await loadGeometry()
            sendJson(response, 200, {
              ok: healthy.some((ok) => ok === true),
              targets: targetView(healthy),
              running: running(),
              pid: child !== null && typeof child.pid === 'number' ? child.pid : -1,
              error: lastError,
              geometry,
              log: logTail.slice(-800),
              script: PROXY_SCRIPT,
            })
            return
          }
          if (pathname === `${ROUTE}/restart` && request.method === 'POST') {
            stop()
            await new Promise((resolve) => setTimeout(resolve, 300))
            start()
            const healthy = await waitUntilReady()
            sendJson(response, 200, {
              ok: healthy.some((ok) => ok === true),
              targets: targetView(healthy),
              running: running(),
              pid: child !== null && typeof child.pid === 'number' ? child.pid : -1,
              error: lastError,
            })
            return
          }
          if (pathname === `${ROUTE}/geometry` && request.method === 'POST') {
            const body = await readJsonBody(request)
            if (body !== null) await saveGeometry(body)
            sendJson(response, 200, { ok: true })
            return
          }
          if (pathname === `${ROUTE}/open` && request.method === 'POST') {
            const body = await readJsonBody(request)
            const raw = body && typeof body.url === 'string' ? body.url.trim() : ''
            // Only our own chat sites may be launched: this route is reachable by
            // any local process, so an open URL passthrough would be a liability.
            if (isAllowedSite(raw) !== true) {
              sendJson(response, 400, { ok: false, error: 'url not allowed' })
              return
            }
            if (process.env.AICHAT_OPEN_DRY_RUN === '1') {
              appendLog(`\n[open dry-run] ${raw}`)
              sendJson(response, 200, { ok: true, dryRun: true, url: raw })
              return
            }
            try {
              const spec = openerOf(raw)
              const proc = spawn(spec.command, spec.args, { stdio: 'ignore', windowsHide: true, detached: true })
              proc.on('error', (error) => appendLog(`\n[open failed] ${messageOf(error)}`))
              proc.unref()
              appendLog(`\n[open] ${raw}`)
              sendJson(response, 200, { ok: true, url: raw })
            } catch (error) {
              sendJson(response, 500, { ok: false, error: messageOf(error) })
            }
            return
          }
          sendJson(response, 404, { ok: false, error: `unknown route ${pathname}` })
        } catch (error) {
          try {
            sendJson(response, 500, { ok: false, error: messageOf(error) })
          } catch (writeError) {}
        }
      },
    }),
  )
}
