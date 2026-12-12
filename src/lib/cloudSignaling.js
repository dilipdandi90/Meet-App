/**
 * Zero-dependency MQTT 3.1.1 over WebSocket (WSS) room signaling client.
 * Used automatically when deployed on static hosts (like Netlify) where no
 * custom Node `/ws` backend is running.
 */

import { randomToken } from './crypto.js'

export const DEFAULT_CLOUD_BROKERS = [
  'wss://broker.emqx.io:8084/mqtt',
  'wss://broker.hivemq.com:8884/mqtt',
  'wss://test.mosquitto.org:8081/mqtt',
]

const encoder = new TextEncoder()
const decoder = new TextDecoder()

function encodeVarInt(len) {
  const bytes = []
  let x = len
  do {
    let encoded = x % 128
    x = Math.floor(x / 128)
    if (x > 0) encoded |= 128
    bytes.push(encoded)
  } while (x > 0)
  return bytes
}

function encodeUtf8Field(str) {
  const utf = encoder.encode(str)
  const out = new Uint8Array(2 + utf.length)
  out[0] = (utf.length >> 8) & 0xff
  out[1] = utf.length & 0xff
  out.set(utf, 2)
  return out
}

function concatBytes(...chunks) {
  const total = chunks.reduce((sum, c) => sum + c.length, 0)
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

export function encodeMqttConnect({ clientId, keepAlive = 30, will = null }) {
  const protoName = encodeUtf8Field('MQTT')
  const level = new Uint8Array([4])
  let flags = 0x02 // Clean session
  if (will) flags |= 0x04 // Will flag (QoS 0, retain 0)
  const flagsByte = new Uint8Array([flags])
  const ka = new Uint8Array([(keepAlive >> 8) & 0xff, keepAlive & 0xff])

  const parts = [encodeUtf8Field(clientId)]
  if (will) {
    parts.push(encodeUtf8Field(will.topic))
    parts.push(encodeUtf8Field(will.payload))
  }

  const body = concatBytes(protoName, level, flagsByte, ka, ...parts)
  const header = new Uint8Array([0x10, ...encodeVarInt(body.length)])
  return concatBytes(header, body)
}

export function encodeMqttSubscribe(packetId, topic) {
  const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff])
  const filter = encodeUtf8Field(topic)
  const qos = new Uint8Array([0x00])
  const body = concatBytes(pid, filter, qos)
  const header = new Uint8Array([0x82, ...encodeVarInt(body.length)])
  return concatBytes(header, body)
}

export function encodeMqttPublish(topic, payloadStr, retain = false) {
  const topicField = encodeUtf8Field(topic)
  const payloadBytes = encoder.encode(payloadStr)
  const body = concatBytes(topicField, payloadBytes)
  const firstByte = 0x30 | (retain ? 0x01 : 0x00)
  const header = new Uint8Array([firstByte, ...encodeVarInt(body.length)])
  return concatBytes(header, body)
}

export function decodeMqttPackets(buffer) {
  const packets = []
  let offset = 0

  while (offset + 2 <= buffer.length) {
    const firstByte = buffer[offset]
    let multiplier = 1
    let remaining = 0
    let idx = offset + 1
    let encodedByte = 0
    let completeHeader = true

    while (true) {
      if (idx >= buffer.length) {
        completeHeader = false
        break
      }
      encodedByte = buffer[idx++]
      remaining += (encodedByte & 127) * multiplier
      multiplier *= 128
      if ((encodedByte & 128) === 0) break
      if (multiplier > 128 * 128 * 128) {
        return { packets, remainingBuffer: new Uint8Array(0) }
      }
    }

    if (!completeHeader || idx + remaining > buffer.length) {
      break
    }

    const type = (firstByte >> 4) & 0x0f
    const qos = (firstByte >> 1) & 0x03
    const body = buffer.slice(idx, idx + remaining)

    if (type === 2 && body.length >= 2) {
      packets.push({ type: 'CONNACK', returnCode: body[1] })
    } else if (type === 3 && body.length >= 2) {
      const topicLen = (body[0] << 8) | body[1]
      let pos = 2 + topicLen
      const topic = decoder.decode(body.slice(2, pos))
      if (qos > 0) pos += 2
      const payload = decoder.decode(body.slice(pos))
      packets.push({ type: 'PUBLISH', topic, payload })
    } else if (type === 9) {
      packets.push({ type: 'SUBACK' })
    } else if (type === 13) {
      packets.push({ type: 'PINGRESP' })
    }

    offset = idx + remaining
  }

  return { packets, remainingBuffer: buffer.slice(offset) }
}

/**
 * Exposes a WebSocket-compatible signaling interface over public MQTT-over-WSS brokers.
 */
export class CloudRoomSocket {
  constructor(brokers = DEFAULT_CLOUD_BROKERS) {
    this.brokers = brokers
    this.readyState = 0 // CONNECTING
    this.onopen = null
    this.onmessage = null
    this.onerror = null
    this.onclose = null

    this._ws = null
    this._rxBuffer = new Uint8Array(0)
    this._pingTimer = null
    this._pingWatchdogTimer = null
    this._joinRetryTimer = null
    this._joinTimeoutTimer = null
    this._packetId = 1
    this._closed = false
    this._subReady = false
    this._onSubReady = null

    this.peerId = randomToken(12)
    this._topicBase = ''
    this._isHost = false
    this._room = null
    this._hostKnown = false
    this._joinParams = null

    this._connectWithFailover(0)
  }

  _emitMessage(obj) {
    this.onmessage?.({ data: JSON.stringify(obj) })
  }

  _connectWithFailover(index) {
    if (this._closed) return
    if (index >= this.brokers.length) {
      this.readyState = 3
      this.onerror?.(new Error('Unable to reach cloud signaling relay.'))
      this.onclose?.({ code: 1006 })
      return
    }

    const brokerUrl = this.brokers[index]
    let settled = false
    let ws

    try {
      ws = new WebSocket(brokerUrl, 'mqtt')
      ws.binaryType = 'arraybuffer'
    } catch {
      this._connectWithFailover(index + 1)
      return
    }

    const connectTimeout = setTimeout(() => {
      if (!settled) {
        settled = true
        try {
          ws.close()
        } catch {}
        this._connectWithFailover(index + 1)
      }
    }, 4500)

    ws.onopen = () => {
      if (this._closed) {
        ws.close()
        return
      }
      this._ws = ws
      this._rxBuffer = new Uint8Array(0)
      const connectPacket = encodeMqttConnect({
        clientId: `velvet_${this.peerId}_${randomToken(4)}`,
        keepAlive: 30,
      })
      ws.send(connectPacket)
    }

    ws.onmessage = (event) => {
      const chunk = new Uint8Array(event.data)
      this._rxBuffer = concatBytes(this._rxBuffer, chunk)
      const { packets, remainingBuffer } = decodeMqttPackets(this._rxBuffer)
      this._rxBuffer = remainingBuffer

      for (const pkt of packets) {
        if (pkt.type === 'CONNACK') {
          clearTimeout(connectTimeout)
          if (pkt.returnCode === 0) {
            settled = true
            this.readyState = 1 // OPEN
            this._startHeartbeat()
            this.onopen?.()
          } else if (!settled) {
            settled = true
            ws.close()
            this._connectWithFailover(index + 1)
          }
        } else if (pkt.type === 'PUBLISH') {
          this._handlePublish(pkt.topic, pkt.payload)
        } else if (pkt.type === 'SUBACK') {
          this._subReady = true
          if (this._onSubReady) {
            const cb = this._onSubReady
            this._onSubReady = null
            cb()
          }
        } else if (pkt.type === 'PINGRESP') {
          if (this._pingWatchdogTimer) {
            clearTimeout(this._pingWatchdogTimer)
            this._pingWatchdogTimer = null
          }
        }
      }
    }

    ws.onerror = () => {
      if (!settled) {
        clearTimeout(connectTimeout)
        settled = true
        this._connectWithFailover(index + 1)
      }
    }

    ws.onclose = () => {
      clearTimeout(connectTimeout)
      if (!settled) {
        settled = true
        this._connectWithFailover(index + 1)
        return
      }
      this._stopTimers()
      if (!this._closed) {
        this.readyState = 3
        this.onclose?.({ code: 1006 })
      }
    }
  }

  _startHeartbeat() {
    this._stopHeartbeat()
    this._pingTimer = setInterval(() => {
      if (this._ws?.readyState === 1) {
        this._ws.send(new Uint8Array([0xc0, 0x00]))
      }
    }, 20000)
  }

  _stopHeartbeat() {
    if (this._pingTimer) {
      clearInterval(this._pingTimer)
      this._pingTimer = null
    }
    if (this._pingWatchdogTimer) {
      clearTimeout(this._pingWatchdogTimer)
      this._pingWatchdogTimer = null
    }
  }

  _stopTimers() {
    this._stopHeartbeat()
    if (this._joinRetryTimer) {
      clearInterval(this._joinRetryTimer)
      this._joinRetryTimer = null
    }
    if (this._joinTimeoutTimer) {
      clearTimeout(this._joinTimeoutTimer)
      this._joinTimeoutTimer = null
    }
  }

  _publish(subtopic, data, retain = false) {
    if (this._ws?.readyState !== 1 || !this._topicBase) return
    const pkt = encodeMqttPublish(`${this._topicBase}/${subtopic}`, JSON.stringify(data), retain)
    this._ws.send(pkt)
  }

  _subscribe(topicFilter) {
    if (this._ws?.readyState !== 1) return
    const pkt = encodeMqttSubscribe(this._packetId++, topicFilter)
    this._ws.send(pkt)
  }

  send(rawJson) {
    if (this.readyState !== 1) return
    let msg
    try {
      msg = JSON.parse(rawJson)
    } catch {
      return
    }

    if (msg.type === 'ping') {
      if (this._ws?.readyState === 1) {
        this._ws.send(new Uint8Array([0xc0, 0x00]))
        if (this._pingWatchdogTimer) clearTimeout(this._pingWatchdogTimer)
        this._pingWatchdogTimer = setTimeout(() => {
          // Socket is silently dead after mobile app switch; force close so reconnect triggers
          try {
            this._ws?.close()
          } catch {}
        }, 2500)
      }
      return
    }

    if (msg.type === 'join') {
      const {
        roomId,
        keyHash,
        clientId,
        isCreating,
        isReconnect,
        displayName,
        mode,
        locked,
        meta,
      } = msg
      this._topicBase = `velvet-meet/v1/${keyHash}`
      this._joinParams = msg
      this._subReady = false
      this._subscribe(`${this._topicBase}/#`)

      const runAfterSub = (fn) => {
        if (this._subReady) {
          fn()
        } else {
          this._onSubReady = fn
          setTimeout(() => {
            if (!this._subReady && !this._closed && this._onSubReady) {
              const cb = this._onSubReady
              this._onSubReady = null
              cb()
            }
          }, 400)
        }
      }

      if (isCreating) {
        this._isHost = true
        const maxPeers = mode === 'group' ? 6 : 2
        const selfPeer = {
          peerId: this.peerId,
          clientId: clientId || this.peerId,
          displayName: displayName || 'Host',
          meta: meta || {},
        }
        this._room = {
          roomId,
          locked: locked !== false,
          maxPeers,
          hostPeerId: this.peerId,
          hostClientId: selfPeer.clientId,
          admittedClients: new Set([selfPeer.clientId]),
          peers: new Map([[this.peerId, selfPeer]]),
          waiting: new Map(),
        }

        runAfterSub(() => {
          if (this._closed || !this._room) return
          this._publish('host', { hostPeerId: this.peerId, active: true }, true)
          this._emitMessage({
            type: 'joined',
            roomId,
            peerId: this.peerId,
            isHost: true,
            hostPeerId: this.peerId,
            locked: this._room.locked,
            maxPeers: this._room.maxPeers,
            peers: [],
          })
        })
      } else {
        this._isHost = false
        const sendJoinReq = () => {
          this._publish('to-host', {
            type: 'join-req',
            peerId: this.peerId,
            clientId: clientId || this.peerId,
            displayName: displayName || 'Guest',
            meta: meta || {},
          })
        }

        runAfterSub(() => {
          if (!this._closed) sendJoinReq()
        })

        this._joinRetryTimer = setInterval(() => {
          if (!this._hostKnown && !this._closed) {
            sendJoinReq()
          }
        }, isReconnect ? 2000 : 1300)

        // Never kick an already-joined user back to lobby on reconnect
        if (!isReconnect) {
          this._joinTimeoutTimer = setTimeout(() => {
            if (!this._hostKnown && !this._closed) {
              this._stopTimers()
              this._emitMessage({
                type: 'error',
                code: 'NOT_STARTED',
                message: 'The host has not opened this room yet. Ask them to start the room first.',
              })
            }
          }, 8000)
        }
      }
      return
    }

    if (msg.type === 'signal') {
      this._publish(`to/${msg.targetPeerId}`, {
        type: 'signal',
        fromPeerId: this.peerId,
        signal: msg.signal,
      })
      return
    }

    if (msg.type === 'peer-state') {
      if (this._isHost && this._room) {
        const self = this._room.peers.get(this.peerId)
        if (self) self.meta = { ...(self.meta || {}), ...(msg.meta || {}) }
      }
      this._publish('broadcast', {
        type: 'peer-state',
        peerId: this.peerId,
        meta: msg.meta || {},
      })
      return
    }

    if (msg.type === 'lock-room' && this._isHost && this._room) {
      this._room.locked = Boolean(msg.locked)
      this._publish('broadcast', { type: 'room-locked', locked: this._room.locked })
      return
    }

    if (msg.type === 'approve-knock' && this._isHost && this._room) {
      const waitingPeer = this._room.waiting.get(msg.targetPeerId)
      if (!waitingPeer) return
      this._room.waiting.delete(msg.targetPeerId)
      this._admitGuest(waitingPeer)
      return
    }

    if (msg.type === 'deny-knock' && this._isHost && this._room) {
      const waitingPeer = this._room.waiting.get(msg.targetPeerId)
      if (!waitingPeer) return
      this._room.waiting.delete(msg.targetPeerId)
      this._publish(`to/${waitingPeer.peerId}`, {
        type: 'error',
        code: 'DENIED',
        message: 'Host declined the join request.',
      })
      return
    }

    if (msg.type === 'remove-peer' && this._isHost && this._room) {
      const targetId = String(msg.targetPeerId || '')
      if (!targetId || targetId === this.peerId) return
      const targetPeer = this._room.peers.get(targetId)
      if (!targetPeer) return

      this._room.peers.delete(targetId)
      if (targetPeer.clientId) {
        this._room.admittedClients.delete(targetPeer.clientId)
      }
      this._publish(`to/${targetId}`, {
        type: 'error',
        code: 'REMOVED',
        message: 'You were removed from the room by the host.',
      })
      this._publish('broadcast', {
        type: 'peer-left',
        peerId: targetId,
        clientId: targetPeer.clientId,
        explicit: true,
      })
      this._emitMessage({ type: 'peer-left', peerId: targetId })
      return
    }

    if (msg.type === 'leave') {
      if (this._isHost) {
        this._publish('host', { hostPeerId: this.peerId, active: false }, true)
      }
      this._publish('broadcast', {
        type: 'peer-left',
        peerId: this.peerId,
        clientId: this._joinParams?.clientId || this.peerId,
        explicit: true,
      })
    }
  }

  _admitGuest(guest) {
    if (!this._room) return

    // Remove any stale peer entry with the same returning clientId BEFORE checking capacity
    for (const [oldPid, oldPeer] of Array.from(this._room.peers.entries())) {
      if (oldPeer.clientId === guest.clientId && oldPid !== guest.peerId) {
        this._room.peers.delete(oldPid)
        this._publish('broadcast', { type: 'peer-left', peerId: oldPid })
        this._emitMessage({ type: 'peer-left', peerId: oldPid })
      }
    }

    if (this._room.peers.size >= this._room.maxPeers) {
      this._publish(`to/${guest.peerId}`, {
        type: 'error',
        code: 'ROOM_FULL',
        message: `This private room is full (${this._room.maxPeers} max).`,
      })
      return
    }

    this._room.admittedClients.add(guest.clientId)
    const existingPeers = Array.from(this._room.peers.values()).map((p) => ({
      peerId: p.peerId,
      displayName: p.displayName,
      meta: p.meta || {},
    }))

    this._room.peers.set(guest.peerId, guest)

    this._publish(`to/${guest.peerId}`, {
      type: 'joined',
      roomId: this._room.roomId,
      peerId: guest.peerId,
      isHost: false,
      hostPeerId: this.peerId,
      locked: this._room.locked,
      maxPeers: this._room.maxPeers,
      peers: existingPeers,
    })

    const peerJoinedMsg = {
      type: 'peer-joined',
      peerId: guest.peerId,
      displayName: guest.displayName,
      meta: guest.meta || {},
    }
    this._publish('broadcast', peerJoinedMsg)
    this._emitMessage(peerJoinedMsg)
  }

  _handlePublish(topic, payloadStr) {
    if (!this._topicBase || !topic.startsWith(this._topicBase)) return
    let msg
    try {
      msg = JSON.parse(payloadStr)
    } catch {
      return
    }

    const subtopic = topic.slice(this._topicBase.length + 1)

    // Ignore our own echoes
    if (msg.peerId === this.peerId && subtopic === 'broadcast') return

    if (subtopic === 'to-host' && this._isHost && this._room && msg.type === 'join-req') {
      const guest = {
        peerId: msg.peerId,
        clientId: msg.clientId || msg.peerId,
        displayName: String(msg.displayName || 'Guest').slice(0, 32),
        meta: msg.meta || {},
      }

      const isReturning = this._room.admittedClients.has(guest.clientId)
      const activeOthers = Array.from(this._room.peers.values()).filter(
        (p) => p.clientId !== guest.clientId,
      ).length

      if (!isReturning && activeOthers >= this._room.maxPeers) {
        this._publish(`to/${guest.peerId}`, {
          type: 'error',
          code: 'ROOM_FULL',
          message: `This private room is full (${this._room.maxPeers} max).`,
        })
        return
      }

      if (this._room.locked && !isReturning) {
        this._room.waiting.set(guest.peerId, guest)
        this._publish(`to/${guest.peerId}`, {
          type: 'waiting-approval',
          roomId: this._room.roomId,
          peerId: guest.peerId,
        })
        this._emitMessage({
          type: 'knock',
          peerId: guest.peerId,
          displayName: guest.displayName,
        })
        return
      }

      this._admitGuest(guest)
      return
    }

    if (subtopic === `to/${this.peerId}`) {
      this._hostKnown = true
      if (this._joinRetryTimer) {
        clearInterval(this._joinRetryTimer)
        this._joinRetryTimer = null
      }
      if (this._joinTimeoutTimer) {
        clearTimeout(this._joinTimeoutTimer)
        this._joinTimeoutTimer = null
      }
      this._emitMessage(msg)
      return
    }

    if (subtopic === 'broadcast') {
      if (msg.type === 'peer-joined' && msg.peerId === this.peerId) return
      if (msg.type === 'peer-left' && this._isHost && this._room) {
        this._room.peers.delete(msg.peerId)
        if (msg.explicit && msg.clientId) {
          this._room.admittedClients.delete(msg.clientId)
        }
      }
      this._emitMessage(msg)
    }
  }

  close() {
    this._closed = true
    this.readyState = 3
    this._stopTimers()
    if (this._ws) {
      try {
        if (this._ws.readyState === 1) {
          this._ws.send(new Uint8Array([0xe0, 0x00]))
        }
        this._ws.close()
      } catch {}
      this._ws = null
    }
  }
}
