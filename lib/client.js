/**
 * dsh-aichat — Web client half.
 *
 * Registers one `shell.overlay` occupant: a draggable DeepSeek pill plus the
 * floating chat window it opens. Both are positioned in viewport coordinates
 * and remember where the user put them (geometry round-trips through the host
 * route `<ROUTE>/geometry`). The window embeds the loopback proxy the host half
 * runs, because chat.deepseek.com refuses to be framed directly.
 */
window.__ModuleLoader__.load({
  id: 'dsh-aichat',
  factory: (require) => {
    var module = { exports: {} }
    var exports = module.exports
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' })

    const React = require('react')
    const h = React.createElement

    const ROUTE = '/dsh-aichat'
    const HOME = 'https://chat.deepseek.com/'
    const STYLE_ID = 'dsh-aichat-styles'
    const DEFAULT_PANEL = { w: 500, h: 740 }
    const MIN_PANEL = { w: 380, h: 320 }
    const DRAG_THRESHOLD = 4

    const CSS = [
      '.dsc-panel{position:fixed;box-sizing:border-box;display:flex;flex-direction:column;border-radius:14px;overflow:hidden;pointer-events:auto;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#111);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));box-shadow:0 24px 60px rgba(0,0,0,.3),0 2px 8px rgba(0,0,0,.12);z-index:2147483000;font-size:13px;line-height:1.5}',
      '.dsc-head{display:flex;align-items:center;gap:8px;flex:0 0 auto;padding:7px 9px;cursor:grab;user-select:none;touch-action:none;background:var(--dsw-alias-bg-layer-2,#f6f7f9);border-bottom:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.08))}',
      '.dsc-head:active{cursor:grabbing}',
      '.dsc-dot{width:8px;height:8px;border-radius:50%;flex:0 0 auto;background:var(--dsw-alias-state-success-primary,#22c55e);box-shadow:0 0 0 3px rgba(34,197,94,.16)}',
      '.dsc-dot.off{background:var(--dsw-alias-label-secondary,#9aa0a6);box-shadow:none}',
      '.dsc-title{flex:1 1 auto;min-width:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dsc-tabs{display:flex;align-items:center;gap:2px;flex:1 1 auto;min-width:0;padding:2px;border-radius:8px;background:var(--dsw-alias-border-l1,rgba(0,0,0,.07))}',
      '.dsc-tab{all:unset;cursor:pointer;flex:1 1 auto;min-width:0;text-align:center;padding:3px 9px;border-radius:6px;font-size:12px;line-height:1.4;color:var(--dsw-alias-label-secondary,#6b7280);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.dsc-tab:hover{color:var(--dsw-alias-label-primary,#111)}',
      '.dsc-tab.on{background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#111);font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.16)}',
      '.dsc-tab.dead{color:var(--dsw-alias-state-error-primary,#dc2626)}',
      '.dsc-pane{position:absolute;inset:0}',
      '.dsc-pane.off{display:none}',
      '.dsc-hbtn{all:unset;flex:0 0 auto;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;min-width:22px;height:22px;padding:0 5px;border-radius:6px;font-size:13px;color:var(--dsw-alias-label-secondary,#6b7280);text-decoration:none}',
      '.dsc-hbtn:hover{background:var(--dsw-alias-border-l1,rgba(0,0,0,.08));color:var(--dsw-alias-label-primary,#111)}',
      '.dsc-hbtn.on{color:var(--dsw-alias-brand-primary,#4d6bfe)}',
      '.dsc-panel.max{border-radius:0;border-color:transparent}',
      '.dsc-panel.max .dsc-head{cursor:default}',
      '.dsc-body{position:relative;flex:1 1 auto;min-height:0;background:#fff}',
      '.dsc-frame{display:block;width:100%;height:100%;border:0;background:#fff}',
      '.dsc-boot{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:24px;text-align:center;background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-secondary,#6b7280)}',
      '.dsc-spin{width:22px;height:22px;border-radius:50%;border:2px solid var(--dsw-alias-border-l2,rgba(0,0,0,.16));border-top-color:var(--dsw-alias-brand-primary,#4d6bfe);animation:dsc-spin .8s linear infinite}',
      '@keyframes dsc-spin{to{transform:rotate(360deg)}}',
      '.dsc-err{color:var(--dsw-alias-state-error-primary,#dc2626);font-size:12px;max-width:100%;word-break:break-word;white-space:pre-wrap}',
      '.dsc-primary{all:unset;cursor:pointer;padding:5px 14px;border-radius:8px;font-size:12px;font-weight:600;color:#fff;background:var(--dsw-alias-brand-primary,#4d6bfe)}',
      '.dsc-link{font-size:12px;color:var(--dsw-alias-brand-primary,#4d6bfe);cursor:pointer;text-decoration:none}',
      '.dsc-hint{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);max-width:calc(100% - 28px);padding:8px 12px;border-radius:10px;font-size:12px;line-height:1.55;text-align:center;background:var(--dsw-alias-bg-overlay,#1f2023);color:var(--dsw-alias-label-primary,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(255,255,255,.18));box-shadow:0 10px 28px rgba(0,0,0,.35);pointer-events:none;z-index:3}',
      '.dsc-grip{position:absolute;right:2px;bottom:2px;width:18px;height:18px;pointer-events:none;z-index:3;opacity:.55}',
      '.dsc-grip:after{content:"";position:absolute;right:3px;bottom:3px;width:9px;height:9px;border-right:2px solid var(--dsw-alias-border-l2,rgba(0,0,0,.45));border-bottom:2px solid var(--dsw-alias-border-l2,rgba(0,0,0,.45));border-bottom-right-radius:3px}',
      '.dsc-rz{position:absolute;z-index:4;touch-action:none}',
      '.dsc-rz.n{left:10px;right:10px;top:0;height:6px;cursor:ns-resize}',
      '.dsc-rz.s{left:10px;right:10px;bottom:0;height:6px;cursor:ns-resize}',
      '.dsc-rz.w{top:10px;bottom:10px;left:0;width:6px;cursor:ew-resize}',
      '.dsc-rz.e{top:10px;bottom:10px;right:0;width:6px;cursor:ew-resize}',
      '.dsc-rz.nw{left:0;top:0;width:20px;height:20px;cursor:nwse-resize}',
      '.dsc-rz.ne{right:0;top:0;width:20px;height:20px;cursor:nesw-resize}',
      '.dsc-rz.sw{left:0;bottom:0;width:20px;height:20px;cursor:nesw-resize}',
      '.dsc-rz.se{right:0;bottom:0;width:20px;height:20px;cursor:nwse-resize}',
      '.dsc-menu{position:fixed;z-index:2147483001;min-width:200px;padding:5px;border-radius:10px;background:var(--dsw-alias-bg-overlay,#fff);color:var(--dsw-alias-label-primary,#111);border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.16));box-shadow:0 14px 36px rgba(0,0,0,.32);font-size:12px;line-height:1.5}',
      '.dsc-menu-item{all:unset;display:flex;flex-direction:column;gap:2px;width:100%;box-sizing:border-box;padding:7px 10px;border-radius:7px;cursor:pointer}',
      '.dsc-menu-item:hover{background:var(--dsw-alias-border-l1,rgba(0,0,0,.07))}',
      '.dsc-menu-title{font-weight:600;font-size:12px}',
      '.dsc-menu-sub{font-size:11px;color:var(--dsw-alias-label-secondary,#6b7280);word-break:break-all}',
      '.dsc-size{position:absolute;right:12px;bottom:12px;padding:2px 8px;border-radius:6px;font-size:11px;line-height:1.6;background:rgba(0,0,0,.75);color:#fff;pointer-events:none;z-index:5;font-variant-numeric:tabular-nums}',
      '.dsc-pill{position:fixed;box-sizing:border-box;display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border-radius:999px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.14));background:var(--dsw-alias-bg-overlay,#fff);color:var(--dsw-alias-label-primary,#111);box-shadow:0 6px 20px rgba(0,0,0,.2);cursor:grab;user-select:none;touch-action:none;pointer-events:auto;font-size:12px;font-weight:600;white-space:nowrap;width:max-content;height:auto;max-width:180px;max-height:44px;z-index:2147483000;opacity:.4;transition:opacity .15s ease,border-color .15s ease,color .15s ease}',
      '.dsc-pill:hover{opacity:1;border-color:var(--dsw-alias-brand-primary,#4d6bfe);color:var(--dsw-alias-brand-primary,#4d6bfe)}',
      '.dsc-pill:active{opacity:1;cursor:grabbing}',
      '.dsc-pill.compact{width:28px;height:28px;padding:0;gap:0;justify-content:center;border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,.16)}',
    ].join('\n')

    function insertStyles() {
      if (typeof document === 'undefined' || !document.head) return
      if (document.getElementById(STYLE_ID)) return
      const element = document.createElement('style')
      element.id = STYLE_ID
      element.textContent = CSS
      document.head.appendChild(element)
    }

    function removeStyles() {
      if (typeof document === 'undefined') return
      const element = document.getElementById(STYLE_ID)
      if (element && element.parentNode) element.parentNode.removeChild(element)
    }

    const state = {
      open: false,
      maximized: false,
      hint: '',
      tabs: [],
      active: 'deepseek',
      mounted: {},
      reloads: {},
      loading: false,
      error: '',
      ready: false,
      pill: null,
      panel: null,
    }
    const listeners = new Set()

    function emit() {
      listeners.forEach((listener) => {
        try {
          listener()
        } catch (error) {}
      })
    }

    function useShared() {
      const [, force] = React.useState(0)
      React.useEffect(() => {
        const listener = () => force((value) => value + 1)
        listeners.add(listener)
        return () => listeners.delete(listener)
      }, [])
      return state
    }

    async function request(path, options) {
      const response = await fetch(ROUTE + path, options)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return await response.json()
    }

    function currentTab() {
      for (const tab of state.tabs) {
        if (tab.key === state.active) return tab
      }
      return state.tabs.length > 0 ? state.tabs[0] : null
    }

    function hasUsableTab() {
      for (const tab of state.tabs) {
        if (tab.ok === true) return true
      }
      return false
    }

    function ingestTargets(info) {
      const raw = info && Array.isArray(info.targets) ? info.targets : []
      const tabs = []
      for (const entry of raw) {
        if (entry === null || typeof entry !== 'object' || typeof entry.url !== 'string') continue
        const key = String(entry.key || '')
        if (key === '') continue
        tabs.push({
          key,
          label: String(entry.label || entry.key || ''),
          url: entry.url,
          site: typeof entry.site === 'string' ? entry.site : '',
          ok: entry.ok === true,
        })
      }
      // Compatibility with a host half that predates tabs (single `url` field).
      if (tabs.length === 0 && info && typeof info.url === 'string' && info.url !== '') {
        tabs.push({
          key: 'deepseek',
          label: 'DeepSeek',
          url: info.url,
          site: 'https://chat.deepseek.com/',
          ok: info.ok === true,
        })
      }
      if (tabs.length === 0) return
      state.tabs = tabs
      let known = false
      for (const tab of tabs) {
        if (tab.key === state.active) known = true
      }
      if (!known) state.active = tabs[0].key
    }

    function applyGeometry(geometry) {
      if (geometry === null || typeof geometry !== 'object') return
      if (geometry.pill && typeof geometry.pill.x === 'number' && typeof geometry.pill.y === 'number') {
        state.pill = { x: geometry.pill.x, y: geometry.pill.y }
      }
      if (geometry.panel) {
        const source = geometry.panel
        state.panel = {
          x: typeof source.x === 'number' ? source.x : null,
          y: typeof source.y === 'number' ? source.y : null,
          w: typeof source.w === 'number' ? source.w : DEFAULT_PANEL.w,
          h: typeof source.h === 'number' ? source.h : DEFAULT_PANEL.h,
        }
      }
      if (typeof geometry.tab === 'string' && geometry.tab !== '') state.active = geometry.tab
      // A saved tab may no longer exist (a target was replaced); leaving the
      // active key dangling would render every pane hidden — a blank window.
      sanitizeActiveTab()
      // Restore the window exactly as the user left it: open at its own rect,
      // and maximized if that is how the app was closed.
      if (geometry.open === true) state.open = true
      if (geometry.maximized === true) state.maximized = true
    }

    function sanitizeActiveTab() {
      if (state.tabs.length === 0) return
      for (const tab of state.tabs) {
        if (tab.key === state.active) return
      }
      state.active = state.tabs[0].key
    }

    let saveTimer = null
    function saveGeometry() {
      if (saveTimer !== null && typeof clearTimeout === 'function') clearTimeout(saveTimer)
      const payload = JSON.stringify({
        pill: state.pill,
        panel: state.panel,
        tab: state.active,
        open: state.open === true,
        maximized: state.maximized === true,
      })
      const run = () => {
        saveTimer = null
        fetch(ROUTE + '/geometry', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: payload,
        }).catch(() => {})
      }
      if (typeof setTimeout === 'function') saveTimer = setTimeout(run, 220)
      else run()
    }

    async function boot(force) {
      if (state.loading) return
      state.loading = true
      state.error = ''
      emit()
      try {
        const info = force === true
          ? await request('/restart', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })
          : await request('/api')
        const wasReady = state.ready
        ingestTargets(info)
        if (state.tabs.length > 0) {
          if (wasReady !== true) {
            applyGeometry(info.geometry)
            state.ready = true
          }
          if (info.ok !== true) {
            const dead = []
            for (const tab of state.tabs) {
              if (tab.ok !== true) dead.push(tab.label)
            }
            state.error = dead.length > 0 ? `本地代理未就绪：${dead.join('、')}` : ''
            if (state.error !== '' && info.log) state.error += `\n${String(info.log).slice(-300)}`
          }
        } else {
          state.error = info && info.error ? String(info.error) : '本地代理未就绪'
          if (info && info.log) state.error += `\n${String(info.log).slice(-300)}`
        }
      } catch (error) {
        state.error = error && error.message ? String(error.message) : String(error)
      }
      state.loading = false
      emit()
    }

    function toggleWindow() {
      state.open = state.open !== true
      emit()
      // Remember the open/closed state so the next launch restores it.
      saveGeometry()
      if (state.open === true && state.tabs.length === 0) boot(false)
    }

    function closeWindow() {
      state.open = false
      emit()
      saveGeometry()
    }

    /** Fill the DSH viewport; the previous rect stays in `state.panel` untouched. */
    function toggleMaximize() {
      state.maximized = state.maximized !== true
      emit()
      saveGeometry()
    }

    function selectTab(key) {
      if (key === state.active) return
      state.active = key
      state.mounted[key] = true
      emit()
      saveGeometry()
    }

    function reloadFrame() {
      const tab = currentTab()
      if (tab === null) return
      state.reloads[tab.key] = (state.reloads[tab.key] || 0) + 1
      emit()
    }

    let hintTimer = null
    /** Transient in-panel notice (used by the file-drop guard). */
    function showHint(text) {
      state.hint = text
      emit()
      if (hintTimer !== null) clearTimeout(hintTimer)
      hintTimer = setTimeout(() => {
        hintTimer = null
        state.hint = ''
        emit()
      }, 4200)
    }

    function whaleIcon(size) {
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.8,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
        },
        h('path', { d: 'M20.5 11.8c0 4.2-3.8 7.6-8.5 7.6-1.2 0-2.4-.2-3.5-.7L4 21l1.6-4.4c-.9-1.4-1.4-3-1.4-4.8 0-4.2 3.8-7.6 8.5-7.6s8.5 3.4 8.5 7.6Z' }),
      )
    }

    /** The frame the panel may occupy: the viewport, in viewport coordinates. */
    function viewportRect() {
      const width = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280
      const height = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 800
      return { left: 0, top: 0, width, height }
    }

    function layerRectOf(element, fallback) {
      if (element && element.parentElement) {
        const rect = element.parentElement.getBoundingClientRect()
        // A slot wrapper whose only child is position:fixed measures 0×0 (it has
        // no in-flow content), and using that as the drag boundary would clamp
        // every move straight back to the current position.
        if (rect.width > 64 && rect.height > 64) return rect
      }
      return fallback
    }

    function clamp(value, low, high) {
      return Math.min(Math.max(low, value), high)
    }

    function Pill() {
      const shared = useShared()
      const pillRef = React.useRef(null)
      const dragRef = React.useRef(null)

      React.useEffect(() => {
        if (shared.tabs.length === 0 && shared.loading !== true && shared.error === '') boot(false)
      }, [])

      const down = (event) => {
        if (event.button !== 0 && event.button !== undefined) return
        const element = pillRef.current
        if (!element) return
        const rect = element.getBoundingClientRect()
        const layer = layerRectOf(element, viewportRect())
        dragRef.current = {
          sx: event.clientX,
          sy: event.clientY,
          x: rect.left,
          y: rect.top,
          w: rect.width,
          h: rect.height,
          ox: layer.left,
          oy: layer.top,
          vw: layer.width,
          vh: layer.height,
          moved: false,
        }
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch (error) {}
      }

      const move = (event) => {
        const drag = dragRef.current
        if (!drag) return
        const dx = event.clientX - drag.sx
        const dy = event.clientY - drag.sy
        if (drag.moved !== true) {
          if (Math.abs(dx) + Math.abs(dy) < DRAG_THRESHOLD) return
          drag.moved = true
        }
        shared.pill = {
          x: clamp(drag.x + dx, drag.ox, drag.ox + Math.max(0, drag.vw - drag.w)),
          y: clamp(drag.y + dy, drag.oy, drag.oy + Math.max(0, drag.vh - drag.h)),
        }
        emit()
      }

      const up = (event) => {
        const drag = dragRef.current
        if (!drag) return
        dragRef.current = null
        try { event.currentTarget.releasePointerCapture(event.pointerId) } catch (error) {}
        if (drag.moved === true) saveGeometry()
        else toggleWindow()
      }

      const cancel = (event) => {
        if (!dragRef.current) return
        dragRef.current = null
        saveGeometry()
        try { event.currentTarget.releasePointerCapture(event.pointerId) } catch (error) {}
      }

      if (shared.open === true) return null

      // Default seat: the top-left corner of the frame (title/sidebar header).
      // It stays a compact icon button there so it cannot collide with the app's
      // own brand row; once the user drags it anywhere it becomes the labelled
      // pill and that position is remembered.
      const atCorner = shared.pill === null
      const style = atCorner
        ? { left: '8px', top: '6px', right: 'auto', bottom: 'auto' }
        : { left: `${shared.pill.x}px`, top: `${shared.pill.y}px`, right: 'auto', bottom: 'auto' }

      return h(
        'button',
        {
          ref: pillRef,
          type: 'button',
          className: 'dsc-pill' + (atCorner ? ' compact' : ''),
          style: style,
          title: 'ai对话，可拖动',
          'aria-label': 'AI 对话（可拖动）',
          onPointerDown: down,
          onPointerMove: move,
          onPointerUp: up,
          onPointerCancel: cancel,
        },
        whaleIcon(atCorner ? 16 : 15),
        atCorner ? null : h('span', null, 'DeepSeek'),
      )
    }

    function Window() {
      const shared = useShared()
      const rootRef = React.useRef(null)
      const dragRef = React.useRef(null)
      const menuRef = React.useRef(null)
      const [dragging, setDragging] = React.useState(false)
      const [resizing, setResizing] = React.useState(false)
      const [menu, setMenu] = React.useState(null)

      const begin = (kind) => (event) => {
        if (event.button !== 0 && event.button !== undefined) return
        // Maximized: the rect is the viewport, so moving or resizing it would
        // just destroy the geometry we are about to restore.
        if (shared.maximized === true) return
        const element = rootRef.current
        if (!element) return
        const rect = element.getBoundingClientRect()
        const layer = layerRectOf(element, viewportRect())
        const isResize = kind !== 'move'
        dragRef.current = {
          kind,
          sx: event.clientX,
          sy: event.clientY,
          x: rect.left,
          y: rect.top,
          w: rect.width,
          h: rect.height,
          ox: layer.left,
          oy: layer.top,
          vw: layer.width,
          vh: layer.height,
          // Resizing grabs immediately; moving waits for the drag threshold so a
          // plain click on a tab — which lives inside the drag handle — still
          // switches tabs instead of being swallowed by a window drag.
          started: isResize,
          target: event.currentTarget,
        }
        if (isResize !== true) return
        shared.panel = { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
        setDragging(true)
        setResizing(true)
        emit()
        try { event.currentTarget.setPointerCapture(event.pointerId) } catch (error) {}
      }

      const move = (event) => {
        const drag = dragRef.current
        if (!drag) return
        if (drag.started !== true) {
          const offsetX = event.clientX - drag.sx
          const offsetY = event.clientY - drag.sy
          if (Math.abs(offsetX) + Math.abs(offsetY) < DRAG_THRESHOLD) return
          drag.started = true
          shared.panel = { x: drag.x, y: drag.y, w: drag.w, h: drag.h }
          setDragging(true)
          emit()
          try { drag.target.setPointerCapture(event.pointerId) } catch (error) {}
        }
        const dx = event.clientX - drag.sx
        const dy = event.clientY - drag.sy
        if (drag.kind === 'move') {
          // Sliding range per axis: when the panel fits it stays fully inside the
          // frame; when it is LARGER than the frame (a tall window on a short
          // screen) the range flips into the negative side instead of collapsing
          // to a single pinned position — that collapse is what made the window
          // feel undraggable.
          const spanX = drag.vw - drag.w
          const spanY = drag.vh - drag.h
          shared.panel = {
            x: clamp(drag.x + dx, drag.ox + Math.min(0, spanX), drag.ox + Math.max(0, spanX)),
            y: clamp(drag.y + dy, drag.oy + Math.min(0, spanY), drag.oy + Math.max(0, spanY)),
            w: drag.w,
            h: drag.h,
          }
          emit()
          return
        }

        // Eight-way resize. The edge NOT being dragged stays anchored, so pulling
        // the left/top edges must move the origin as well as the size.
        const edges = drag.kind
        const west = edges.indexOf('w') !== -1
        const east = edges.indexOf('e') !== -1
        const north = edges.indexOf('n') !== -1
        const south = edges.indexOf('s') !== -1
        let x = drag.x
        let y = drag.y
        let w = drag.w
        let h = drag.h
        if (east) w = drag.w + dx
        if (south) h = drag.h + dy
        if (west) { w = drag.w - dx; x = drag.x + dx }
        if (north) { h = drag.h - dy; y = drag.y + dy }

        // Minimum size: clamp the dragged edge and keep the opposite edge fixed.
        if (w < MIN_PANEL.w) {
          if (west) x = drag.x + (drag.w - MIN_PANEL.w)
          w = MIN_PANEL.w
        }
        if (h < MIN_PANEL.h) {
          if (north) y = drag.y + (drag.h - MIN_PANEL.h)
          h = MIN_PANEL.h
        }

        // Never grow past the frame, and never push the origin outside it.
        const maxRight = drag.ox + drag.vw
        const maxBottom = drag.oy + drag.vh
        if (x < drag.ox) { w -= drag.ox - x; x = drag.ox }
        if (y < drag.oy) { h -= drag.oy - y; y = drag.oy }
        w = Math.min(w, maxRight - x)
        h = Math.min(h, maxBottom - y)

        shared.panel = {
          x,
          y,
          w: Math.max(MIN_PANEL.w, w),
          h: Math.max(MIN_PANEL.h, h),
        }
        emit()
      }

      const end = (event) => {
        const drag = dragRef.current
        if (!drag) return
        dragRef.current = null
        try { drag.target.releasePointerCapture(event.pointerId) } catch (error) {}
        if (drag.started !== true) return
        setDragging(false)
        setResizing(false)
        saveGeometry()
      }

      const stopDrag = (event) => {
        try { event.stopPropagation() } catch (error) {}
      }

      /**
       * Open a tab's official site in the user's default browser.
       *
       * The desktop shell denies `window.open` and `target=_blank` (both are
       * swallowed silently — no window appears), so the host half launches the
       * OS opener instead. The two browser-side paths stay as a fallback for a
       * GUI running in an ordinary browser tab.
       */
      const openInBrowser = async (url) => {
        if (typeof url !== 'string' || url === '') return
        try {
          const response = await fetch(ROUTE + '/open', {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ url }),
          })
          const info = await response.json().catch(() => null)
          if (response.ok && info !== null && info.ok === true) return
        } catch (error) {}
        try {
          // No `noopener` in the feature string: it makes open() return null even
          // when the tab DID open, which then also ran the anchor fallback.
          const opened = window.open(url, '_blank')
          if (opened !== null && opened !== undefined) {
            try { opened.opener = null } catch (error) {}
            return
          }
        } catch (error) {}
        try {
          const anchor = document.createElement('a')
          anchor.href = url
          anchor.target = '_blank'
          anchor.rel = 'noreferrer noopener'
          document.body.appendChild(anchor)
          anchor.click()
          anchor.remove()
        } catch (error) {}
      }

      const openTabMenu = (tab, event) => {
        if (tab === null || tab === undefined) return
        try { event.preventDefault() } catch (error) {}
        try { event.stopPropagation() } catch (error) {}
        setMenu({
          x: event.clientX,
          y: event.clientY,
          key: tab.key,
          label: tab.label,
          site: typeof tab.site === 'string' ? tab.site : '',
        })
      }

      React.useEffect(() => {
        if (menu === null) return undefined
        const close = (event) => {
          const element = menuRef.current
          if (element && event && event.target instanceof Node && element.contains(event.target)) return
          setMenu(null)
        }
        const onKey = (event) => {
          if (event.key === 'Escape') setMenu(null)
        }
        const onBlur = () => setMenu(null)
        document.addEventListener('pointerdown', close, true)
        document.addEventListener('keydown', onKey, true)
        window.addEventListener('blur', onBlur)
        return () => {
          document.removeEventListener('pointerdown', close, true)
          document.removeEventListener('keydown', onKey, true)
          window.removeEventListener('blur', onBlur)
        }
      }, [menu])

      const carriesFiles = (event) => {
        const transfer = event.dataTransfer
        if (!transfer) return false
        const types = transfer.types ? Array.from(transfer.types) : []
        return types.indexOf('Files') !== -1
      }

      const onPanelDragOver = (event) => {
        if (!carriesFiles(event)) return
        event.preventDefault()
        try { event.dataTransfer.dropEffect = 'copy' } catch (error) {}
      }

      const onPanelDrop = (event) => {
        if (!carriesFiles(event)) return
        event.preventDefault()
        // Keep the shell's document-level drop handler from also consuming it
        // (that one adds the image to the agent composer).
        try { event.stopPropagation() } catch (error) {}
        const names = event.dataTransfer && event.dataTransfer.files
          ? Array.from(event.dataTransfer.files).map((file) => file.name).filter(Boolean)
          : []
        showHint(
          `已拦截拖放${names.length > 0 ? `（${names.slice(0, 3).join('、')}${names.length > 3 ? ' 等' : ''}）` : ''}：`
          + '请把文件拖到页面内容区（输入框附近），那部分由网站自己处理上传',
        )
      }

      const saved = shared.panel
      const maximized = shared.maximized === true
      const viewportW = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280
      const viewportH = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 800
      // A fresh window keeps real drag room on both axes: a panel sized to nearly
      // the whole frame has nowhere to go, which reads as "cannot be dragged".
      const preferredW = saved && saved.w ? saved.w : Math.min(DEFAULT_PANEL.w, viewportW - 90)
      const preferredH = saved && saved.h ? saved.h : Math.min(DEFAULT_PANEL.h, viewportH - 150)
      const width = Math.max(MIN_PANEL.w, Math.min(preferredW, viewportW - 24))
      const height = Math.max(MIN_PANEL.h, Math.min(preferredH, viewportH - 24))

      const style = {
        width: maximized ? '100vw' : `${width}px`,
        height: maximized ? '100vh' : `${height}px`,
        display: shared.open === true ? 'flex' : 'none',
      }
      if (maximized) {
        style.left = '0px'
        style.top = '0px'
        style.right = 'auto'
        style.bottom = 'auto'
      } else if (saved === null || typeof saved.x !== 'number' || typeof saved.y !== 'number') {
        style.left = 'auto'
        style.top = 'auto'
        style.right = '26px'
        style.bottom = '26px'
      } else {
        const spanX = viewportW - width
        const spanY = viewportH - height
        style.left = `${clamp(saved.x, Math.min(0, spanX), Math.max(0, spanX))}px`
        style.top = `${clamp(saved.y, Math.min(0, spanY), Math.max(0, spanY))}px`
        style.right = 'auto'
        style.bottom = 'auto'
      }

      const active = currentTab()
      // Everything below compares against the RESOLVED tab, so a stale
      // `state.active` can never leave every pane hidden.
      const activeKey = active === null ? '' : active.key
      const busy = shared.tabs.length === 0 || shared.loading === true

      React.useEffect(() => {
        if (shared.open !== true || active === null) return
        if (shared.mounted[active.key] === true) return
        shared.mounted[active.key] = true
        emit()
      })

      const head = h(
        'div',
        {
          className: 'dsc-head',
          onPointerDown: begin('move'),
          onPointerMove: move,
          onPointerUp: end,
          onPointerCancel: end,
          // Right-clicking the header background targets the ACTIVE tab.
          onContextMenu: (event) => {
            if (active === null) return
            openTabMenu(active, event)
          },
        },
        h('span', { className: 'dsc-dot' + (hasUsableTab() && shared.error === '' ? '' : ' off') }),
        shared.tabs.length > 1
          ? h(
            'div',
            { className: 'dsc-tabs' },
            shared.tabs.map((tab) =>
              h(
                'button',
                {
                  key: `tab-${tab.key}`,
                  type: 'button',
                  className: 'dsc-tab' + (tab.key === activeKey ? ' on' : '') + (tab.ok === true ? '' : ' dead'),
                  title: tab.ok === true ? `${tab.label}（按住可拖动窗口，右键更多）` : `${tab.label}（本地代理未就绪）`,
                  onClick: () => selectTab(tab.key),
                  onContextMenu: (event) => openTabMenu(tab, event),
                },
                tab.label,
              ),
            ),
          )
          : h('span', { className: 'dsc-title' }, active === null ? '对话' : active.label),
        h(
          'button',
          {
            className: 'dsc-hbtn' + (maximized ? ' on' : ''),
            type: 'button',
            title: maximized ? '还原窗口大小' : '最大化（铺满整个界面）',
            'aria-label': maximized ? '还原窗口大小' : '最大化',
            onPointerDown: stopDrag,
            onClick: toggleMaximize,
          },
          maximized ? '⤡' : '⛶',
        ),
        h('button', { className: 'dsc-hbtn', type: 'button', title: '刷新当前页', onPointerDown: stopDrag, onClick: reloadFrame }, '⟳'),
        h('button', { className: 'dsc-hbtn', type: 'button', title: '收起为胶囊', onPointerDown: stopDrag, onClick: closeWindow }, '–'),
      )

      const panes = shared.tabs.map((tab) => {
        const isActive = tab.key === activeKey
        const mounted = shared.mounted[tab.key] === true
        const reload = shared.reloads[tab.key] || 0
        const paneError = tab.ok === true ? '' : (shared.error !== '' ? shared.error : '本地代理未就绪')
        return h(
          'div',
          { key: `pane-${tab.key}`, className: 'dsc-pane' + (isActive ? '' : ' off') },
          mounted && tab.url !== ''
            ? h('iframe', {
              key: `frame-${tab.key}-${reload}`,
              className: 'dsc-frame',
              src: tab.url,
              title: tab.label,
              allow: 'clipboard-read; clipboard-write; microphone; fullscreen',
              referrerPolicy: 'no-referrer',
              style: dragging === true ? { pointerEvents: 'none' } : null,
            })
            : null,
          isActive && busy
            ? h(
              'div',
              { className: 'dsc-boot' },
              h('div', { className: 'dsc-spin' }),
              h('div', null, shared.loading === true ? '正在启动本地代理…' : '正在准备…'),
            )
            : null,
          isActive && paneError !== ''
            ? h(
              'div',
              { className: 'dsc-boot' },
              h('div', { className: 'dsc-err' }, paneError),
              h('button', { className: 'dsc-primary', type: 'button', onClick: () => boot(true) }, '重试'),
              tab.site !== ''
                ? h('a', { className: 'dsc-link', href: tab.site, target: '_blank', rel: 'noreferrer noopener' }, '改为在官网打开')
                : null,
            )
            : null,
        )
      })

      const body = h(
        'div',
        { className: 'dsc-body' },
        panes,
        shared.tabs.length === 0
          ? h(
            'div',
            { className: 'dsc-boot' },
            shared.loading === true ? h('div', { className: 'dsc-spin' }) : null,
            h(
              'div',
              { className: shared.error !== '' ? 'dsc-err' : null },
              shared.error !== '' ? shared.error : (shared.loading === true ? '正在启动本地代理…' : '正在准备…'),
            ),
            shared.error !== ''
              ? h('button', { className: 'dsc-primary', type: 'button', onClick: () => boot(true) }, '重试')
              : null,
          )
          : null,
        shared.hint !== '' ? h('div', { className: 'dsc-hint' }, shared.hint) : null,
      )

      // Resize affordances live on the PANEL, not inside `.dsc-body`: the body is
      // its own positioned box starting below the title bar, so absolute strips
      // placed there would sit one header-height too low.
      const resizeAffordances = maximized
        ? null
        : [
          ['n', 's', 'e', 'w', 'nw', 'ne', 'sw', 'se'].map((edge) =>
            h('div', {
              key: 'rz-' + edge,
              className: 'dsc-rz ' + edge,
              onPointerDown: begin(edge),
              onPointerMove: move,
              onPointerUp: end,
              onPointerCancel: end,
            }),
          ),
          h('div', { key: 'rz-grip', className: 'dsc-grip' }),
          resizing === true
            ? h(
              'div',
              { key: 'rz-size', className: 'dsc-size' },
              `${Math.round(width)} × ${Math.round(height)}`,
            )
            : null,
        ]

      // Tab context menu: kept at viewport coordinates so the panel's own
      // overflow clipping cannot cut it off.
      const tabMenu = menu === null
        ? null
        : (() => {
          const menuWidth = 232
          const menuHeight = 78
          const vw = typeof window !== 'undefined' && window.innerWidth ? window.innerWidth : 1280
          const vh = typeof window !== 'undefined' && window.innerHeight ? window.innerHeight : 800
          return h(
            'div',
            {
              ref: menuRef,
              className: 'dsc-menu',
              style: {
                left: `${Math.min(Math.max(8, menu.x), Math.max(8, vw - menuWidth - 8))}px`,
                top: `${Math.min(Math.max(8, menu.y), Math.max(8, vh - menuHeight - 8))}px`,
              },
              onContextMenu: (event) => event.preventDefault(),
            },
            h(
              'button',
              {
                type: 'button',
                className: 'dsc-menu-item',
                onClick: () => {
                  const url = menu.site
                  setMenu(null)
                  openInBrowser(url)
                },
              },
              h('span', { className: 'dsc-menu-title' }, '转至浏览器'),
              h('span', { className: 'dsc-menu-sub' }, menu.site !== '' ? menu.site : '（该标签没有官网地址）'),
            ),
          )
        })()

      return h(
        'div',
        {
          ref: rootRef,
          className: 'dsc-panel' + (maximized ? ' max' : ''),
          style: style,
          // A file dropped on OUR chrome (title bar, grip, boot mask) has two bad
          // defaults: Chrome navigates the frame to file://, and the shell's own
          // document drop handler adds the image to the agent composer. Swallow it
          // here and point at the page content, which the vendor handles itself.
          onDragOver: onPanelDragOver,
          onDrop: onPanelDrop,
        },
        head,
        body,
        resizeAffordances,
        tabMenu,
      )
    }

    function Root() {
      return h(React.Fragment, null, h(Pill, null), h(Window, null))
    }

    const inject = ['slots']

    function apply(ctx) {
      insertStyles()
      ctx.effect(() => () => removeStyles())

      boot(false)

      ctx.effect(() =>
        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register({ name: 'shell.overlay', id: 'dsh-aichat', order: 51 }, () => h(Root, null)),
        ),
      )
    }

    exports.apply = apply
    exports.inject = inject
    return module.exports
  },
})
