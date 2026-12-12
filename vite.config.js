import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { attachSignalingServer } from './server/signaling.js'
import { getLanIps, handleHostInfoRequest } from './server/network.js'
import { ensureDevHttpsCert } from './server/cert.js'

function signalingPlugin() {
  return {
    name: 'velvet-webrtc-signaling',
    configureServer(server) {
      server.middlewares.use('/api/host-info', (req, res) => {
        handleHostInfoRequest(req, res, String(server.config.server.port || 5173))
      })
      if (server.httpServer) {
        attachSignalingServer(server.httpServer)
      }
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const useHttps = mode === 'https' || process.env.HTTPS === 'true'
  const lanIps = getLanIps()

  return {
    plugins: [react(), signalingPlugin()],
    server: {
      host: true,
      https: useHttps ? ensureDevHttpsCert(lanIps) : false,
    },
  }
})
