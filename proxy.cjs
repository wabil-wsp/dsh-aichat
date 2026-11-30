'use strict'
// dsh-aichat proxy: loopback reverse proxies that make vendor chat sites
// embeddable in an iframe inside the DSH Web GUI.
//
// Why a proxy at all (chat.deepseek.com): the origin answers with
// `content-security-policy: frame-ancestors 'none'` plus X-Frame-Options, and
// its boot script tags carry `crossorigin` + `integrity` while the CDN only
// allows `Access-Control-Allow-Origin: https://*.deepseek.com` — a plain iframe
// can neither frame the page nor load those scripts. The proxy serves each site
// on 127.0.0.1 and:
//   - strips the frame-blocking + hop-by-hop response headers,
//   - drops `crossorigin` / `integrity` / `onerror` from the boot HTML,
//   - rewrites absolute `https://<target>` redirects to local paths,
//   - re-homes cookies onto the loopback host (no Domain/Secure/Partitioned),
//   - streams non-HTML responses untouched (SSE chat completions work).
//
// Multi-host sites (www.qianwen.com): the page host enforces its origin
// allowlist on the SERVER (`Origin: http://127.0.0.1` answers 403), and the SPA
// talks to sibling API hosts (chat2-api / chat-side / qwen-agent-api / sec …).
// For those targets the proxy also serves `/__up/<host>/<path>`, which forwards
// to that sibling host while claiming `Origin/Referer: https://<page host>`; an
// injected shim rewrites the SPA's absolute sibling URLs onto those same-origin
// paths, so the browser performs no cross-origin request at all.
//
// One server per target, one process for all of them. Loopback only. Closing
// stdin terminates the process, so an orphaned proxy cannot outlive the harness.
const http = require('node:http')
const https = require('node:https')
const zlib = require('node:zlib')

const VERBOSE = process.env.AICHAT_VERBOSE === '1'

const HOP = new Set([
  'connection', 'keep-alive', 'transfer-encoding', 'upgrade', 'content-length',
  'content-security-policy', 'x-frame-options', 'content-encoding',
  'strict-transport-security', 'alt-svc', 'expect',
])

/** Sibling hosts the shim is allowed to map: same registrable domain only. */
const UP_SUFFIX = /(^|\.)(qianwen\.com|tongyi\.com|aliyun\.com)$/i

/** Largest document buffered for HTML sniffing/rewriting before falling back to streaming. */
const SNIFF_LIMIT = 4 * 1024 * 1024

/**
 * Injected before the SPA boots: rewrite absolute sibling-host URLs onto the
 * same-origin `/__up/<host>/…` route. Only same-domain chat hosts are touched;
 * CDNs (alicdn) keep loading directly. Vendor login frames (Alibaba passport)
 * get rewritten too — their `returnUrl` claims the real page origin because the
 * SSO allowlist rejects a loopback URL — and are sandboxed so a `topRedirect`
 * cannot navigate the DSH window away.
 */
const SHIM = [
  '(function(){',
  'var PAGE=window.__aichatPageHost||location.hostname;',
  'var SUF=/(^|\\.)(qianwen\\.com|tongyi\\.com)$/i;',
  'var RET=/([?&](?:returnUrl|redirect_uri|redirectUrl|callbackUrl|callback)=)([^&#]*)/gi;',
  'function map(u){',
  'if(typeof u!=="string")return u;',
  'var m=/^(?:https?:)?\\/\\/([^\\/?#]+)([\\s\\S]*)$/i.exec(u);',
  'if(!m)return u;',
  'var host=m[1].split(":")[0].toLowerCase();',
  'if(host===location.hostname.toLowerCase())return u;',
  'if(!SUF.test(host))return u;',
  'var rest=m[2]||"/";',
  'if(rest.charAt(0)!=="/")rest="/"+rest;',
  'rest=rest.replace(RET,function(all,k){try{return k+encodeURIComponent("https://"+PAGE+"/")}catch(e){return all}});',
  'rest=rest.replace(/([?&])redirectType=topRedirect/gi,"$1redirectType=iframeRedirect");',
  'return"/__up/"+host+rest;',
  '}',
  'window.__aichatMap=map;',
  'try{var f=window.fetch;if(f){window.fetch=function(i,o){try{if(typeof i==="string"){i=map(i)}else if(i&&typeof i.url==="string"){var n=map(i.url);if(n!==i.url)i=new Request(n,i)}}catch(e){}return f.call(this,i,o)}}}catch(e){}',
  'try{var x=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){var a=[].slice.call(arguments);a[1]=map(String(u));return x.apply(this,a)}}catch(e){}',
  'try{if(navigator.sendBeacon){var b=navigator.sendBeacon.bind(navigator);navigator.sendBeacon=function(u,d){return b(map(String(u)),d)}}}catch(e){}',
  'try{var E=window.EventSource;if(E){var W=function(u,c){return new E(map(String(u)),c)};W.prototype=E.prototype;W.CONNECTING=E.CONNECTING;W.OPEN=E.OPEN;W.CLOSED=E.CLOSED;window.EventSource=W}}catch(e){}',
  'var SANDBOX="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals";',
  'function fixFrame(frame){',
  'try{',
  'var src=frame.getAttribute("src");',
  'if(!src)return;',
  'var next=map(src);',
  'if(next===src)return;',
  'if(!frame.hasAttribute("sandbox"))frame.setAttribute("sandbox",SANDBOX);',
  'frame.setAttribute("src",next);',
  '}catch(e){}',
  '}',
  'function scanFrames(){try{var list=document.getElementsByTagName("iframe");for(var i=0;i<list.length;i++)fixFrame(list[i])}catch(e){}}',
  'try{',
  'var setAttr=Element.prototype.setAttribute;',
  'Element.prototype.setAttribute=function(name,value){',
  'if(this&&this.tagName==="IFRAME"&&(name==="src"||name==="SRC")){try{var mapped=map(String(value));if(mapped!==String(value)){if(!this.hasAttribute("sandbox"))setAttr.call(this,"sandbox",SANDBOX);value=mapped}}catch(e){}}',
  'return setAttr.call(this,name,value);',
  '};',
  '}catch(e){}',
  'try{',
  'var prop=Object.getOwnPropertyDescriptor(HTMLIFrameElement.prototype,"src");',
  'if(prop&&prop.set&&prop.get){',
  'Object.defineProperty(HTMLIFrameElement.prototype,"src",{configurable:true,enumerable:prop.enumerable,get:prop.get,set:function(value){',
  'try{var mapped=map(String(value));if(mapped!==String(value)){if(!this.hasAttribute("sandbox"))setAttr.call(this,"sandbox",SANDBOX);value=mapped}}catch(e){}',
  'return prop.set.call(this,value);',
  '}});',
  '}',
  '}catch(e){}',
  'function boot(){',
  'scanFrames();',
  'try{var mo=new MutationObserver(function(){scanFrames()});mo.observe(document.documentElement||document,{childList:true,subtree:true,attributes:true,attributeFilter:["src"]})}catch(e){}',
  '}',
  'if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot);else boot();',
  '})();',
].join('')

const DEFAULT_TARGETS = [
  { key: 'deepseek', host: 'chat.deepseek.com', port: 41873 },
  { key: 'glm', host: 'chatglm.cn', port: 41874 },
  { key: 'qwen', host: 'www.qianwen.com', port: 41875, multiHost: true, shim: true },
]

function targets() {
  // AICHAT_TARGETS="key=host:port,key=host:port" overrides host/port, keeping
  // each known key's extra behaviour (multiHost routing, shim injection).
  const raw = process.env.AICHAT_TARGETS
  if (typeof raw !== 'string' || raw.trim() === '') return DEFAULT_TARGETS
  const out = []
  for (const part of raw.split(',')) {
    const [key, host, port] = part.split(/[=:]/).map((piece) => (piece || '').trim())
    const numeric = Number(port)
    if (!key || !host || !Number.isInteger(numeric)) continue
    const preset = DEFAULT_TARGETS.find((target) => target.key === key)
    out.push(preset ? Object.assign({}, preset, { host, port: numeric }) : { key, host, port: numeric })
  }
  return out.length > 0 ? out : DEFAULT_TARGETS
}

function cookieNames(header) {
  if (!header) return []
  return String(header).split(';').map((part) => part.split('=')[0].trim()).filter(Boolean)
}

function sanitizeSetCookie(values) {
  return values.map((raw) => {
    let out = String(raw)
    out = out.replace(/;\s*Domain=[^;]+/gi, '')
    out = out.replace(/;\s*Secure/gi, '')
    out = out.replace(/;\s*Partitioned/gi, '')
    if (/;\s*SameSite=None/gi.test(out) && !/;\s*Secure/gi.test(out)) {
      out = out.replace(/;\s*SameSite=None/gi, '; SameSite=Lax')
    }
    return out
  })
}

/**
 * Drop → paste bridge, injected into every proxied site.
 *
 * Pasting an image works on all of these composers, but several sites either
 * ignore an OS file drop (Qianwen's handler calls preventDefault and then does
 * nothing when it is not happy with the drop target) or never wired one up.
 * Rather than guessing from `defaultPrevented`, this watches the network for an
 * upload-ish request after the drop and only falls back to a synthetic paste —
 * the code path the user already proved works — when nothing was uploaded.
 */
const DROP_BRIDGE = [
  '(function(){',
  'if(window.__aichatDropBridge)return;window.__aichatDropBridge=1;',
  'var lastUpload=0;',
  'var UP=/upload|material|restore|binary|attach|\\/file\\//i;',
  'try{var f=window.fetch;if(f&&!f.__aichatHooked){var wf=function(i){try{var u=typeof i==="string"?i:(i&&i.url)||"";if(UP.test(String(u)))lastUpload=Date.now()}catch(e){};return f.apply(this,arguments)};wf.__aichatHooked=1;window.fetch=wf}}catch(e){}',
  'try{',
  'var xo=XMLHttpRequest.prototype.open;',
  'if(xo&&!xo.__aichatHooked){var wo=function(m,u){try{this.__aichatUrl=String(u)}catch(e){};return xo.apply(this,arguments)};wo.__aichatHooked=1;XMLHttpRequest.prototype.open=wo}',
  'var xs=XMLHttpRequest.prototype.send;',
  'if(xs&&!xs.__aichatHooked){var ws=function(){try{if(UP.test(String(this.__aichatUrl||"")))lastUpload=Date.now()}catch(e){};return xs.apply(this,arguments)};ws.__aichatHooked=1;XMLHttpRequest.prototype.send=ws}',
  '}catch(e){}',
  'function focusTarget(){',
  'var a=document.activeElement;',
  'if(a&&a!==document.body&&a!==document.documentElement)return a;',
  'var c=document.querySelector("textarea,[contenteditable]");',
  'return c||document.body;',
  '}',
  'function bridge(files,dropAt){',
  'try{',
  'if(lastUpload>dropAt)return;',
  'var C=window.ClipboardEvent;if(!C)return;',
  'var dt=new DataTransfer();',
  'for(var i=0;i<files.length;i++)dt.items.add(files[i]);',
  'var t=focusTarget();',
  'try{t.focus&&t.focus()}catch(e){}',
  'var ev=new C("paste",{clipboardData:dt,bubbles:true,cancelable:true});',
  't.dispatchEvent(ev);',
  'if(!ev.defaultPrevented){document.dispatchEvent(new C("paste",{clipboardData:dt,bubbles:true,cancelable:true}))}',
  '}catch(e){}',
  '}',
  'window.addEventListener("drop",function(e){',
  'var tr=e.dataTransfer;',
  'if(!tr||!tr.files||tr.files.length===0)return;',
  'var files=[];',
  'for(var i=0;i<tr.files.length;i++)files.push(tr.files[i]);',
  'var dropAt=Date.now();',
  'setTimeout(function(){bridge(files,dropAt)},1200);',
  '},false);',
  '})();',
].join('')

function rewriteHtml(html, target) {
  let out = html
    .replace(/\s+crossorigin(=(["'])[^"']*\2)?/gi, '')
    .replace(/\s+integrity=(["'])[^"']*\1/gi, '')
    .replace(/\s+onerror=(["'])[^"']*\1/gi, '')
  if (target === null || target === undefined) return out
  const parts = []
  if (target.shim === true) {
    // Multi-host sites need the origin/path shim before their own bundles run.
    parts.push(`<script>window.__aichatPageHost=${JSON.stringify(target.host)}</script>`)
    parts.push(`<script>${SHIM}</script>`)
  }
  // Every proxied site gets the drop→paste bridge.
  parts.push(`<script>${DROP_BRIDGE}</script>`)
  const tag = parts.join('')
  if (/<head[^>]*>/i.test(out)) return out.replace(/<head[^>]*>/i, (match) => match + tag)
  if (/<html[^>]*>/i.test(out)) return out.replace(/<html[^>]*>/i, (match) => match + tag)
  return tag + out
}

function decode(buf, encoding) {
  const enc = String(encoding || '').toLowerCase()
  try {
    if (enc === 'gzip' || enc === 'x-gzip') return zlib.gunzipSync(buf)
    if (enc === 'deflate') return zlib.inflateSync(buf)
    if (enc === 'br') return zlib.brotliDecompressSync(buf)
  } catch (error) {
    return buf
  }
  return buf
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/** First bytes that identify an HTML document, whatever the upstream claims. */
function looksLikeHtml(buffer) {
  const head = buffer.slice(0, 512).toString('utf8').replace(/^\s+/, '').toLowerCase()
  return head.startsWith('<!doctype html') || head.startsWith('<html') || head.startsWith('<!--')
}

/** Split `/__up/<host>/<rest>?query` into its sibling host and remaining path. */
function parseUp(path) {
  const match = /^\/__up\/([^/?#]+)([\s\S]*)$/.exec(path)
  if (match === null) return null
  let host = ''
  try {
    host = decodeURIComponent(match[1]).toLowerCase()
  } catch (error) {
    return null
  }
  if (!UP_SUFFIX.test(host)) return null
  const rest = match[2] === '' ? '/' : match[2]
  return { host, rest: rest.charAt(0) === '/' ? rest : `/${rest}` }
}

/** Build one loopback proxy server for a single upstream target. */
function createProxy(target) {
  const pageHost = target.host

  return http.createServer((request, response) => {
    const rawPath = request.url || '/'

    if (rawPath === '/__aichat/health' || rawPath.startsWith('/__aichat/health?')) {
      const body = Buffer.from(
        JSON.stringify({ ok: true, target: pageHost, key: target.key, port: target.port, pid: process.pid }),
        'utf8',
      )
      response.writeHead(200, {
        'content-type': 'application/json; charset=utf-8',
        'content-length': String(body.length),
        'cache-control': 'no-store',
        'access-control-allow-origin': '*',
      })
      response.end(body)
      return
    }

    let upstreamHost = pageHost
    let upstreamPath = rawPath
    let upstreamOrigin = `https://${pageHost}`

    if (target.multiHost === true) {
      const up = parseUp(rawPath)
      if (up !== null) {
        upstreamHost = up.host
        upstreamPath = up.rest
        // Claim the page origin: these siblings allow only that origin (403 otherwise).
        upstreamOrigin = `https://${pageHost}`
      }
    }

    const upstreamHeaders = {}
    for (const [key, value] of Object.entries(request.headers)) {
      if (key === 'host' || key === 'origin' || key === 'referer' || key === 'connection') continue
      if (key === 'cookie') continue
      upstreamHeaders[key] = value
    }
    upstreamHeaders.host = upstreamHost
    upstreamHeaders.origin = upstreamOrigin
    upstreamHeaders.referer = `${upstreamOrigin}/`
    upstreamHeaders['accept-encoding'] = 'identity'

    const incomingNames = cookieNames(request.headers.cookie)
    const forwarded = incomingNames.filter((name) => !/^dsh/i.test(name))
    if (forwarded.length > 0) {
      const pairs = String(request.headers.cookie)
        .split(';')
        .map((part) => part.trim())
        .filter((part) => forwarded.includes(part.split('=')[0].trim()))
      if (pairs.length > 0) upstreamHeaders.cookie = pairs.join('; ')
    }

    const upstream = https.request(
      { host: upstreamHost, port: 443, method: request.method, path: upstreamPath, headers: upstreamHeaders },
      (up) => {
        // Upload traffic is the one flow worth naming in the rolling log: when a
        // dragged file fails, the host route surfaces which endpoint refused it.
        // Qianwen uploads to /1/material/binary/restore, so the match covers the
        // wordings the three sites actually use. AICHAT_VERBOSE=1 logs everything.
        const uploadish = /upload|file|attach|material|restore|binary|multipart/i.test(upstreamPath)
        if (VERBOSE === true || uploadish === true || (request.method !== 'GET' && up.statusCode >= 400)) {
          console.log(
            `[${target.key}] ${request.method} ${up.statusCode} ${upstreamHost}${String(upstreamPath).slice(0, 110)}`
            + ` ct=${String(up.headers['content-type'] || '-')}`
            + ` rct=${String(request.headers['content-type'] || '-').split(';')[0]}`,
          )
        }
        const setCookies = up.headers['set-cookie']
        const out = {}
        for (const [key, value] of Object.entries(up.headers)) {
          if (HOP.has(key)) continue
          if (key === 'set-cookie') continue
          if (key === 'location' && typeof value === 'string') {
            out[key] = value
              .replace(new RegExp(`^https?://${escapeRegExp(pageHost)}`), '')
              .replace(
                new RegExp(`^https?://([^/]+\\.(?:qianwen\\.com|tongyi\\.com|aliyun\\.com))`, 'i'),
                (_full, sibling) => (target.multiHost === true ? `/__up/${sibling}` : `https://${sibling}`),
              )
            continue
          }
          out[key] = value
        }
        if (Array.isArray(setCookies) && setCookies.length > 0) out['set-cookie'] = sanitizeSetCookie(setCookies)
        if (out['access-control-allow-origin'] !== undefined) delete out['access-control-allow-origin']

        const isHtml = String(up.headers['content-type'] || '').includes('text/html')
        // Some origins sniff the UA and answer `text/plain` for a document
        // (www.qianwen.com does). A navigation request still says
        // `Accept: text/html`, so sniff the body and treat it as HTML anyway —
        // otherwise the frame would render the markup as text and no shim.
        const wantsHtml = String(request.headers.accept || '').includes('text/html')
        const sniff = isHtml !== true && wantsHtml === true && request.method === 'GET'

        if (isHtml !== true && sniff !== true) {
          response.writeHead(up.statusCode || 502, out)
          up.pipe(response)
          return
        }

        const chunks = []
        let overflow = false
        up.on('data', (chunk) => {
          if (overflow) return
          chunks.push(chunk)
          let total = 0
          for (const piece of chunks) total += piece.length
          if (total > SNIFF_LIMIT) overflow = true
        })
        up.on('end', () => {
          const buffered = Buffer.concat(chunks)
          const decodeAndRewrite = (html) => {
            const body = Buffer.from(rewriteHtml(html, target), 'utf8')
            out['content-length'] = String(body.length)
            response.writeHead(up.statusCode || 502, out)
            response.end(body)
          }
          if (overflow === true) {
            // Too large to buffer: pass the original bytes through untouched.
            out['content-type'] = up.headers['content-type']
            out['content-length'] = String(buffered.length)
            response.writeHead(up.statusCode || 502, out)
            response.end(buffered)
            return
          }
          const raw = decode(buffered, up.headers['content-encoding'])
          if (isHtml === true) {
            decodeAndRewrite(raw.toString('utf8'))
            return
          }
          if (looksLikeHtml(raw) === true) {
            const text = raw.toString('utf8')
            const charset = /charset=([\w-]+)/i.exec(String(up.headers['content-type'] || ''))
            out['content-type'] = `text/html; charset=${charset === null ? 'utf-8' : charset[1]}`
            decodeAndRewrite(text)
            return
          }
          out['content-length'] = String(buffered.length)
          response.writeHead(up.statusCode || 502, out)
          response.end(buffered)
        })
      },
    )

    upstream.on('error', (error) => {
      // A connection/TLS failure never reaches the response branch, so it needs
      // its own log line — otherwise a failed upload looks like "nothing happened".
      console.log(`[${target.key}] NET-ERR ${request.method} ${upstreamHost}${String(upstreamPath).slice(0, 90)} :: ${error.code || ''} ${error.message}`)
      if (!response.headersSent) response.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' })
      response.end(`dsh-aichat proxy upstream error (${upstreamHost}): ${error.message}`)
    })

    request.pipe(upstream)
  })
}

const servers = []
let shuttingDown = false

function shutdown() {
  for (const server of servers) {
    try { server.close() } catch (error) {}
  }
  // Let queued handles settle before leaving: an immediate process.exit() from a
  // closing stdin handler can trip a libuv handle assertion on Windows.
  setTimeout(() => process.exit(0), 300)
}

function onStdinDone() {
  if (shuttingDown) return
  shuttingDown = true
  shutdown()
}

// A detached diagnostic run has no live stdin, so the orphan guard would shut it
// down immediately; AICHAT_NO_STDIN_GUARD=1 skips it for such a probe.
if (process.env.AICHAT_NO_STDIN_GUARD !== '1') {
  process.stdin.resume()
  process.stdin.on('end', onStdinDone)
  process.stdin.on('close', onStdinDone)
}

function listen(server, target, attempt) {
  server.once('error', (error) => {
    if (error && error.code === 'EADDRINUSE' && attempt < 20) {
      setTimeout(() => listen(server, target, attempt + 1), 250)
      return
    }
    if (error && error.code === 'EADDRINUSE') {
      console.log(`dsh-aichat: port ${target.port} (${target.host}) already in use - reusing existing proxy`)
      return
    }
    console.error(`dsh-aichat: ${target.key} proxy failed: ${error && error.message}`)
  })
  server.listen(target.port, '127.0.0.1', () => {
    console.log(`dsh-aichat proxy [${target.key}] ${target.host} -> http://127.0.0.1:${target.port}/`)
  })
}

for (const target of targets()) {
  const server = createProxy(target)
  servers.push(server)
  listen(server, target, 0)
}
