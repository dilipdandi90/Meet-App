import { WebSocketServer } from 'ws'
import crypto from 'node:crypto'

/**
 * Attaches a WebRTC signaling server on `/ws` to an existing Node http.Server.
 * Keeps admitted clientIds across temporary background disconnects (e.g. mobile app switching)
 * so participants aren't kicked out until they explicitly leave.
 */
export function attachSignalingServer(httpServer) {
  const wss = new WebSocketServer({ noServer: true })

  // roomId -> { keyHash, locked, maxPeers, hostPeerId, hostClientId, admittedClients: Set<string>, peers: Map<peerId, PeerInfo>, waiting: Map<peerId, PeerInfo>, cleanupTimer }
  const rooms = new Map()

  function sendJson(ws, payload) {
    if (ws && ws.readyState === 1) {
      ws.send(JSON.stringify(payload))
    }
  }

  function broadcastToRoom(room, payload, excludePeerId = null) {
    for (const [pid, peer] of room.peers.entries()) {
      if (pid !== excludePeerId) {
        sendJson(peer.ws, payload)
      }
    }
  }

  function scheduleRoomCleanup(roomId, room) {
    if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
    // Keep room state for 5 minutes after last socket disconnects so mobile app-switchers can return
    room.cleanupTimer = setTimeout(() => {
      const current = rooms.get(roomId)
      if (current && current.peers.size === 0 && current.waiting.size === 0) {
        rooms.delete(roomId)
      }
    }, 5 * 60 * 1000)
    room.cleanupTimer.unref?.()
  }

  function cleanupPeer(ws, isExplicitLeave = false) {
    const { roomId, peerId, clientId } = ws._meta || {}
    if (!roomId || !peerId) return
    const room = rooms.get(roomId)
    if (!room) return

    if (isExplicitLeave && clientId) {
      room.admittedClients.delete(clientId)
    }

    if (room.waiting.has(peerId)) {
      room.waiting.delete(peerId)
      const host = room.peers.get(room.hostPeerId)
      if (host) {
        sendJson(host.ws, { type: 'knock-cancelled', peerId })
      }
    }

    if (room.peers.has(peerId)) {
      room.peers.delete(peerId)
      broadcastToRoom(room, { type: 'peer-left', peerId })

      if (room.hostPeerId === peerId) {
        const nextHost = room.peers.keys().next().value || null
        room.hostPeerId = nextHost
        if (nextHost) {
          broadcastToRoom(room, { type: 'host-changed', hostPeerId: nextHost })
        }
      }
    }

    if (room.peers.size === 0 && room.waiting.size === 0) {
      if (isExplicitLeave && room.admittedClients.size === 0) {
        if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
        rooms.delete(roomId)
      } else {
        scheduleRoomCleanup(roomId, room)
      }
    }
  }

  function admitPeer(room, roomId, peer) {
    if (room.cleanupTimer) {
      clearTimeout(room.cleanupTimer)
      room.cleanupTimer = null
    }
    if (peer.clientId) {
      room.admittedClients.add(peer.clientId)
    }

    // Remove any stale socket for the exact same returning clientId before admitting
    if (peer.clientId) {
      for (const [oldPid, oldPeer] of room.peers.entries()) {
        if (oldPeer.clientId === peer.clientId && oldPid !== peer.peerId) {
          room.peers.delete(oldPid)
          broadcastToRoom(room, { type: 'peer-left', peerId: oldPid })
          try {
            oldPeer.ws.close()
          } catch {}
        }
      }
    }

    if (room.hostClientId && peer.clientId === room.hostClientId) {
      room.hostPeerId = peer.peerId
    } else if (!room.hostPeerId) {
      room.hostPeerId = peer.peerId
    }

    const existingPeers = Array.from(room.peers.values()).map((p) => ({
      peerId: p.peerId,
      displayName: p.displayName,
      meta: p.meta || {},
    }))

    room.peers.set(peer.peerId, peer)
    peer.status = 'joined'

    sendJson(peer.ws, {
      type: 'joined',
      roomId,
      peerId: peer.peerId,
      isHost: room.hostPeerId === peer.peerId,
      hostPeerId: room.hostPeerId,
      locked: room.locked,
      maxPeers: room.maxPeers,
      peers: existingPeers,
    })

    broadcastToRoom(
      room,
      {
        type: 'peer-joined',
        peerId: peer.peerId,
        displayName: peer.displayName,
        meta: peer.meta || {},
      },
      peer.peerId,
    )
  }

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', 'http://localhost')
    if (reqUrl.pathname !== '/ws') return

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request)
    })
  })

  wss.on('connection', (ws) => {
    const peerId = crypto.randomUUID().slice(0, 12)
    ws._meta = { peerId, roomId: null, clientId: null }
    ws.isAlive = true

    ws.on('pong', () => {
      ws.isAlive = true
    })

    ws.on('message', (raw) => {
      let msg
      try {
        msg = JSON.parse(raw.toString())
      } catch {
        return
      }

      if (msg.type === 'ping') {
        sendJson(ws, { type: 'pong' })
        return
      }

      if (msg.type === 'join') {
        const roomId = String(msg.roomId || '').trim()
        const keyHash = String(msg.keyHash || '').trim()
        const clientId = String(msg.clientId || '').trim() || peerId
        const displayName = String(msg.displayName || 'Guest').trim().slice(0, 32) || 'Guest'
        const mode = msg.mode === 'group' ? 'group' : 'couple'
        const maxPeers = mode === 'group' ? 6 : 2

        if (!roomId || !keyHash) {
          sendJson(ws, { type: 'error', code: 'BAD_REQUEST', message: 'Missing room credentials.' })
          return
        }

        if (ws._meta.roomId) cleanupPeer(ws, false)

        let room = rooms.get(roomId)
        if (!room) {
          if (msg.isCreating === false) {
            sendJson(ws, {
              type: 'error',
              code: 'NOT_STARTED',
              message: 'The host has not opened this room yet. Ask them to start the room first.',
            })
            return
          }
          room = {
            keyHash,
            locked: msg.locked !== false,
            maxPeers,
            hostPeerId: peerId,
            hostClientId: clientId,
            admittedClients: new Set([clientId]),
            peers: new Map(),
            waiting: new Map(),
            cleanupTimer: null,
          }
          rooms.set(roomId, room)
        } else {
          if (room.keyHash !== keyHash) {
            sendJson(ws, {
              type: 'error',
              code: 'INVALID_KEY',
              message: 'This invite link is no longer valid.',
            })
            return
          }
          const isReturningClient = room.admittedClients.has(clientId)
          const activeOtherPeers = Array.from(room.peers.values()).filter(
            (p) => p.clientId !== clientId,
          ).length
          if (!isReturningClient && activeOtherPeers >= room.maxPeers) {
            sendJson(ws, {
              type: 'error',
              code: 'ROOM_FULL',
              message: `This private room is full (${room.maxPeers} max).`,
            })
            return
          }
        }

        ws._meta.roomId = roomId
        ws._meta.clientId = clientId
        const peer = {
          peerId,
          clientId,
          displayName,
          ws,
          meta: msg.meta || {},
          status: 'waiting',
        }

        const alreadyAdmitted = room.admittedClients.has(clientId)
        if (
          room.locked &&
          !alreadyAdmitted &&
          room.peers.size > 0 &&
          room.hostPeerId !== peerId
        ) {
          room.waiting.set(peerId, peer)
          sendJson(ws, { type: 'waiting-approval', roomId, peerId })
          const host = room.peers.get(room.hostPeerId)
          if (host) {
            sendJson(host.ws, { type: 'knock', peerId, displayName })
          }
          return
        }

        admitPeer(room, roomId, peer)
        return
      }

      const roomId = ws._meta.roomId
      if (!roomId) return
      const room = rooms.get(roomId)
      if (!room) return

      if (msg.type === 'signal') {
        const target = room.peers.get(msg.targetPeerId)
        if (target) {
          sendJson(target.ws, {
            type: 'signal',
            fromPeerId: peerId,
            signal: msg.signal,
          })
        }
        return
      }

      if (msg.type === 'peer-state') {
        const self = room.peers.get(peerId)
        if (self) {
          self.meta = { ...(self.meta || {}), ...(msg.meta || {}) }
          broadcastToRoom(
            room,
            { type: 'peer-state', peerId, meta: self.meta },
            peerId,
          )
        }
        return
      }

      if (msg.type === 'lock-room' && room.hostPeerId === peerId) {
        room.locked = Boolean(msg.locked)
        broadcastToRoom(room, { type: 'room-locked', locked: room.locked })
        return
      }

      if (msg.type === 'approve-knock' && room.hostPeerId === peerId) {
        const waitingPeer = room.waiting.get(msg.targetPeerId)
        if (!waitingPeer) return
        if (room.peers.size >= room.maxPeers) {
          sendJson(waitingPeer.ws, {
            type: 'error',
            code: 'ROOM_FULL',
            message: 'Room reached capacity.',
          })
          room.waiting.delete(msg.targetPeerId)
          return
        }
        room.waiting.delete(msg.targetPeerId)
        admitPeer(room, roomId, waitingPeer)
        return
      }

      if (msg.type === 'deny-knock' && room.hostPeerId === peerId) {
        const waitingPeer = room.waiting.get(msg.targetPeerId)
        if (!waitingPeer) return
        room.waiting.delete(msg.targetPeerId)
        sendJson(waitingPeer.ws, {
          type: 'error',
          code: 'DENIED',
          message: 'Host declined the join request.',
        })
        return
      }

      if (msg.type === 'remove-peer' && room.hostPeerId === peerId) {
        const targetId = String(msg.targetPeerId || '')
        if (!targetId || targetId === peerId) return
        const targetPeer = room.peers.get(targetId)
        if (!targetPeer) return

        room.peers.delete(targetId)
        if (targetPeer.clientId) {
          room.admittedClients.delete(targetPeer.clientId)
        }
        targetPeer.ws._meta.roomId = null
        sendJson(targetPeer.ws, {
          type: 'error',
          code: 'REMOVED',
          message: 'You were removed from the room by the host.',
        })
        broadcastToRoom(room, { type: 'peer-left', peerId: targetId })
        return
      }

      if (msg.type === 'leave') {
        cleanupPeer(ws, true)
        ws._meta.roomId = null
      }
    })

    ws.on('close', () => cleanupPeer(ws, false))
    ws.on('error', () => cleanupPeer(ws, false))
  })

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (ws.isAlive === false) {
        ws.terminate()
        continue
      }
      ws.isAlive = false
      ws.ping()
    }
  }, 30000)
  heartbeat.unref?.()

  httpServer.on('close', () => {
    clearInterval(heartbeat)
    for (const room of rooms.values()) {
      if (room.cleanupTimer) clearTimeout(room.cleanupTimer)
    }
    wss.close()
  })

  wss.on('close', () => clearInterval(heartbeat))
  return wss
}
