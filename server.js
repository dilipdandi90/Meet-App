import http from 'node:http'
import https from 'node:https'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { attachSignalingServer } from './server/signaling.js'
import { getLanIps, handleHostInfoRequest } from './server/network.js'
import { ensureDevHttpsCert } from './server/cert.js'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const distDir = path.join(__dirname, 'dist')
const port = Number(process.env.PORT || 4173)
const useHttps = process.argv.includes('--https') || process.env.HTTPS === 'true'

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.ico': 'image/x-icon',
}

function handleRequest(req, res) {
  const urlPath = new URL(req.url || '/', 'http://localhost').pathname
  if (urlPath === '/api/host-info') {
    handleHostInfoRequest(req, res, String(port))
    return
  }

  let filePath = path.join(distDir, urlPath === '/' ? 'index.html' : urlPath)

  if (!filePath.startsWith(distDir) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(distDir, 'index.html')
  }

  const ext = path.extname(filePath)
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' })
  fs.createReadStream(filePath).pipe(res)
}

const lanIps = getLanIps()
const server = useHttps
  ? https.createServer(ensureDevHttpsCert(lanIps), handleRequest)
  : http.createServer(handleRequest)

attachSignalingServer(server)

server.listen(port, '0.0.0.0', () => {
  const proto = useHttps ? 'https' : 'http'
  const primary = lanIps[0] || '0.0.0.0'
  console.log(`Server listening on ${proto}://${primary}:${port}`)
})
