import { build } from 'vite'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const root = fileURLToPath(new URL('../',import.meta.url))
const output = resolve(root,'tests','.verification-build')
// Use a reserved invalid domain; the test browser intercepts every request.
process.env.VITE_MESA_URL='https://mesa-fixture.invalid'
process.env.VITE_MESA_KEY='fixture-public-key-not-real'
await build({root,build:{outDir:output,emptyOutDir:true}})
