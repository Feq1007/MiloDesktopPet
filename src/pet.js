import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { MotionController } from './motion_controller.js'

const api = window.miloAPI
const $ = id => document.getElementById(id)
const canvas = $('scene')
const bubbleEl = $('bubble')
const loadingEl = $('loading')

const LINES = {
  Adjust: ['扶稳眼镜，优雅不能乱～', '镜片又往下滑了'],
  HighFive: ['击掌！啪～', '配合得不错嘛'],
  Curious: ['嗯？你在看我吗？', '喵？'],
  Nod: ['喵～', '收到！'],
  Cheer: ['太棒啦！', '为你欢呼～'],
  Twirl: ['看我转个圈～', '转呀转～'],
  Jump: ['蹦一下！', '嘿咻～'],
  Bow: ['请多指教～', '礼数不能少'],
  Drowse: ['…呼噜呼噜', '打个盹儿…'],
  Stretch: ['伸个懒腰～', '舒展一下'],
  Dance: ['来段摇摆舞！', '节拍对上了～'],
  Wave: ['嗨，你好呀！', '挥挥爪～'],
  ShakeHead: ['才没有呢！', '不行不行～'],
  Point: ['这边这边～', '往这边看！'],
  Showcase: ['你好，我是 Milo～', '初次见面，请多关照'],
  Walk: ['出去溜达溜达～', '散步时间到'],
  Sneak: ['悄悄靠近…', '嘘——'],
  Run: ['快跑快跑！', '冲呀～']
}
const AUTO_POOL = ['Curious', 'Drowse', 'Stretch', 'Dance', 'Wave', 'Adjust', 'Bow', 'ShakeHead', 'Point', 'Nod', 'Twirl', 'Cheer']
const WALK_AUTO_POOL = ['Curious', 'Drowse', 'Stretch', 'Wave', 'Adjust', 'Bow', 'Point', 'Nod']
// Leave generous margin at both window edges so raised paws / ears are never clipped.
const walkSpan = () => canvas.clientWidth * .20
const walkSpeed = () => canvas.clientWidth * 28 / 640

function responseForMesh(name) {
  const tag = String(name || '').toLowerCase().replace(/[^a-z]/g, '')
  if (/arlens|inkframes|inkhinge|iris|lash|lidtop|lidbottom|obsidian|sclera|catchlight/.test(tag)) return 'Adjust'
  if (/buttonnose|tongue|smile|roseshadow/.test(tag)) return 'Nod'
  if (/head|ear/.test(tag)) return 'Curious'
  if (/mitten|cuff|sleeve|oxfordwhite/.test(tag)) return 'HighFive'
  if (/bowknot|azure|royalblue|cobalt/.test(tag)) return 'Cheer'
  if (/tailringed/.test(tag)) return 'Twirl'
  if (/body|pad|blushsuede/.test(tag)) return 'Jump'
  return 'Bow'
}

let settings = { bubbles: true, walking: false }
let actions = { clips: [] }
let byId = new Map()
let renderer, scene, camera, actor, motion, ground, shadow, feet = [], meshes = []
let raycaster = new T.Raycaster(), ndc = new T.Vector2(), anchor = new T.Vector3()
let glReady = false
let dragging = false, dragMoved = false, dragStart = null
let walkDir = 1, walking = false, reacting = false, bubbleTimer = 0, catOffsetX = 0
let nextIdleAt = 8, nextWalkPauseAt = 7, pauseWalkUntil = 0, lastFrame = 0, lastCanvasW = 0

function toArrayBuffer(data) {
  if (data instanceof ArrayBuffer) return data
  if (ArrayBuffer.isView(data)) return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength)
  return new Uint8Array(data).buffer
}

function say(text, ms = 2100) {
  if (!settings.bubbles || !text) return
  bubbleEl.textContent = text
  bubbleEl.classList.add('show')
  clearTimeout(bubbleTimer)
  bubbleTimer = setTimeout(() => bubbleEl.classList.remove('show'), ms)
}
function hideBubble() {
  clearTimeout(bubbleTimer)
  bubbleEl.classList.remove('show')
}
function lineFor(id) {
  const list = LINES[id]
  return list ? list[Math.floor(Math.random() * list.length)] : null
}

function hitMesh(clientX, clientY) {
  if (!glReady || !actor) return null
  const r = canvas.getBoundingClientRect()
  if (clientX < r.left || clientX > r.right || clientY < r.top || clientY > r.bottom) return null
  ndc.set(2 * (clientX - r.left) / r.width - 1, 1 - 2 * (clientY - r.top) / r.height)
  actor.updateMatrixWorld(true)
  camera.updateMatrixWorld(true)
  for (const m of meshes) if (m.isSkinnedMesh) m.boundingSphere = null
  raycaster.setFromCamera(ndc, camera)
  const hit = raycaster.intersectObjects(meshes, false)[0]
  return hit ? hit.object : null
}
function hitTest(clientX, clientY) { return Boolean(hitMesh(clientX, clientY)) }

function cue(id, { loop, bubble = true, react = false } = {}) {
  if (!motion || !motion.actions.has(id)) return
  const meta = byId.get(id)
  const isLoop = loop === undefined ? Boolean(meta && meta.loop) : loop
  motion.loop = isLoop
  motion.cue(id, .16)
  reacting = react || !isLoop
  if (bubble) say(lineFor(id))
}

function updateCamera() {
  if (!glReady) return
  const w = canvas.clientWidth, h = canvas.clientHeight
  if (w < 2 || h < 2) return
  const ratio = w / h
  const lift = motion.name === 'Jump' || motion.name === 'Encore'
  const width = motion.name === 'Twirl' || motion.name === 'Encore' ? .59 : .47
  const size = Math.max(lift ? .65 : .575, width / ratio)
  const up = lift ? .029 : 0
  const shift = -catOffsetX / w * (size * ratio)
  camera.left = -size * ratio / 2 + shift
  camera.right = size * ratio / 2 + shift
  camera.bottom = -size / 2 + up
  camera.top = size / 2 + up
  camera.updateProjectionMatrix()
  bubbleEl.style.left = (50 + catOffsetX / w * 100) + '%'
}

function resize() {
  if (!glReady) return
  const w = canvas.clientWidth
  if (lastCanvasW && w && lastCanvasW !== w) catOffsetX *= w / lastCanvasW
  lastCanvasW = w
  updateCamera()
  renderer.setPixelRatio(1)
  renderer.setSize(w, canvas.clientHeight, false)
}

function makeShadows() {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 256
  const ctx = cv.getContext('2d')
  const fill = ctx.createRadialGradient(128, 128, 0, 128, 128, 128)
  fill.addColorStop(0, 'rgba(52,39,31,.29)')
  fill.addColorStop(.45, 'rgba(65,55,49,.13)')
  fill.addColorStop(.76, 'rgba(62,52,43,.032)')
  fill.addColorStop(1, 'rgba(60,47,36,0)')
  ctx.fillStyle = fill
  ctx.fillRect(0, 0, 256, 256)
  const map = new T.CanvasTexture(cv)
  map.colorSpace = T.SRGBColorSpace
  ground = new T.Group()
  for (const [x, z, w, h] of [[0, 0, .356, .228], [-.043, .015, .122, .147], [.043, .015, .122, .147]]) {
    const p = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }))
    p.rotation.x = -Math.PI / 2
    p.position.set(x, -.0002, z)
    ground.add(p)
  }
  shadow = new T.Sprite(new T.SpriteMaterial({ map, depthWrite: false, transparent: true }))
  shadow.position.set(0, -.001, 0)
  shadow.scale.set(.32, .024, 1)
  scene.add(ground, shadow)
}

function shade() {
  const elevation = (camera.position.y - .257) / camera.position.distanceTo(new T.Vector3(0, .257, 0))
  const smooth = T.MathUtils.smoothstep
  let air = 0
  if (feet.length === 2) {
    air = 1
    for (let i = 0; i < 2; i++) {
      feet[i].getWorldPosition(anchor)
      const d = ground.children[i + 1], h = smooth(anchor.y, .039, .097)
      d.position.set(anchor.x, -.00033, anchor.z + .011)
      d.material.opacity = (1 - h) * .96
      air = Math.min(air, h)
    }
    const a = ground.children[1].position, b = ground.children[2].position
    ground.children[0].position.lerpVectors(a, b, .5)
    shadow.position.copy(ground.children[0].position)
  }
  ground.visible = elevation > .006
  ground.children[0].material.opacity = .73 - .39 * air
  shadow.material.opacity = (.86 - .58 * air) * (1 - smooth(elevation, .03, .18)) * smooth(elevation, -.034, -.008)
}

function faceDirection(dir) {
  walkDir = dir
  if (actor) {
    actor.scale.x = dir
    actor.rotation.y = walking ? dir * .28 : 0
  }
}

function setWalking(on) {
  walking = Boolean(on)
  if (actor) actor.rotation.y = walking ? walkDir * .28 : 0
  if (walking) {
    pauseWalkUntil = 0
    nextWalkPauseAt = performance.now() / 1000 + 7 + Math.random() * 5
    cue('Walk', { loop: true, bubble: true })
  } else {
    cue('Idle', { loop: true, bubble: false })
    nextIdleAt = performance.now() / 1000 + 9 + Math.random() * 8
  }
}

function render(t) {
  requestAnimationFrame(render)
  if (!glReady) return
  const now = t / 1000
  const dt = lastFrame ? Math.min(.1, now - lastFrame) : 0
  lastFrame = now
  const was = motion.playing
  motion.sample(dt)
  if (was && !motion.playing && reacting) {
    reacting = false
    cue('Idle', { loop: true, bubble: false })
  }
  if (!dragging && now > nextIdleAt && !walking && motion.name === 'Idle') {
    const pick = AUTO_POOL[Math.floor(Math.random() * AUTO_POOL.length)]
    cue(pick, { loop: false, bubble: true })
    nextIdleAt = now + 12 + Math.random() * 12
  }
  if (walking && !dragging && now > nextWalkPauseAt && now > pauseWalkUntil && motion.name === 'Walk') {
    const pick = WALK_AUTO_POOL[Math.floor(Math.random() * WALK_AUTO_POOL.length)]
    const meta = byId.get(pick)
    cue(pick, { loop: false, bubble: true })
    pauseWalkUntil = now + (meta ? meta.duration + .6 : 3)
    nextWalkPauseAt = now + 10 + Math.random() * 8
  }
  if (walking && !dragging && now > pauseWalkUntil) {
    if (motion.name !== 'Walk') cue('Walk', { loop: true, bubble: false })
    const span = walkSpan()
    catOffsetX += walkSpeed() * dt * walkDir
    if (catOffsetX >= span || catOffsetX <= -span) {
      catOffsetX = Math.max(-span, Math.min(span, catOffsetX))
      faceDirection(-walkDir)
      cue('Curious', { loop: false, bubble: false })
      pauseWalkUntil = now + .8
      nextWalkPauseAt = now + 9 + Math.random() * 6
    }
    updateCamera()
  }
  actor.updateMatrixWorld(true)
  shade()
  renderer.render(scene, camera)
}

async function boot() {
  const [glbData, actData, cfg] = await Promise.all([api.getGlb(), api.getActions(), api.getSettings()])
  actions = actData
  settings = cfg
  byId = new Map(actions.clips.map(a => [a.id, a]))

  renderer = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, powerPreference: 'high-performance' })
  renderer.outputColorSpace = T.SRGBColorSpace
  renderer.setClearColor(0x000000, 0)
  scene = new T.Scene()
  const pmrem = new T.PMREMGenerator(renderer), room = new RoomEnvironment()
  scene.environment = pmrem.fromScene(room, .052).texture
  room.dispose(); pmrem.dispose()
  scene.environmentIntensity = .187
  scene.add(new T.HemisphereLight(0xfffdfb, 0xf9f0e9, 1.153))
  const sun = (x, y, z, energy, color) => {
    const l = new T.DirectionalLight(color, energy)
    l.position.set(x, y, z)
    scene.add(l)
  }
  sun(-2.65, 3.15, 3.75, 1.95, 0xfff7ef)
  sun(3.51, 1.8, 3.3, .95, 0xf4f6ff)
  sun(1.8, 3.63, -2.7, 1.25, 0xfffbf2)
  makeShadows()

  camera = new T.OrthographicCamera(-.5, .5, .3, -.3, .005, 8)
  camera.position.set(0, .305, 1.55)
  camera.lookAt(0, .257, 0)

  const bytes = toArrayBuffer(glbData)
  const bundle = await new GLTFLoader().parseAsync(bytes, '')
  actor = bundle.scene
  scene.add(actor)
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy())
  actor.traverse(o => {
    if (o.isMesh) meshes.push(o)
    if (o.isSkinnedMesh) o.frustumCulled = false
    if (o.isMesh && o.material && o.material.map) o.material.map.anisotropy = anisotropy
    if (o.isBone && /^Foot[LR]$/.test(o.name.replace(/\W/g, ''))) feet.push(o)
  })
  motion = new MotionController(actor, bundle.animations)
  glReady = true
  resize()
  new ResizeObserver(resize).observe(canvas)

  const now = performance.now() / 1000
  nextIdleAt = now + 10
  if (settings.walking) {
    walking = true
    setWalking(true)
  } else {
    cue('Showcase', { loop: true, bubble: false, react: false })
    say('你好，我是 Milo～', 2600)
  }
  loadingEl.hidden = true
  api.ready()
  requestAnimationFrame(render)
}

window.__miloHit = (x, y) => hitTest(x, y)

window.addEventListener('mousemove', e => {
  if (!dragging || dragMoved) return
  if (Math.hypot(e.clientX - dragStart.x, e.clientY - dragStart.y) > 6) {
    dragMoved = true
    api.setWalking(false)
    say('喵！轻点抱我～')
  }
})
window.addEventListener('mousedown', e => {
  if (e.button !== 0 || !hitTest(e.clientX, e.clientY)) return
  dragStart = { x: e.clientX, y: e.clientY }
  dragMoved = false
  dragging = true
  api.dragStart()
})
function finishMouse() {
  if (!dragging) return
  dragging = false
  api.dragEnd()
  if (dragMoved) {
    cue('Idle', { loop: true, bubble: false })
  } else {
    const mesh = hitMesh(dragStart.x, dragStart.y)
    cue(responseForMesh(mesh && mesh.name), { bubble: true, react: true })
  }
  dragMoved = false
}
window.addEventListener('mouseup', finishMouse)
window.addEventListener('dblclick', e => {
  if (!hitTest(e.clientX, e.clientY)) return
  cue('Cheer', { bubble: true, react: true })
})

api.on('play-action', id => {
  if (!glReady) return
  const meta = byId.get(id)
  cue(id, { loop: meta ? meta.loop : false, bubble: true })
})
api.on('set-walk', on => { if (glReady) setWalking(on) })
api.on('cat-hover', () => {
  if (!walking || dragging) return
  const meta = motion.name === 'Walk' ? byId.get('Curious') : null
  pauseWalkUntil = performance.now() / 1000 + (meta ? meta.duration + .3 : 1)
  if (motion.name === 'Walk') cue('Curious', { loop: false, bubble: false })
})
api.on('set-bubbles', on => { settings.bubbles = Boolean(on); if (!settings.bubbles) hideBubble() })

boot().catch(err => {
  console.error('Milo boot failed', err)
  loadingEl.textContent = 'Milo 加载失败：' + (err && err.message ? err.message : String(err))
})
