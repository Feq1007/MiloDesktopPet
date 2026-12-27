// Offline mesh decimation for the desktop pet: keeps skeletons, skinning,
// UVs and all 20 animations while cutting triangle count for smooth playback.
const path = require('node:path')
const wt = path.resolve(__dirname, '..', '..', 'WorldTest', 'node_modules')
const { NodeIO } = require(path.join(wt, '@gltf-transform', 'core'))
const { weld, simplify } = require(path.join(wt, '@gltf-transform', 'functions'))
const { KHRMaterialsSpecular } = require(path.join(wt, '@gltf-transform', 'extensions'))
const { MeshoptSimplifier } = require(path.join(wt, 'meshoptimizer'))

async function main() {
  const io = new NodeIO().registerExtensions([KHRMaterialsSpecular])
  const input = path.join(__dirname, '..', 'assets', 'Milo_Moves.glb')
  const output = path.join(__dirname, '..', 'assets', 'Milo_Moves_Lite.glb')
  const doc = await io.read(input)
  await doc.transform(
    weld({ tolerance: 0.00001 }),
    simplify({ simplifier: MeshoptSimplifier, ratio: 0.32, error: 0.006 })
  )
  await io.write(output, doc)
  console.log('Wrote', output)
}
main().catch(e => { console.error(e); process.exit(1) })
