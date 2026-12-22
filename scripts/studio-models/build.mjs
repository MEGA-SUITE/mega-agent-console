// Builds the studio models: Blender source -> raw GLB (kept outside the site) -> meshopt GLB in public/studio.
//   node scripts/studio-models/build.mjs [hx shop site textures] [--raw <dir>]
// BLENDER can point at another Blender 5 executable. Compression uses the glTF Transform CLI through npx.
import { spawn } from 'node:child_process'
import { mkdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '../..')
const args = process.argv.slice(2)
const rawAt = args.indexOf('--raw')
const raw = resolve(rawAt >= 0 ? args.splice(rawAt, 2)[1] : join(root, 'node_modules/.cache/studio-models'))
const wanted = args.length ? args : ['textures', 'hx', 'shop', 'site']
const blender = process.env.BLENDER ?? 'C:/Program Files/Blender Foundation/Blender 5.3/blender.exe'
const out = join(root, 'public/studio')
mkdirSync(raw, { recursive: true })
mkdirSync(join(out, 'models'), { recursive: true })

const run = (cmd, argv, shell = false) => new Promise((done, fail) => {
  const p = spawn(cmd, argv, { cwd: root, shell, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  p.stdout.on('data', d => { log += d })
  p.stderr.on('data', d => { log += d })
  p.on('close', code => (code || /Traceback|stray object/.test(log) ? fail(new Error(log.slice(-3000))) : done(log)))
})

const script = name => join(root, 'scripts/studio-models', `${name}.py`)
await Promise.all(wanted.map(async name => {
  const t = Date.now()
  if (name === 'textures') {
    await run(blender, ['-b', '--factory-startup', '-P', script(name), '--', join(out, 'textures')])
  } else {
    const log = await run(blender, ['-b', '--factory-startup', '-P', script(name), '--', raw, join(root, 'src/studio/manifests')])
    console.log(log.match(/EXPORT .*(\n {3}.*)*/)?.[0])
    const target = join(out, 'models', `${name}.glb`)
    await run('npx', ['--yes', '@gltf-transform/cli@4.5.1', 'meshopt', `"${join(raw, `${name}.glb`)}"`, `"${target}"`, '--level', 'high', '--quantize-position', '16', '--quantize-normal', '10', '--quantize-texcoord', '14'], true)
    console.log(`${name}.glb ${(statSync(target).size / 1e6).toFixed(2)} MB`)
  }
  console.log(`${name} done in ${((Date.now() - t) / 1000).toFixed(0)} s`)
}))
