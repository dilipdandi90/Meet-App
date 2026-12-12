/**
 * Selects the best signaling transport automatically:
 * 1. Explicit VITE_SIGNALING_URL if provided
 * 2. Local/custom Node `/ws` endpoint when `/api/host-info` is served as JSON
 * 3. Serverless WSS CloudRoomSocket when hosted statically (e.g. Netlify, Vercel, GitHub Pages)
 */

import { CloudRoomSocket } from './cloudSignaling.js'

let cachedHasLocalServer = null

async function hasLocalSignalingBackend() {
  if (cachedHasLocalServer !== null) return cachedHasLocalServer
  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), 1200)
    const res = await fetch('/api/host-info', { signal: controller.signal })
    clearTimeout(timer)
    const contentType = res.headers.get('content-type') || ''
    cachedHasLocalServer = res.ok && contentType.includes('application/json')
  } catch {
    cachedHasLocalServer = false
  }
  return cachedHasLocalServer
}

export async function createSignalingConnection() {
  const configuredUrl = import.meta.env?.VITE_SIGNALING_URL?.trim()
  if (configuredUrl) {
    return new WebSocket(configuredUrl)
  }

  const useLocal = await hasLocalSignalingBackend()
  if (useLocal) {
    const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
    return new WebSocket(`${wsProto}//${window.location.host}/ws`)
  }

  return new CloudRoomSocket()
}
