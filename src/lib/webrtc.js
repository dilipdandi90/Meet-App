/**
 * WebRTC engine with Perfect Negotiation, separate Camera/Mic vs Screen/Movie streams,
 * device audio toggling, stereo Opus tuning, and DataChannel messaging.
 */

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
]

/**
 * Tune Opus fmtp for stereo music/movie playback instead of low-bitrate mono speech.
 */
export function enhanceOpusSdp(sdp) {
  if (!sdp) return sdp
  const lines = sdp.split('\r\n')
  const opusPayloads = new Set()

  for (const line of lines) {
    const match = line.match(/^a=rtpmap:(\d+)\s+opus\/48000/i)
    if (match) opusPayloads.add(match[1])
  }

  if (opusPayloads.size === 0) return sdp

  return lines
    .map((line) => {
      const fmtpMatch = line.match(/^a=fmtp:(\d+)\s+(.*)$/)
      if (!fmtpMatch || !opusPayloads.has(fmtpMatch[1])) return line
      const pt = fmtpMatch[1]
      let params = fmtpMatch[2]
      const addParam = (key, val) => {
        const re = new RegExp(`(?:^|;)${key}=[^;]*`)
        if (re.test(params)) {
          params = params.replace(re, (m) => (m.startsWith(';') ? `;${key}=${val}` : `${key}=${val}`))
        } else {
          params = params ? `${params};${key}=${val}` : `${key}=${val}`
        }
      }
      addParam('stereo', '1')
      addParam('sprop-stereo', '1')
      addParam('maxaveragebitrate', '192000')
      return `a=fmtp:${pt} ${params}`
    })
    .join('\r\n')
}

/**
 * Creates a live RMS audio level reader (0..1) for a MediaStream containing audio tracks.
 */
export function createAudioMeter(stream, onLevel) {
  if (!stream || stream.getAudioTracks().length === 0) {
    onLevel(0)
    return () => {}
  }

  let AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return () => {}

  let ctx
  let rafId = 0
  let stopped = false

  try {
    ctx = new AudioCtx()
    const source = ctx.createMediaStreamSource(stream)
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 256
    analyser.smoothingTimeConstant = 0.65
    source.connect(analyser)
    const data = new Uint8Array(analyser.frequencyBinCount)

    const tick = () => {
      if (stopped) return
      analyser.getByteFrequencyData(data)
      let sum = 0
      for (let i = 0; i < data.length; i++) {
        sum += data[i]
      }
      const avg = sum / data.length / 255
      onLevel(Math.min(1, avg * 2.4))
      rafId = requestAnimationFrame(tick)
    }
    rafId = requestAnimationFrame(tick)
  } catch {
    onLevel(0)
  }

  return () => {
    stopped = true
    if (rafId) cancelAnimationFrame(rafId)
    if (ctx && ctx.state !== 'closed') {
      ctx.close().catch(() => {})
    }
  }
}

/**
 * Capture screen/tab/window with optional system/device audio.
 */
export async function captureScreenStream({ includeDeviceAudio = true, shareMode = 'movie' }) {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Screen sharing is unavailable on this device or browser.')
  }

  const videoConstraints = {
    frameRate: shareMode === 'movie' ? { ideal: 60, max: 60 } : { ideal: 30, max: 60 },
    width: { ideal: 1920, max: 3840 },
    height: { ideal: 1080, max: 2160 },
  }

  if (shareMode === 'screen') {
    videoConstraints.displaySurface = 'monitor'
  }

  const audioConstraints = includeDeviceAudio
    ? {
        echoCancellation: false,
        noiseSuppression: false,
        autoGainControl: false,
        suppressLocalAudioPlayback: false,
      }
    : false

  const displayOptions = {
    video: videoConstraints,
    audio: audioConstraints,
    systemAudio: includeDeviceAudio ? 'include' : 'exclude',
    surfaceSwitching: 'include',
    selfBrowserSurface: 'exclude',
  }

  const stream = await navigator.mediaDevices.getDisplayMedia(displayOptions)

  const videoTrack = stream.getVideoTracks()[0]
  if (videoTrack && 'contentHint' in videoTrack) {
    videoTrack.contentHint = shareMode === 'presentation' ? 'detail' : 'motion'
  }

  return stream
}

/**
 * Manages a peer-to-peer RTCPeerConnection for one remote participant using Perfect Negotiation.
 */
export class PeerSession {
  constructor({
    peerId,
    localPeerId,
    displayName,
    sendSignal,
    onStreamsChanged,
    onPeerState,
    onDataMessage,
    onConnectionState,
  }) {
    this.peerId = peerId
    this.localPeerId = localPeerId
    this.displayName = displayName || 'Partner'
    this.sendSignal = sendSignal
    this.onStreamsChanged = onStreamsChanged
    this.onPeerState = onPeerState
    this.onDataMessage = onDataMessage
    this.onConnectionState = onConnectionState

    // Deterministic polite peer selection prevents glare collisions
    this.polite = localPeerId < peerId
    this.makingOffer = false
    this.ignoreOffer = false
    this.isSettingRemoteAnswerPending = false
    this.pendingCandidates = []

    this.camSenders = new Map() // trackId -> RTCRtpSender
    this.shareSenders = new Map() // trackId -> RTCRtpSender

    this.remoteStreams = new Map() // streamId -> MediaStream
    this.remoteMeta = {
      camStreamId: null,
      shareStreamId: null,
      shareMode: 'movie',
      micEnabled: false,
      camEnabled: false,
      isSharing: false,
      deviceAudioEnabled: true,
      deviceAudioAvailable: false,
    }

    this.pc = new RTCPeerConnection({ iceServers: ICE_SERVERS })
    this.dc = null

    this._setupPeerConnection()
  }

  _setupPeerConnection() {
    this.pc.onicecandidate = ({ candidate }) => {
      if (candidate) {
        this.sendSignal(this.peerId, { type: 'ice-candidate', candidate })
      }
    }

    this.pc.onnegotiationneeded = async () => {
      try {
        this.makingOffer = true
        const offer = await this.pc.createOffer()
        offer.sdp = enhanceOpusSdp(offer.sdp)
        if (this.pc.signalingState !== 'stable') return
        await this.pc.setLocalDescription(offer)
        this.sendSignal(this.peerId, {
          type: 'description',
          description: this.pc.localDescription,
        })
      } catch (err) {
        console.warn('Negotiation error:', err)
      } finally {
        this.makingOffer = false
      }
    }

    this.pc.onconnectionstatechange = () => {
      this.onConnectionState?.(this.peerId, this.pc.connectionState)
    }

    this.pc.oniceconnectionstatechange = () => {
      if (this.pc.iceConnectionState === 'failed') {
        this.pc.restartIce?.()
      }
    }

    this.pc.ontrack = (event) => {
      const stream = event.streams?.[0]
      if (!stream) return
      this.remoteStreams.set(stream.id, stream)

      const notify = () => this._emitClassifiedStreams()
      event.track.onended = () => notify()
      event.track.onmute = () => notify()
      event.track.onunmute = () => notify()
      stream.onaddtrack = () => notify()
      stream.onremovetrack = () => {
        if (stream.getTracks().length === 0) {
          this.remoteStreams.delete(stream.id)
        }
        notify()
      }

      notify()
    }

    if (!this.polite) {
      this.dc = this.pc.createDataChannel('velvet-ctrl', { ordered: true })
      this._attachDataChannel(this.dc)
    } else {
      this.pc.ondatachannel = (event) => {
        this.dc = event.channel
        this._attachDataChannel(this.dc)
      }
    }
  }

  _attachDataChannel(channel) {
    channel.onopen = () => {
      // Request fresh metadata upon channel open
      this.sendData({ type: 'request-meta' })
    }
    channel.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data)
        if (msg.type === 'peer-meta') {
          this.applyRemoteMeta(msg.meta)
        } else {
          this.onDataMessage?.(this.peerId, msg)
        }
      } catch {
        // Ignore malformed data channel payloads
      }
    }
  }

  sendData(payload) {
    if (this.dc && this.dc.readyState === 'open') {
      try {
        this.dc.send(JSON.stringify(payload))
        return true
      } catch {
        return false
      }
    }
    return false
  }

  applyRemoteMeta(meta) {
    this.remoteMeta = { ...this.remoteMeta, ...meta }
    this.onPeerState?.(this.peerId, this.remoteMeta)
    this._emitClassifiedStreams()
  }

  _emitClassifiedStreams() {
    let camStream = null
    let shareStream = null

    if (this.remoteMeta.camStreamId && this.remoteStreams.has(this.remoteMeta.camStreamId)) {
      camStream = this.remoteStreams.get(this.remoteMeta.camStreamId)
    }
    if (this.remoteMeta.shareStreamId && this.remoteStreams.has(this.remoteMeta.shareStreamId)) {
      shareStream = this.remoteStreams.get(this.remoteMeta.shareStreamId)
    }

    // Fallback classification if metadata hasn't arrived yet
    for (const [id, stream] of this.remoteStreams.entries()) {
      const liveTracks = stream.getTracks().filter((t) => t.readyState === 'live')
      if (liveTracks.length === 0) continue
      if (id === this.remoteMeta.shareStreamId) continue
      if (id === this.remoteMeta.camStreamId) continue

      if (!camStream && id !== this.remoteMeta.shareStreamId) {
        camStream = stream
      } else if (!shareStream && id !== this.remoteMeta.camStreamId) {
        shareStream = stream
      }
    }

    // Only treat shareStream as active if partner says sharing OR it has live tracks
    const hasLiveShare =
      shareStream && shareStream.getTracks().some((t) => t.readyState === 'live')

    this.onStreamsChanged?.(this.peerId, {
      camStream,
      shareStream: this.remoteMeta.isSharing || hasLiveShare ? shareStream : null,
      meta: this.remoteMeta,
    })
  }

  async syncLocalTracks({ camStream, shareStream, shareMode }) {
    await this._syncStreamGroup(camStream, this.camSenders, 'cam')
    await this._syncStreamGroup(shareStream, this.shareSenders, shareMode || 'movie')
  }

  async _syncStreamGroup(stream, senderMap, mode) {
    const desiredTracks = stream ? stream.getTracks() : []
    const desiredIds = new Set(desiredTracks.map((t) => t.id))

    // Remove obsolete tracks
    for (const [trackId, sender] of senderMap.entries()) {
      if (!desiredIds.has(trackId)) {
        try {
          this.pc.removeTrack(sender)
        } catch {
          // Ignore if already removed
        }
        senderMap.delete(trackId)
      }
    }

    // Add new tracks
    for (const track of desiredTracks) {
      if (!senderMap.has(track.id)) {
        const sender = this.pc.addTrack(track, stream)
        senderMap.set(track.id, sender)
        if (track.kind === 'video' && sender.setParameters) {
          this._tuneVideoSender(sender, mode)
        }
      }
    }
  }

  async _tuneVideoSender(sender, mode) {
    try {
      const params = sender.getParameters()
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}]
      }
      if (mode === 'movie' || mode === 'screen') {
        params.encodings[0].maxBitrate = 4_500_000
        params.degradationPreference = 'maintain-framerate'
      } else if (mode === 'presentation') {
        params.encodings[0].maxBitrate = 2_500_000
        params.degradationPreference = 'maintain-resolution'
      } else {
        params.encodings[0].maxBitrate = 1_500_000
      }
      await sender.setParameters(params)
    } catch {
      // Some browsers restrict specific encoding fields
    }
  }

  async handleSignal(signal) {
    if (signal.type === 'description') {
      const description = signal.description
      const readyForOffer =
        !this.makingOffer &&
        (this.pc.signalingState === 'stable' || this.isSettingRemoteAnswerPending)
      const offerCollision = description.type === 'offer' && !readyForOffer

      this.ignoreOffer = !this.polite && offerCollision
      if (this.ignoreOffer) return

      this.isSettingRemoteAnswerPending = description.type === 'answer'
      try {
        await this.pc.setRemoteDescription(description)
        // Flush queued ICE candidates
        while (this.pendingCandidates.length > 0) {
          const cand = this.pendingCandidates.shift()
          await this.pc.addIceCandidate(cand).catch(() => {})
        }
        if (description.type === 'offer') {
          const answer = await this.pc.createAnswer()
          answer.sdp = enhanceOpusSdp(answer.sdp)
          await this.pc.setLocalDescription(answer)
          this.sendSignal(this.peerId, {
            type: 'description',
            description: this.pc.localDescription,
          })
        }
      } finally {
        this.isSettingRemoteAnswerPending = false
      }
    } else if (signal.type === 'ice-candidate') {
      try {
        if (this.pc.remoteDescription) {
          await this.pc.addIceCandidate(signal.candidate)
        } else {
          this.pendingCandidates.push(signal.candidate)
        }
      } catch (err) {
        if (!this.ignoreOffer) {
          console.warn('ICE candidate error:', err)
        }
      }
    }
  }

  close() {
    try {
      this.dc?.close()
    } catch {}
    try {
      this.pc.close()
    } catch {}
    this.remoteStreams.clear()
    this.camSenders.clear()
    this.shareSenders.clear()
  }
}
