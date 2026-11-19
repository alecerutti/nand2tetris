import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { scanHdl } from './server/scan'

const here = path.dirname(fileURLToPath(import.meta.url))
const hdlRoot = path.resolve(process.env.HDL_ROOT || path.join(here, '..', 'project-submissions'))

/** Serves the .hdl files on /api/files and notifies the browser when they change. */
function hdlSource(): Plugin {
  return {
    name: 'hdl-source',
    configureServer(server) {
      if (process.env.VITEST) return // tests need neither files nor a watcher
      server.middlewares.use('/api/files', (_req, res) => {
        try {
          res.setHeader('Content-Type', 'application/json; charset=utf-8')
          res.setHeader('Cache-Control', 'no-store')
          res.end(JSON.stringify({ root: hdlRoot, files: scanHdl(hdlRoot) }))
        } catch (e) {
          res.statusCode = 500
          res.end(String(e))
        }
      })

      const log = server.config.logger
      if (!fs.existsSync(hdlRoot)) {
        log.warn(`[hdl] Folder not found: ${hdlRoot}`)
        return
      }
      log.info(`\n  [hdl] HDL folder: ${hdlRoot}\n`)
      let timer: ReturnType<typeof setTimeout> | undefined
      try {
        const watcher = fs.watch(hdlRoot, { recursive: true }, (_event, file) => {
          if (file && !String(file).toLowerCase().endsWith('.hdl')) return
          clearTimeout(timer)
          timer = setTimeout(() => server.ws.send({ type: 'custom', event: 'hdl-changed' }), 150)
        })
        server.httpServer?.on('close', () => watcher.close())
      } catch (e) {
        log.warn(`[hdl] Live reload not available: ${e}`)
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), hdlSource()],
})
