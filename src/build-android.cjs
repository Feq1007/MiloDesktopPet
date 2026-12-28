// Build the Android WebView version of the pet page.
// Reuses src/pet.js / src/pet.html unchanged and injects a mobile bridge that
// replaces the Electron preload API with local asset fetches + native bindings.
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const deps = [
  path.join(__dirname, 'node_modules'),
  path.join(root, 'node_modules'),
  path.join(root, '..', 'Tests', 'build', 'node_modules'),
  path.join(process.env.APPDATA || '', 'npm', 'node_modules')
].filter(Boolean)
function pkg(name) {
  const dir = deps.map(d => path.join(d, name)).find(p => fs.existsSync(path.join(p, 'package.json')))
  if (!dir) throw new Error('Missing package: ' + name)
  return dir
}
const esbuild = require(pkg('esbuild'))
const result = esbuild.buildSync({
  entryPoints: [path.join(__dirname, 'pet.js')],
  bundle: true,
  minify: true,
  legalComments: 'inline',
  platform: 'browser',
  format: 'iife',
  nodePaths: deps,
  write: false,
  target: 'es2020'
})
const js = result.outputFiles[0].text.replace(/<\/script/gi, '<\\/script')

const shim = `
<script>
(function () {
  var BASE = 'https://appassets.androidplatform.net/assets/'
  var bridge = window.AndroidPet || {}
  var listeners = {}
  window.__miloDispatch = function (channel, arg) {
    var list = listeners[channel] || []
    for (var i = 0; i < list.length; i++) list[i](arg)
  }
  window.miloAPI = {
    getGlb: function () {
      return fetch(BASE + 'Milo_Moves_Lite.glb').then(function (r) {
        if (!r.ok) throw new Error('GLB load failed: ' + r.status)
        return r.arrayBuffer()
      })
    },
    getActions: function () {
      return fetch(BASE + 'actions.json').then(function (r) { return r.json() })
    },
    getSettings: function () {
      return Promise.resolve(JSON.parse(bridge.getSettings() || '{}'))
    },
    setIgnoreMouse: function () {},
    setWalking: function (v) { bridge.setWalking && bridge.setWalking(!!v) },
    dragStart: function () { bridge.dragStart && bridge.dragStart() },
    dragEnd: function () { bridge.dragEnd && bridge.dragEnd() },
    ready: function () { bridge.ready && bridge.ready() },
    on: function (channel, fn) {
      ;(listeners[channel] || (listeners[channel] = [])).push(fn)
      return function () {
        listeners[channel] = (listeners[channel] || []).filter(function (f) { return f !== fn })
      }
    }
  }
  window.__miloDispatch('set-bubbles', JSON.parse(bridge.getSettings() || '{}').bubbles !== false)
  window.miloAPI.on('set-bubbles', function (on) {
    bridge.setBubbles && bridge.setBubbles(!!on)
  })

  // Forward the in-page bubble to a separate native overlay placed to the
  // right of the cat, so the text never covers the cat itself.
  var bubbleEl = document.getElementById('bubble')
  if (bubbleEl) {
    var lastText = '', lastShown = false
    bubbleEl.style.display = 'none'
    new MutationObserver(function () {
      var shown = bubbleEl.classList.contains('show')
      var text = bubbleEl.textContent || ''
      if (shown && (text !== lastText || !lastShown)) {
        bridge.showBubble && bridge.showBubble(text)
      } else if (!shown && lastShown) {
        bridge.hideBubble && bridge.hideBubble()
      }
      lastText = text
      lastShown = shown
    }).observe(bubbleEl, { attributes: true, childList: true, characterData: true, subtree: true })
  }

  // Translate touch gestures into the mouse events expected by pet.js, and
  // forward drag deltas to the native overlay window.
  function evt(type, x, y) {
    return new MouseEvent(type, {
      bubbles: true, cancelable: true, view: window, button: 0, buttons: type === 'mouseup' ? 0 : 1,
      clientX: x, clientY: y, screenX: x, screenY: y
    })
  }
  var lastX = 0, lastY = 0, lastTap = 0, moved = false
  document.addEventListener('touchstart', function (e) {
    if (!e.touches.length) return
    e.preventDefault()
    var t = e.touches[0]
    lastX = t.clientX; lastY = t.clientY; moved = false
    window.dispatchEvent(evt('mousedown', t.clientX, t.clientY))
  }, { passive: false })
  document.addEventListener('touchmove', function (e) {
    if (!e.touches.length) return
    e.preventDefault()
    var t = e.touches[0]
    var dx = t.clientX - lastX, dy = t.clientY - lastY
    lastX = t.clientX; lastY = t.clientY
    if (Math.hypot(dx, dy) > 0.5) moved = true
    window.dispatchEvent(evt('mousemove', t.clientX, t.clientY))
    bridge.moveBy && bridge.moveBy(dx, dy)
  }, { passive: false })
  document.addEventListener('touchend', function (e) {
    e.preventDefault()
    var t = e.changedTouches[0]
    if (!t) return
    window.dispatchEvent(evt('mouseup', t.clientX, t.clientY))
    if (!moved) {
      var now = Date.now()
      if (now - lastTap < 320) {
        window.dispatchEvent(evt('dblclick', t.clientX, t.clientY))
        lastTap = 0
      } else {
        lastTap = now
      }
    }
  }, { passive: false })
})()
</script>
`

const html = fs.readFileSync(path.join(__dirname, 'pet.html'), 'utf8')
  .replace('__SCRIPT__', () => shim + '<script>' + js + '</script>')
const out = path.join(root, 'android', 'app', 'src', 'main', 'assets', 'pet-mobile.html')
fs.writeFileSync(out, html, 'utf8')
console.log('Built', out, Buffer.byteLength(html), 'bytes')
