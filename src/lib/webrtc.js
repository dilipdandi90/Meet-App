/**
 * WebRTC engine with Perfect Negotiation, separate Camera/Mic vs Screen/Movie streams,
 * HD 1080p screen-share bitrate/resolution tuning, device audio toggling, and DataChannel messaging.
 */

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
]

/**
 * Tune SDP for stereo Opus audio and HD high-bitrate video (prevents 300kbps blurry start).
 */
export function enhanceMediaSdp(sdp) {
  if (!sdp) return sdp
  const lines = sdp.split('\r\n')
  const opusPayloads = new Set()
  const videoCodecPayloads = new Set()
  let inVideoSection = false

  for (const line of lines) {
    if (line.startsWith('m=')) {
      inVideoSection = line.startsWith('m=video')
    }
    const opusMatch = line.match(/^a=rtpmap:(\d+)\s+opus\/48000/i)
    if (opusMatch) opusPayloads.add(opusMatch[1])

    if (inVideoSection) {
      const vidMatch = line.match(/^a=rtpmap:(\d+)\s+(VP9|H264|AV1|VP8)\/90000/i)
      if (vidMatch) videoCodecPayloads.add(vidMatch[1])
    }
  }

  const addFmtpParam = (params, key, val) => {
    const re = new RegExp(`(?:^|;)${key}=[^;]*`)
    if (re.test(params)) {
      return params.replace(re, (m) => (m.startsWith(';') ? `;${key}=${val}` : `${key}=${val}`))
    }
    return params ? `${params};${key}=${val}` : `${key}=${val}`
  }

  const out = []
  let videoSection = false
  let sawVideoBandwidth = false

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i]

    if (line.startsWith('m=')) {
      videoSection = line.startsWith('m=video')
      sawVideoBandwidth = false
      out.push(line)
      if (videoSection) {
        const nextLine = lines[i + 1] || ''
        if (!nextLine.startsWith('b=AS:')) {
          out.push('b=AS:2500')
          sawVideoBandwidth = true
        }
      }
      continue
    }

    if (videoSection && line.startsWith('b=AS:')) {
      if (!sawVideoBandwidth) {
        out.push('b=AS:2500')
        sawVideoBandwidth = true
      }
      continue
    }

    const fmtpMatch = line.match(/^a=fmtp:(\d+)\s+(.*)$/)
    if (fmtpMatch) {
      const pt = fmtpMatch[1]
      let params = fmtpMatch[2]
      if (opusPayloads.has(pt)) {
        params = addFmtpParam(params, 'stereo', '1')
        params = addFmtpParam(params, 'sprop-stereo', '1')
        params = addFmtpParam(params, 'maxaveragebitrate', '128000')
        line = `a=fmtp:${pt} ${params}`
      } else if (videoCodecPayloads.has(pt)) {
        params = addFmtpParam(params, 'x-google-min-bitrate', '450')
        params = addFmtpParam(params, 'x-google-start-bitrate', '1200')
        params = addFmtpParam(params, 'x-google-max-bitrate', '2500')
        line = `a=fmtp:${pt} ${params}`
      }
    }

    out.push(line)
  }

  return out.join('\r\n')
}

/**
 * Creates a live RMS audio level reader (0..1) for a MediaStream containing audio tracks.
 */
export function createAudioMeter(stream, onLevel) {
  if (!stream || stream.getAudioTracks().length === 0) {
    onLevel(0)
    return () => {}
  }

  const AudioCtx = window.AudioContext || window.webkitAudioContext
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
 * Capture screen/tab/window in crisp 1080p HD with optional system/device audio.
 */
export async function captureScreenStream({ includeDeviceAudio = true, shareMode = 'movie' }) {
  if (!navigator.mediaDevices?.getDisplayMedia) {
    throw new Error('Screen sharing is unavailable on this device or browser.')
  }

  const targetFps = shareMode === 'presentation' ? 15 : 30
  const videoConstraints = {
    width: { ideal: 1920, max: 1920 },
    height: { ideal: 1080, max: 1080 },
    frameRate: { ideal: shareMode === 'movie' ? 24 : targetFps, max: targetFps },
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
  if (videoTrack) {
    // 'detail' / 'text' instructs Chromium's encoder to preserve sharp HD pixels instead of blurring
    if ('contentHint' in videoTrack) {
      videoTrack.contentHint = shareMode === 'presentation' ? 'text' : 'detail'
    }
    videoTrack
      .applyConstraints({
        width: { ideal: 1920 },
        height: { ideal: 1080 },
        frameRate: { ideal: shareMode === 'movie' ? 24 : targetFps, max: targetFps },
      })
      .catch(() => {})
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

    this.polite = localPeerId < peerId
    this.makingOffer = false
    this.ignoreOffer = false
    this.isSettingRemoteAnswerPending = false
    this.pendingCandidates = []

    this.camSenders = new Map()
    this.shareSenders = new Map()
    this.shareMode = 'movie'

    this.remoteStreams = new Map()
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
        offer.sdp = enhanceMediaSdp(offer.sdp)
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
      if (this.pc.connectionState === 'connected') {
        this._reapplyAllSenderTuning()
      }
    }

    this.pc.oniceconnectionstatechange = () => {
      if (this.pc.iceConnectionState === 'failed') {
        this.pc.restartIce?.()
      }
    }

    this.pc.ontrack = (event) => {
      const stream = event.streams?.[0]
      if (!stream) return
      // Small jitter buffer smooths network micro-hiccups without freezing
      try {
        if (event.receiver && 'jitterBufferTarget' in event.receiver) {
          event.receiver.jitterBufferTarget = 120
        }
      } catch {}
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
        // Ignore malformed payloads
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

    const hasLiveShare =
      shareStream && shareStream.getTracks().some((t) => t.readyState === 'live')

    this.onStreamsChanged?.(this.peerId, {
      camStream,
      shareStream: this.remoteMeta.isSharing || hasLiveShare ? shareStream : null,
      meta: this.remoteMeta,
    })
  }

  async syncLocalTracks({ camStream, shareStream, shareMode }) {
    this.shareMode = shareMode || 'movie'
    await this._syncStreamGroup(camStream, this.camSenders, 'cam')
    await this._syncStreamGroup(shareStream, this.shareSenders, this.shareMode)
  }

  async _syncStreamGroup(stream, senderMap, mode) {
    const desiredTracks = stream ? stream.getTracks() : []
    const desiredIds = new Set(desiredTracks.map((t) => t.id))

    for (const [trackId, sender] of senderMap.entries()) {
      if (!desiredIds.has(trackId)) {
        try {
          this.pc.removeTrack(sender)
        } catch {
          // Ignore
        }
        senderMap.delete(trackId)
      }
    }

    for (const track of desiredTracks) {
      if (!senderMap.has(track.id)) {
        const sender = this.pc.addTrack(track, stream)
        senderMap.set(track.id, sender)
        if (track.kind === 'video') {
          this._preferHdCodecsForSender(sender)
          this._tuneVideoSender(sender, mode)
        }
      }
    }
  }

  _preferHdCodecsForSender(sender) {
    try {
      const caps = RTCRtpSender.getCapabilities?.('video')
      if (!caps?.codecs?.length) return
      const transceiver = this.pc.getTransceivers().find((t) => t.sender === sender)
      if (!transceiver?.setCodecPreferences) return

      const priority = (mime) => {
        const m = mime.toLowerCase()
        if (m === 'video/vp9') return 0
        if (m === 'video/h264') return 1
        if (m === 'video/av1') return 2
        if (m === 'video/vp8') return 4
        return 3
      }
      const sorted = [...caps.codecs].sort((a, b) => priority(a.mimeType) - priority(b.mimeType))
      transceiver.setCodecPreferences(sorted)
    } catch {
      // Optional browser API
    }
  }

  _reapplyAllSenderTuning() {
    for (const sender of this.shareSenders.values()) {
      if (sender.track?.kind === 'video') {
        this._tuneVideoSender(sender, this.shareMode)
      }
    }
    for (const sender of this.camSenders.values()) {
      if (sender.track?.kind === 'video') {
        this._tuneVideoSender(sender, 'cam')
      }
    }
  }

  async _tuneVideoSender(sender, mode) {
    try {
      const params = sender.getParameters()
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}]
      }
      if (mode === 'presentation') {
        params.encodings[0].maxBitrate = 1_400_000
        params.encodings[0].maxFramerate = 15
        params.encodings[0].scaleResolutionDownBy = 1.0
        params.encodings[0].priority = 'high'
        params.degradationPreference = 'maintain-resolution'
      } else if (mode !== 'cam') {
        params.encodings[0].maxBitrate = 2_200_000
        params.encodings[0].maxFramerate = 30
        params.encodings[0].scaleResolutionDownBy = 1.0
        params.encodings[0].priority = 'high'
        params.encodings[0].networkPriority = 'high'
        params.degradationPreference = 'maintain-resolution'
      } else {
        params.encodings[0].maxBitrate = 700_000
        params.encodings[0].maxFramerate = 24
        params.degradationPreference = 'balanced'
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
        while (this.pendingCandidates.length > 0) {
          const cand = this.pendingCandidates.shift()
          await this.pc.addIceCandidate(cand).catch(() => {})
        }
        if (description.type === 'offer') {
          const answer = await this.pc.createAnswer()
          answer.sdp = enhanceMediaSdp(answer.sdp)
          await this.pc.setLocalDescription(answer)
          this.sendSignal(this.peerId, {
            type: 'description',
            description: this.pc.localDescription,
          })
        }
        this._reapplyAllSenderTuning()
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
