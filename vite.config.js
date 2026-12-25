import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { createReadStream, readFileSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'

const localBackend = 'http://127.0.0.1:5000'

// Keep the worker, its hardware-specific WASM loaders and the trained language
// data on this origin. The browser fetches only the selected core, on demand.
function scanAssets() {
  const resolve = createRequire(import.meta.url).resolve
  const core = dirname(resolve('tesseract.js-core'))
  const paths = new Map([
    ['tesseract-LICENSE.txt', resolve('tesseract.js/LICENSE.md')],
    ['core-LICENSE.txt', join(core, 'LICENSE')],
    ['worker.min.js', resolve('tesseract.js/dist/worker.min.js')],
    ['eng.traineddata.gz', resolve('@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz')],
    ...readdirSync(core).filter(name => name.endsWith('.wasm.js')).map(name => [name, join(core, name)]),
  ])
  return {
    name: 'local-scan-assets',
    configureServer(server) {
      server.middlewares.use('/ocr/v7', (req, res, next) => {
        const path = paths.get(req.url.slice(1))
        if (!path) return next()
        res.setHeader('Content-Type', path.endsWith('.js') ? 'application/javascript' : path.endsWith('.gz') ? 'application/gzip' : 'text/plain')
        createReadStream(path).on('error', next).pipe(res)
      })
    },
    generateBundle() {
      for (const [name, path] of paths) this.emitFile({ type:'asset', fileName:'ocr/v7/' + name, source:readFileSync(path) })
    },
  }
}

export default defineConfig({
  plugins: [react(), scanAssets()],
  server: {
    proxy: {
      '/api': localBackend,
      '/uploads': localBackend,
    },
  },
})
