const { app, BrowserWindow, Menu, Tray, ipcMain, screen, nativeImage, dialog } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = __dirname
const ASSETS = path.join(ROOT, 'assets')
const CONFIG_DIR = path.join(app.getPath('appData'), 'MiloDesktopPet')
const SETTINGS_FILE = path.join(CONFIG_DIR, 'settings.json')
const BASE_W = 640, BASE_H = 380
const SCALES = [
  { label: '迷你 (40%)', value: .4 },
  { label: '小 (80%)', value: .8 },
  { label: '标准 (100%)', value: 1 },
  { label: '大 (125%)', value: 1.25 }
]

const DEFAULTS = {
  bounds: null,
  scale: 1,
  alwaysOnTop: true,
  walking: false,
  bubbles: true,
  autoStart: false
}

let settings = { ...DEFAULTS }
let win = null, tray = null, ready = false
let ignoreMouse = true, cursorBusy = false, cursorTimer = null
let dragging = false, dragTimer = null, dragOrigin = null

function loadSettings() {
  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      settings = { ...DEFAULTS, ...JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) }
    }
  } catch (e) { console.warn('settings load failed', e) }
}
function saveSettings() {
  try {
    fs.mkdirSync(CONFIG_DIR, { recursive: true })
    fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf8')
  } catch (e) { console.warn('settings save failed', e) }
}
function windowSize() {
  return { width: Math.round(BASE_W * settings.scale), height: Math.round(BASE_H * settings.scale) }
}
function defaultBounds() {
  const { width, height } = windowSize()
  const area = screen.getPrimaryDisplay().workArea
  // Keep the cat's default resting spot near the bottom-right as before.
  const catCenterFromRight = 198
  return {
    x: area.x + area.width - catCenterFromRight - width / 2,
    y: area.y + area.height - height + 18,
    width, height
  }
}
function clampBounds(b) {
  const size = windowSize()
  const displays = screen.getAllDisplays()
  const minX = Math.min(...displays.map(d => d.bounds.x))
  const maxX = Math.max(...displays.map(d => d.bounds.x + d.bounds.width))
  const minY = Math.min(...displays.map(d => d.bounds.y))
  const maxY = Math.max(...displays.map(d => d.bounds.y + d.bounds.height))
  return {
    x: Math.max(minX, Math.min(maxX - size.width, Math.round(b.x))),
    y: Math.max(minY, Math.min(maxY - size.height, Math.round(b.y))),
    width: size.width, height: size.height
  }
}
function send(channel, ...args) {
  if (win && !win.isDestroyed()) win.webContents.send(channel, ...args)
}
function setIgnoreMouse(value) {
  if (value === ignoreMouse) return
  ignoreMouse = value
  if (win && !win.isDestroyed()) win.setIgnoreMouseEvents(ignoreMouse, { forward: true })
}

// Windows transparent windows do not reliably forward mouse events when ignored.
// Poll the cursor in the main process and ask the renderer for an exact raycast hit.
function startCursorWatch() {
  clearInterval(cursorTimer)
  cursorTimer = setInterval(async () => {
    if (!win || win.isDestroyed() || !win.isVisible() || !ready || dragging) return
    const p = screen.getCursorScreenPoint()
    const b = win.getBounds()
    const lx = p.x - b.x, ly = p.y - b.y
    const inside = lx >= 0 && ly >= 0 && lx <= b.width && ly <= b.height
    if (!inside || lx < 16 || lx > b.width - 16 || ly < b.height * .05 || ly > b.height * .96) {
      setIgnoreMouse(true)
      return
    }
    if (cursorBusy) return
    cursorBusy = true
    try {
      const hit = await win.webContents.executeJavaScript(`window.__miloHit ? window.__miloHit(${lx},${ly}) : false`)
      setIgnoreMouse(!Boolean(hit))
      if (hit) send('cat-hover')
    } catch (_) {}
    finally { cursorBusy = false }
  }, 40)
}

function applySize() {
  if (!win || win.isDestroyed()) return
  const size = windowSize()
  const b = win.getBounds()
  // Keep the cat's on-screen center fixed while changing its size.
  win.setBounds(clampBounds({
    x: b.x + (b.width - size.width) / 2,
    y: b.y + (b.height - size.height),
    ...size
  }))
}
function setTopmost(value) {
  settings.alwaysOnTop = Boolean(value)
  if (win && !win.isDestroyed()) win.setAlwaysOnTop(settings.alwaysOnTop, 'screen-saver')
  saveSettings(); refreshMenu()
}
function setWalking(value) {
  settings.walking = Boolean(value)
  saveSettings(); send('set-walk', settings.walking); refreshMenu()
}
function setBubbles(value) {
  settings.bubbles = Boolean(value)
  saveSettings(); send('set-bubbles', settings.bubbles); refreshMenu()
}
function setScale(value) {
  settings.scale = value
  settings.bounds = null
  saveSettings(); applySize(); refreshMenu()
}
function setAutoStart(value) {
  settings.autoStart = Boolean(value)
  app.setLoginItemSettings({ openAtLogin: settings.autoStart, args: [ROOT] })
  saveSettings(); refreshMenu()
}
function resetPosition() {
  if (!win || win.isDestroyed()) return
  settings.bounds = null
  saveSettings()
  win.setBounds(clampBounds(defaultBounds()))
}

function menuTemplate() {
  const clips = JSON.parse(fs.readFileSync(path.join(ASSETS, 'actions.json'), 'utf8')).clips
  return [
    { label: '显示 / 隐藏 Milo', click: () => win && (win.isVisible() ? win.hide() : win.show()) },
    { type: 'separator' },
    { label: '做个动作', submenu: clips.map(c => ({ label: `${c.label}  (${c.id})`, click: () => send('play-action', c.id) })) },
    { label: '桌面散步', type: 'checkbox', checked: settings.walking, click: () => setWalking(!settings.walking) },
    { label: '显示气泡台词', type: 'checkbox', checked: settings.bubbles, click: () => setBubbles(!settings.bubbles) },
    { label: '始终置顶', type: 'checkbox', checked: settings.alwaysOnTop, click: () => setTopmost(!settings.alwaysOnTop) },
    { label: '体型', submenu: SCALES.map(s => ({ label: s.label, type: 'radio', checked: settings.scale === s.value, click: () => setScale(s.value) })) },
    { label: '开机自动运行', type: 'checkbox', checked: settings.autoStart, click: () => setAutoStart(!settings.autoStart) },
    { type: 'separator' },
    { label: '回到默认位置', click: resetPosition },
    { label: '关于 Milo', click: () => dialog.showMessageBox({
      title: 'Milo 桌面宠物',
      message: 'Milo · 银虎斑礼服猫',
      detail: '基于 Milo_Tabby 素材包制作，3D 模型与 20 条动作均来自本地资源，无需联网。\n左键点击部位互动 · 拖动抱起 · 双击欢呼 · 右键菜单 · 托盘控制',
      icon: path.join(ASSETS, 'milo-icon.png')
    }) },
    { type: 'separator' },
    { label: '退出', click: () => app.quit() }
  ]
}
function refreshMenu() {
  if (tray) tray.setContextMenu(Menu.buildFromTemplate(menuTemplate()))
}

function createWindow() {
  const size = windowSize()
  // Preserve the cat's on-screen center even when the canvas width changes.
  const saved = settings.bounds
  const anchor = saved
    ? { x: saved.x + (saved.width - size.width) / 2, y: saved.y + (saved.height - size.height) }
    : defaultBounds()
  const b = clampBounds(anchor)
  win = new BrowserWindow({
    x: b.x, y: b.y, width: size.width, height: size.height,
    frame: false, transparent: true, resizable: false, movable: false,
    alwaysOnTop: settings.alwaysOnTop, skipTaskbar: true, hasShadow: false,
    backgroundColor: '#00000000',
    title: 'Milo 桌面宠物',
    webPreferences: {
      preload: path.join(ROOT, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })
  win.setIgnoreMouseEvents(true, { forward: true })
  win.setAlwaysOnTop(settings.alwaysOnTop, 'screen-saver')
  win.webContents.on('console-message', e => console.log('[pet]', e.message))
  win.webContents.on('context-menu', () => Menu.buildFromTemplate(menuTemplate()).popup({ window: win }))
  ready = false
  win.loadFile(path.join(ROOT, 'pet.html'))
  startCursorWatch()
  win.webContents.on('render-process-gone', () => {
    console.warn('Milo renderer gone, reloading')
    if (!win.isDestroyed()) win.reload()
  })
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(ASSETS, 'milo-icon.png'))
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon.resize({ width: 32, height: 32 }))
  tray.setToolTip('Milo 桌面宠物')
  tray.on('click', () => { if (win) win.isVisible() ? win.hide() : win.show() })
  refreshMenu()
}

ipcMain.handle('get-glb', () => fs.readFileSync(path.join(ASSETS, 'Milo_Moves_Lite.glb')))
ipcMain.handle('get-actions', () => JSON.parse(fs.readFileSync(path.join(ASSETS, 'actions.json'), 'utf8')))
ipcMain.handle('get-settings', () => settings)
ipcMain.on('pet-ready', () => {
  ready = true
  send('set-walk', settings.walking)
  send('set-bubbles', settings.bubbles)
})
ipcMain.on('set-ignore-mouse', (_, ignore) => setIgnoreMouse(Boolean(ignore)))
ipcMain.on('set-walking', (_, value) => setWalking(value))

ipcMain.on('pet-drag-start', () => {
  dragging = true
  setIgnoreMouse(false)
  if (!win || win.isDestroyed()) return
  clearInterval(dragTimer)
  dragOrigin = { cursor: screen.getCursorScreenPoint(), bounds: win.getBounds() }
  dragTimer = setInterval(() => {
    if (!win || win.isDestroyed()) { clearInterval(dragTimer); dragTimer = null; return }
    const cur = screen.getCursorScreenPoint()
    win.setBounds(clampBounds({
      x: dragOrigin.bounds.x + cur.x - dragOrigin.cursor.x,
      y: dragOrigin.bounds.y + cur.y - dragOrigin.cursor.y,
      width: dragOrigin.bounds.width, height: dragOrigin.bounds.height
    }))
  }, 16)
})
ipcMain.on('pet-drag-end', () => {
  clearInterval(dragTimer)
  dragTimer = null
  dragging = false
  if (win && !win.isDestroyed()) {
    settings.bounds = win.getBounds()
    saveSettings()
  }
})

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => { if (win) { if (!win.isVisible()) win.show(); win.focus() } })
  app.whenReady().then(() => {
    loadSettings()
    app.setAppUserModelId('com.milo.desktoppet')
    createWindow()
    createTray()
  })
  app.on('window-all-closed', () => { /* tray keeps the pet alive */ })
  app.on('before-quit', () => {
    app.isQuitting = true
    clearInterval(cursorTimer)
    clearInterval(dragTimer)
    if (win && !win.isDestroyed()) settings.bounds = win.getBounds()
    saveSettings()
  })
}
