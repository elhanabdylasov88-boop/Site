import { mkdirSync } from 'node:fs'
import { createServer } from 'node:http'
import { parseArgs } from 'node:util'
import express from 'express'
import { openDatabase } from '../database/store.ts'
import { api } from './api.ts'

const { values } = parseArgs({
  options: {
    dev: { type: 'boolean' },
    strictPort: { type: 'boolean' },
    host: { type: 'string', default: '0.0.0.0' },
    port: { type: 'string', default: process.env.PORT || '4173' },
  },
})

mkdirSync('data', { recursive: true })
const db = openDatabase(process.env.KUTCLUB_DB || 'data/kutclub.sqlite')
const app = express()
const server = createServer(app)
app.use('/api', api(db))
if (values.dev) {
  const { createServer: viteServer } = await import('vite')
  const vite = await viteServer({
    server: {
      middlewareMode: true,
      allowedHosts: ['terminal.local'],
      fs: { deny: ['**/data/**', '**/.env*', '**/.git/**', '**/*.{pem,crt}'] },
      watch: { ignored: ['**/data/**'] },
      hmr: { server },
    },
  })
  app.use(vite.middlewares)
} else {
  app.use(express.static('dist'))
}
server.listen(Number(values.port), values.host, () => console.log('KutClub · порт ' + values.port))
