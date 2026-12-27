// Build the self-contained pet page with Three.js bundled offline.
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
const html = fs.readFileSync(path.join(__dirname, 'pet.html'), 'utf8').replace('__SCRIPT__', () => js)
fs.writeFileSync(path.join(root, 'pet.html'), html, 'utf8')
console.log('Built pet.html', Buffer.byteLength(html), 'bytes')
