import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import Lobby from './components/Lobby'
import RoomView from './components/RoomView'
import WorkDecoyOverlay from './components/WorkDecoyOverlay'
import { SPRINGS } from './lib/springs'
import {
  buildInviteUrl,
  isLoopbackHost,
  maskAddressBarUrl,
  parseInviteFromLocation,
  randomToken,
  sha256Hex,
} from './lib/crypto'
import { applyTabDisguise, STEALTH_PRESETS } from './lib/stealth'
import { createSignalingConnection } from './lib/signalingClient'
import {
  captureScreenStream,
  createAudioMeter,
  PeerSession,
} from './lib/webrtc'

const SESSION_ROOM_KEY = 'velvet_active_room'
const SESSION_CLIENT_KEY = 'velvet_client_id'
const THEME_STORAGE_KEY = 'velvet_theme'

function loadSavedTheme() {
  try {
    return localStorage.getItem(THEME_STORAGE_KEY) === 'dark' ? 'dark' : 'light'
  } catch {
    return 'light'
  }
}
const HEADPHONE_DEVICE_RE =
  /headphone|headset|earphone|earbud|airpods|buds|bluetooth|wireless|hands-free|beats|bose|sony|jbl|sennheiser/i
const HANDS_FREE_RE = /hands-free|ag audio/i

const supportsSinkSelection =
  typeof HTMLMediaElement !== 'undefined' &&
  typeof HTMLMediaElement.prototype.setSinkId === 'function'

function normalizeMediaDevices(devices, kind, fallbackPrefix) {
  const seen = new Set()
  const list = []
  let unnamedIdx = 1
  for (const d of devices) {
    if (d.kind !== kind || !d.deviceId || seen.has(d.deviceId)) continue
    seen.add(d.deviceId)
    const label =
      d.label?.trim() ||
      (d.deviceId === 'default'
        ? 'System default'
        : d.deviceId === 'communications'
          ? 'Communications default'
          : `${fallbackPrefix} ${unnamedIdx++}`)
    list.push({ deviceId: d.deviceId, label })
  }
  return list
}

function getOrCreateClientId() {
  try {
    let id = sessionStorage.getItem(SESSION_CLIENT_KEY)
    if (!id) {
      id = randomToken(16)
      sessionStorage.setItem(SESSION_CLIENT_KEY, id)
    }
    return id
  } catch {
    return randomToken(16)
  }
}

function loadSavedRoom() {
  try {
    const raw = sessionStorage.getItem(SESSION_ROOM_KEY)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function saveActiveRoom(data) {
  try {
    if (data) {
      sessionStorage.setItem(SESSION_ROOM_KEY, JSON.stringify(data))
    } else {
      sessionStorage.removeItem(SESSION_ROOM_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

function formatClock(date = new Date()) {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function playKnockChime() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext
  if (!AudioCtx) return
  try {
    const ctx = new AudioCtx()
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {})
    }
    const now = ctx.currentTime
    const notes = [
      { freq: 587.33, start: 0, dur: 0.2 }, // D5
      { freq: 880, start: 0.13, dur: 0.34 }, // A5
    ]
    for (const n of notes) {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(n.freq, now + n.start)
      gain.gain.setValueAtTime(0.001, now + n.start)
      gain.gain.linearRampToValueAtTime(0.14, now + n.start + 0.015)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(now + n.start)
      osc.stop(now + n.start + n.dur + 0.02)
    }
    setTimeout(() => {
      if (ctx.state !== 'closed') ctx.close().catch(() => {})
    }, 700)
  } catch {
    // Ignore autoplay restrictions
  }
}

export default function App() {
  const initialRoomId = useMemo(() => parseInviteFromLocation(), [])
  const hasInviteLink = Boolean(initialRoomId)
  const savedRoom = useMemo(() => loadSavedRoom(), [])

  // App phase: 'lobby' | 'waiting' | 'room'
  const [phase, setPhase] = useState('lobby')
  const [theme, setTheme] = useState(loadSavedTheme)
  const [displayName, setDisplayName] = useState(() => savedRoom?.displayName || '')
  const [roomId, setRoomId] = useState(() => initialRoomId || savedRoom?.roomId || '')
  const [roomMode, setRoomMode] = useState(() => savedRoom?.roomMode || 'couple')
  const [lockOnCreate, setLockOnCreate] = useState(() =>
    savedRoom ? Boolean(savedRoom.lockOnCreate) : true,
  )
  const [roomLocked, setRoomLocked] = useState(true)
  const [isHost, setIsHost] = useState(false)
  const [joinError, setJoinError] = useState('')
  const [isJoining, setIsJoining] = useState(false)

  // Network / share origin (never defaults to localhost when a LAN IP is available)
  const [lanIps, setLanIps] = useState([])

  // Stealth settings
  const [stealthPreset, setStealthPreset] = useState('sheets')
  const [customTabTitle, setCustomTabTitle] = useState('')
  const [maskUrl, setMaskUrl] = useState(true)
  const [autoMuteOnDecoy, setAutoMuteOnDecoy] = useState(true)
  const [decoyActive, setDecoyActive] = useState(false)
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false)

  // Pre-join media toggles
  const [preMicOn, setPreMicOn] = useState(true)
  const [preCamOn, setPreCamOn] = useState(false)
  const [mediaError, setMediaError] = useState('')

  // Live room media state
  const [localCamStream, setLocalCamStream] = useState(null)
  const [localShareStream, setLocalShareStream] = useState(null)
  const [localShareSource, setLocalShareSource] = useState('none') // 'none' | 'screen' | 'file'
  const [shareMode, setShareMode] = useState('movie')
  const [includeDeviceAudio, setIncludeDeviceAudio] = useState(true)
  const [deviceAudioEnabled, setDeviceAudioEnabled] = useState(true)
  const [shareHasAudio, setShareHasAudio] = useState(false)
  const [deviceAudioLevel, setDeviceAudioLevel] = useState(0)
  const [micEnabled, setMicEnabled] = useState(true)
  const [camEnabled, setCamEnabled] = useState(false)
  const [shareError, setShareError] = useState('')

  // Decoy & headphone safety silence state (device loudness is controlled by system volume)
  const [movieMuted, setMovieMuted] = useState(false)
  const [audioOutputs, setAudioOutputs] = useState([])
  const [audioInputs, setAudioInputs] = useState([])
  const [selectedOutputId, setSelectedOutputId] = useState('default')
  const [selectedInputId, setSelectedInputId] = useState('default')
  const [autoMuteOnUnplug, setAutoMuteOnUnplug] = useState(true)
  const [safetyMuted, setSafetyMuted] = useState(false)
  const [audioNotice, setAudioNotice] = useState('')

  // Local movie file state
  const [localMovieState, setLocalMovieState] = useState({
    paused: true,
    currentTime: 0,
    duration: 0,
  })

  // Room peers, knocks, chat & reactions
  const [peers, setPeers] = useState({})
  const [knocks, setKnocks] = useState([])
  const [messages, setMessages] = useState([])
  const [chatOpen, setChatOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(0)
  const [floatingReactions, setFloatingReactions] = useState([])
  const [callSeconds, setCallSeconds] = useState(0)

  // Refs for mutable async callbacks & reconnection
  const clientIdRef = useRef(getOrCreateClientId())
  const wsRef = useRef(null)
  const localPeerIdRef = useRef('')
  const sessionsRef = useRef(new Map())
  const localCamStreamRef = useRef(null)
  const localShareStreamRef = useRef(null)
  const audioMeterStopRef = useRef(null)
  const movieSourceRef = useRef(null)
  const movieObjectUrlRef = useRef('')
  const lastEscRef = useRef(0)
  const preDecoyMutedRef = useRef(false)
  const intentionalLeaveRef = useRef(false)
  const reconnectTimerRef = useRef(null)
  const reconnectAttemptRef = useRef(0)
  const activeJoinParamsRef = useRef(null)
  const phaseRef = useRef(phase)
  const chatOpenRef = useRef(chatOpen)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme)
    } catch {
      // Ignore storage failures
    }
  }, [theme])

  const handleToggleTheme = useCallback(() => {
    setTheme((t) => (t === 'dark' ? 'light' : 'dark'))
  }, [])
  const connectSignalingRef = useRef(null)
  const knownHeadphoneKeysRef = useRef(new Set())
  const safetyAutoMutedRef = useRef(false)
  const autoMuteOnUnplugRef = useRef(autoMuteOnUnplug)
  const localShareSourceRef = useRef(localShareSource)
  const selectedInputIdRef = useRef(selectedInputId)
  const selectedOutputIdRef = useRef(selectedOutputId)

  useEffect(() => {
    phaseRef.current = phase
  }, [phase])

  useEffect(() => {
    chatOpenRef.current = chatOpen
  }, [chatOpen])

  useEffect(() => {
    autoMuteOnUnplugRef.current = autoMuteOnUnplug
  }, [autoMuteOnUnplug])

  useEffect(() => {
    localShareSourceRef.current = localShareSource
  }, [localShareSource])

  useEffect(() => {
    selectedInputIdRef.current = selectedInputId
  }, [selectedInputId])

  useEffect(() => {
    selectedOutputIdRef.current = selectedOutputId
  }, [selectedOutputId])

  // Fetch machine LAN IPs so invite links never fall back to localhost
  useEffect(() => {
    let cancelled = false
    fetch('/api/host-info')
      .then((r) => (r.ok ? r.json() : null))
      .then((info) => {
        if (!cancelled && info?.lanIps?.length) {
          setLanIps(info.lanIps)
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const resolvedShareOrigin = useMemo(() => {
    if (!isLoopbackHost(window.location.hostname)) {
      return window.location.origin
    }
    if (lanIps.length > 0) {
      const port = window.location.port ? `:${window.location.port}` : ''
      return `${window.location.protocol}//${lanIps[0]}${port}`
    }
    return ''
  }, [lanIps])

  useEffect(() => {
    applyTabDisguise(stealthPreset, customTabTitle)
  }, [stealthPreset, customTabTitle])

  useEffect(() => {
    if (phase !== 'room') return
    const id = setInterval(() => setCallSeconds((s) => s + 1), 1000)
    return () => clearInterval(id)
  }, [phase])

  const buildLocalMeta = useCallback(
    (overrides = {}) => ({
      camStreamId: localCamStreamRef.current?.id || null,
      shareStreamId: localShareStreamRef.current?.id || null,
      shareMode,
      micEnabled,
      camEnabled,
      isSharing: Boolean(localShareStreamRef.current),
      deviceAudioEnabled,
      deviceAudioAvailable: shareHasAudio,
      ...overrides,
    }),
    [shareMode, micEnabled, camEnabled, deviceAudioEnabled, shareHasAudio],
  )

  const broadcastMeta = useCallback(
    (overrides = {}) => {
      const meta = buildLocalMeta(overrides)
      for (const session of sessionsRef.current.values()) {
        session.sendData({ type: 'peer-meta', meta })
      }
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(JSON.stringify({ type: 'peer-state', meta }))
      }
    },
    [buildLocalMeta],
  )

  const syncAllPeers = useCallback(
    async (metaOverrides = {}) => {
      const camStream = localCamStreamRef.current
      const shareStream = localShareStreamRef.current
      for (const session of sessionsRef.current.values()) {
        await session.syncLocalTracks({ camStream, shareStream, shareMode })
      }
      broadcastMeta(metaOverrides)
    },
    [broadcastMeta, shareMode],
  )

  const refreshAudioDevices = useCallback(async (fromDeviceChange = false) => {
    if (!navigator.mediaDevices?.enumerateDevices) return
    try {
      const devices = await navigator.mediaDevices.enumerateDevices()
      const outputs = normalizeMediaDevices(devices, 'audiooutput', 'Speaker')
      const inputs = normalizeMediaDevices(devices, 'audioinput', 'Microphone')
      setAudioOutputs(outputs)
      setAudioInputs(inputs)

      const currentHpKeys = new Set(
        devices
          .filter(
            (d) =>
              (d.kind === 'audiooutput' || d.kind === 'audioinput') &&
              d.deviceId &&
              HEADPHONE_DEVICE_RE.test(d.label || ''),
          )
          .map((d) => `${d.kind}:${d.deviceId}:${d.label}`),
      )

      const prevHpKeys = knownHeadphoneKeysRef.current
      knownHeadphoneKeysRef.current = currentHpKeys

      const removedHp = [...prevHpKeys].some((k) => !currentHpKeys.has(k))
      const addedHeadphoneOutput = outputs.find(
        (d) =>
          d.deviceId !== 'default' &&
          d.deviceId !== 'communications' &&
          HEADPHONE_DEVICE_RE.test(d.label) &&
          !HANDS_FREE_RE.test(d.label) &&
          !prevHpKeys.has(`audiooutput:${d.deviceId}:${d.label}`),
      )

      if (selectedOutputIdRef.current !== 'default' && !outputs.some((o) => o.deviceId === selectedOutputIdRef.current)) {
        setSelectedOutputId('default')
      }
      if (selectedInputIdRef.current !== 'default' && !inputs.some((i) => i.deviceId === selectedInputIdRef.current)) {
        setSelectedInputId('default')
      }

      if (fromDeviceChange) {
        if (removedHp && currentHpKeys.size === 0 && phaseRef.current === 'room' && autoMuteOnUnplugRef.current) {
          safetyAutoMutedRef.current = true
          setSafetyMuted(true)
          if (localShareSourceRef.current === 'file' && movieSourceRef.current) {
            movieSourceRef.current.pause()
          }
          setAudioNotice('Headphones disconnected — sound muted')
        } else if (currentHpKeys.size > 0) {
          if (supportsSinkSelection && addedHeadphoneOutput) {
            setSelectedOutputId(addedHeadphoneOutput.deviceId)
          }
          if (safetyAutoMutedRef.current) {
            safetyAutoMutedRef.current = false
            setSafetyMuted(false)
            setAudioNotice('Headphones connected')
          } else if (addedHeadphoneOutput && phaseRef.current === 'room') {
            setAudioNotice(`Switched audio to ${addedHeadphoneOutput.label}`)
          }
        }
      }
    } catch {
      // Ignore device enumeration errors on restricted origins
    }
  }, [])

  useEffect(() => {
    const timer = setTimeout(() => {
      refreshAudioDevices(false)
    }, 0)
    const md = navigator.mediaDevices
    const onChange = () => {
      refreshAudioDevices(true)
    }
    md?.addEventListener?.('devicechange', onChange)
    return () => {
      clearTimeout(timer)
      md?.removeEventListener?.('devicechange', onChange)
    }
  }, [refreshAudioDevices])

  const ensureMediaTracks = useCallback(async ({ wantAudio, wantVideo }) => {
    let stream = localCamStreamRef.current
    if (!stream) {
      stream = new MediaStream()
      localCamStreamRef.current = stream
      setLocalCamStream(stream)
    }

    const needAudio = wantAudio && stream.getAudioTracks().length === 0
    const needVideo = wantVideo && stream.getVideoTracks().length === 0

    if (needAudio || needVideo) {
      if (!navigator.mediaDevices?.getUserMedia) {
        setMediaError('Watch-only mode')
        return false
      }
      try {
        const audioConstraint = needAudio
          ? {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
              ...(selectedInputIdRef.current && selectedInputIdRef.current !== 'default'
                ? { deviceId: { exact: selectedInputIdRef.current } }
                : {}),
            }
          : false
        const captured = await navigator.mediaDevices.getUserMedia({
          audio: audioConstraint,
          video: needVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false,
        })
        for (const track of captured.getTracks()) {
          stream.addTrack(track)
        }
        setMediaError('')
        setLocalCamStream(new MediaStream(stream.getTracks()))
        localCamStreamRef.current = stream
        refreshAudioDevices(false)
      } catch (err) {
        setMediaError(
          err?.name === 'NotAllowedError'
            ? 'Permission needed for mic/camera'
            : 'No mic or camera found',
        )
        return false
      }
    } else {
      setMediaError('')
    }

    for (const t of stream.getAudioTracks()) {
      t.enabled = wantAudio
    }
    if (!wantVideo) {
      for (const t of stream.getVideoTracks()) {
        t.stop()
        stream.removeTrack(t)
      }
      setLocalCamStream(new MediaStream(stream.getTracks()))
    } else {
      for (const t of stream.getVideoTracks()) {
        t.enabled = true
      }
    }

    return true
  }, [refreshAudioDevices])

  useEffect(() => {
    let cancelled = false
    const initPreview = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setPreMicOn(false)
          setMicEnabled(false)
        }
        return
      }
      try {
        const captured = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
          video: false,
        })
        if (cancelled) {
          for (const t of captured.getTracks()) t.stop()
          return
        }
        localCamStreamRef.current = captured
        setLocalCamStream(captured)
      } catch {
        if (!cancelled) {
          setPreMicOn(false)
          setMicEnabled(false)
        }
      }
    }
    initPreview()
    return () => {
      cancelled = true
    }
  }, [])

  const handleTogglePreMic = async () => {
    const next = !preMicOn
    const ok = await ensureMediaTracks({ wantAudio: next, wantVideo: preCamOn })
    if (next && !ok) {
      setPreMicOn(false)
      setMicEnabled(false)
      return
    }
    setPreMicOn(next)
    setMicEnabled(next)
  }

  const handleTogglePreCam = async () => {
    const next = !preCamOn
    const ok = await ensureMediaTracks({ wantAudio: preMicOn, wantVideo: next })
    if (next && !ok) {
      setPreCamOn(false)
      setCamEnabled(false)
      return
    }
    setPreCamOn(next)
    setCamEnabled(next)
  }

  const spawnFloatingReaction = useCallback((emoji) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const left = 18 + Math.random() * 64
    const sway = (Math.random() - 0.5) * 32
    setFloatingReactions((prev) => [...prev, { id, emoji, left, sway }])
    setTimeout(() => {
      setFloatingReactions((prev) => prev.filter((r) => r.id !== id))
    }, 2600)
  }, [])

  const stopSharing = useCallback(async () => {
    if (audioMeterStopRef.current) {
      audioMeterStopRef.current()
      audioMeterStopRef.current = null
    }
    setDeviceAudioLevel(0)

    if (localShareStreamRef.current) {
      for (const t of localShareStreamRef.current.getTracks()) {
        t.stop()
      }
      localShareStreamRef.current = null
    }

    if (movieSourceRef.current) {
      movieSourceRef.current.pause()
      movieSourceRef.current.removeAttribute('src')
      movieSourceRef.current.load()
    }
    if (movieObjectUrlRef.current) {
      URL.revokeObjectURL(movieObjectUrlRef.current)
      movieObjectUrlRef.current = ''
    }

    setLocalShareStream(null)
    setLocalShareSource('none')
    setShareHasAudio(false)
    setLocalMovieState({ paused: true, currentTime: 0, duration: 0 })

    await syncAllPeers({
      shareStreamId: null,
      isSharing: false,
      deviceAudioAvailable: false,
    })
  }, [syncAllPeers])

  const handleStartScreenShare = useCallback(
    async (mode = shareMode, withAudio = includeDeviceAudio) => {
      setShareError('')
      try {
        const stream = await captureScreenStream({
          includeDeviceAudio: withAudio,
          shareMode: mode,
        })

        if (localShareStreamRef.current) {
          for (const t of localShareStreamRef.current.getTracks()) t.stop()
        }
        if (audioMeterStopRef.current) {
          audioMeterStopRef.current()
          audioMeterStopRef.current = null
        }
        if (movieSourceRef.current) {
          movieSourceRef.current.pause()
        }

        const audioTracks = stream.getAudioTracks()
        const hasAudio = audioTracks.length > 0
        for (const t of audioTracks) {
          t.enabled = withAudio
        }

        const videoTrack = stream.getVideoTracks()[0]
        if (videoTrack) {
          videoTrack.onended = () => {
            stopSharing()
          }
        }

        localShareStreamRef.current = stream
        setLocalShareStream(stream)
        setLocalShareSource('screen')
        setShareMode(mode)
        setShareHasAudio(hasAudio)
        setDeviceAudioEnabled(hasAudio && withAudio)

        if (hasAudio) {
          audioMeterStopRef.current = createAudioMeter(stream, setDeviceAudioLevel)
        } else {
          setDeviceAudioLevel(0)
          if (withAudio) {
            setShareError(
              'Screen shared without system sound — in your browser picker, choose a Tab or Entire Screen and tick "Share system audio".',
            )
          }
        }

        await syncAllPeers({
          shareStreamId: stream.id,
          shareMode: mode,
          isSharing: true,
          deviceAudioEnabled: hasAudio && withAudio,
          deviceAudioAvailable: hasAudio,
        })
      } catch (err) {
        if (err?.name !== 'NotAllowedError') {
          setShareError(err?.message || 'Unable to start screen share.')
        }
      }
    },
    [includeDeviceAudio, shareMode, stopSharing, syncAllPeers],
  )

  const handleSelectLocalMovieFile = useCallback(
    async (file) => {
      setShareError('')
      const videoEl = movieSourceRef.current
      if (!videoEl) return

      try {
        await stopSharing()

        const url = URL.createObjectURL(file)
        movieObjectUrlRef.current = url
        videoEl.src = url
        videoEl.volume = movieMuted ? 0 : 1
        await videoEl.play()

        const captureFn = videoEl.captureStream || videoEl.mozCaptureStream
        if (!captureFn) {
          throw new Error('This browser does not support local video streaming.')
        }
        const stream = captureFn.call(videoEl)
        const hasAudio = stream.getAudioTracks().length > 0

        localShareStreamRef.current = stream
        setLocalShareStream(stream)
        setLocalShareSource('file')
        setShareMode('movie')
        setShareHasAudio(hasAudio)
        setDeviceAudioEnabled(hasAudio)

        if (hasAudio) {
          audioMeterStopRef.current = createAudioMeter(stream, setDeviceAudioLevel)
        }

        await syncAllPeers({
          shareStreamId: stream.id,
          shareMode: 'movie',
          isSharing: true,
          deviceAudioEnabled: hasAudio,
          deviceAudioAvailable: hasAudio,
        })
      } catch (err) {
        setShareError(err?.message || 'Could not stream this movie file.')
      }
    },
    [movieMuted, stopSharing, syncAllPeers],
  )

  const handleToggleDeviceAudio = useCallback(() => {
    const stream = localShareStreamRef.current
    if (!stream) {
      setIncludeDeviceAudio((v) => !v)
      return
    }

    const audioTracks = stream.getAudioTracks()
    if (audioTracks.length === 0) {
      if (localShareSource === 'screen') {
        handleStartScreenShare(shareMode, true)
      }
      return
    }

    const next = !deviceAudioEnabled
    for (const t of audioTracks) {
      t.enabled = next
    }
    setDeviceAudioEnabled(next)
    broadcastMeta({ deviceAudioEnabled: next })
  }, [
    broadcastMeta,
    deviceAudioEnabled,
    handleStartScreenShare,
    localShareSource,
    shareMode,
  ])

  const handleToggleMic = useCallback(async () => {
    const next = !micEnabled
    const ok = await ensureMediaTracks({ wantAudio: next, wantVideo: camEnabled })
    if (next && !ok) {
      setMicEnabled(false)
      return
    }
    setMicEnabled(next)
    await syncAllPeers({ micEnabled: next })
  }, [camEnabled, ensureMediaTracks, micEnabled, syncAllPeers])

  const handleToggleCam = useCallback(async () => {
    const next = !camEnabled
    const ok = await ensureMediaTracks({ wantAudio: micEnabled, wantVideo: next })
    if (next && !ok) {
      setCamEnabled(false)
      return
    }
    setCamEnabled(next)
    await syncAllPeers({ camEnabled: next })
  }, [camEnabled, ensureMediaTracks, micEnabled, syncAllPeers])

  const handleSelectOutputDevice = useCallback((deviceId) => {
    setSelectedOutputId(deviceId)
  }, [])

  const handleSelectInputDevice = useCallback(
    async (deviceId) => {
      setSelectedInputId(deviceId)
      selectedInputIdRef.current = deviceId
      const stream = localCamStreamRef.current
      if (!stream || (!micEnabled && stream.getAudioTracks().length === 0)) return
      if (!navigator.mediaDevices?.getUserMedia) return

      try {
        const captured = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            ...(deviceId && deviceId !== 'default' ? { deviceId: { exact: deviceId } } : {}),
          },
          video: false,
        })
        for (const oldTrack of stream.getAudioTracks()) {
          oldTrack.stop()
          stream.removeTrack(oldTrack)
        }
        for (const newTrack of captured.getAudioTracks()) {
          newTrack.enabled = micEnabled
          stream.addTrack(newTrack)
        }
        setLocalCamStream(new MediaStream(stream.getTracks()))
        localCamStreamRef.current = stream
        await syncAllPeers()
      } catch {
        setAudioNotice('Could not switch to that microphone')
      }
    },
    [micEnabled, syncAllPeers],
  )

  const handleUnmuteSafety = useCallback(() => {
    safetyAutoMutedRef.current = false
    setSafetyMuted(false)
    setAudioNotice('')
  }, [])

  useEffect(() => {
    if (movieSourceRef.current) {
      movieSourceRef.current.volume = movieMuted || safetyMuted ? 0 : 1
    }
  }, [movieMuted, safetyMuted])

  useEffect(() => {
    if (!audioNotice) return undefined
    const timer = setTimeout(() => {
      setAudioNotice('')
    }, 5000)
    return () => clearTimeout(timer)
  }, [audioNotice])

  const createPeerSession = useCallback(
    (peerInfo) => {
      if (sessionsRef.current.has(peerInfo.peerId)) return

      const session = new PeerSession({
        peerId: peerInfo.peerId,
        localPeerId: localPeerIdRef.current,
        displayName: peerInfo.displayName,
        sendSignal: (targetPeerId, signal) => {
          if (wsRef.current?.readyState === WebSocket.OPEN) {
            wsRef.current.send(
              JSON.stringify({ type: 'signal', targetPeerId, signal }),
            )
          }
        },
        onStreamsChanged: (pid, { camStream, shareStream, meta }) => {
          setPeers((prev) => {
            if (!prev[pid]) return prev
            return {
              ...prev,
              [pid]: {
                ...prev[pid],
                camStream,
                shareStream,
                meta: { ...prev[pid].meta, ...meta },
              },
            }
          })
        },
        onPeerState: (pid, meta) => {
          setPeers((prev) => {
            if (!prev[pid]) return prev
            return {
              ...prev,
              [pid]: { ...prev[pid], meta: { ...prev[pid].meta, ...meta } },
            }
          })
        },
        onConnectionState: (pid, connectionState) => {
          setPeers((prev) => {
            if (!prev[pid]) return prev
            return { ...prev, [pid]: { ...prev[pid], connectionState } }
          })
        },
        onDataMessage: (_pid, msg) => {
          if (msg.type === 'request-meta') {
            session.sendData({ type: 'peer-meta', meta: buildLocalMeta() })
          } else if (msg.type === 'chat') {
            setMessages((prev) => [
              ...prev,
              {
                id: `${Date.now()}-${Math.random()}`,
                sender: peerInfo.displayName || 'Partner',
                text: msg.text,
                time: formatClock(),
                isSelf: false,
              },
            ])
            if (!chatOpenRef.current) {
              setUnreadCount((c) => c + 1)
            }
          } else if (msg.type === 'reaction') {
            spawnFloatingReaction(msg.emoji)
          }
        },
      })

      sessionsRef.current.set(peerInfo.peerId, session)

      setPeers((prev) => ({
        ...prev,
        [peerInfo.peerId]: {
          peerId: peerInfo.peerId,
          displayName: peerInfo.displayName || 'Partner',
          meta: peerInfo.meta || {},
          camStream: null,
          shareStream: null,
          connectionState: 'connecting',
        },
      }))

      session.syncLocalTracks({
        camStream: localCamStreamRef.current,
        shareStream: localShareStreamRef.current,
        shareMode,
      })
    },
    [buildLocalMeta, shareMode, spawnFloatingReaction],
  )

  const teardownRoom = useCallback(
    (returnToLobby = true) => {
      intentionalLeaveRef.current = true
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current)
        reconnectTimerRef.current = null
      }
      activeJoinParamsRef.current = null
      saveActiveRoom(null)

      for (const session of sessionsRef.current.values()) {
        session.close()
      }
      sessionsRef.current.clear()

      if (wsRef.current) {
        try {
          if (wsRef.current.readyState === WebSocket.OPEN) {
            wsRef.current.send(JSON.stringify({ type: 'leave' }))
          }
          wsRef.current.close()
        } catch {}
        wsRef.current = null
      }

      stopSharing()
      setPeers({})
      setKnocks([])
      setMessages([])
      setUnreadCount(0)
      setCallSeconds(0)
      setDecoyActive(false)
      setLeaveConfirmOpen(false)
      safetyAutoMutedRef.current = false
      setSafetyMuted(false)
      setAudioNotice('')
      if (returnToLobby) {
        setPhase('lobby')
      }
    },
    [stopSharing],
  )

  const connectSignaling = useCallback(
    async ({ roomId: rId, isCreating = false, cleanName, rMode, rLock, isReconnect = false }) => {
      if (reconnectTimerRef.current) {
        clearTimeout(reconnectTimerRef.current)
        reconnectTimerRef.current = null
      }

      try {
        const keyHash = await sha256Hex(rId)
        const ws = await createSignalingConnection()
        if (intentionalLeaveRef.current) {
          ws.close()
          return
        }
        wsRef.current = ws

        ws.onopen = () => {
          reconnectAttemptRef.current = 0
          ws.send(
            JSON.stringify({
              type: 'join',
              roomId: rId,
              keyHash,
              clientId: clientIdRef.current,
              isCreating,
              isReconnect,
              displayName: cleanName,
              mode: rMode,
              locked: rLock,
              meta: buildLocalMeta(),
            }),
          )
        }

        ws.onmessage = (event) => {
          let msg
          try {
            msg = JSON.parse(event.data)
          } catch {
            return
          }

          if (msg.type === 'waiting-approval') {
            setIsJoining(false)
            setPhase('waiting')
            return
          }

          if (msg.type === 'joined') {
            setIsJoining(false)
            const peerIdChanged =
              localPeerIdRef.current && localPeerIdRef.current !== msg.peerId
            if (peerIdChanged) {
              for (const session of sessionsRef.current.values()) {
                session.close()
              }
              sessionsRef.current.clear()
              setPeers({})
            }
            localPeerIdRef.current = msg.peerId
            setIsHost(Boolean(msg.isHost))
            setRoomLocked(Boolean(msg.locked))
            setPhase('room')
            saveActiveRoom({
              roomId: rId,
              displayName: cleanName,
              isCreating,
              roomMode: rMode,
              lockOnCreate: rLock,
            })
            if (maskUrl && !isReconnect) maskAddressBarUrl()

            for (const p of msg.peers || []) {
              createPeerSession(p)
            }
            return
          }

          if (msg.type === 'peer-joined') {
            createPeerSession(msg)
            return
          }

          if (msg.type === 'signal') {
            const session = sessionsRef.current.get(msg.fromPeerId)
            session?.handleSignal(msg.signal)
            return
          }

          if (msg.type === 'peer-state') {
            const session = sessionsRef.current.get(msg.peerId)
            session?.applyRemoteMeta(msg.meta)
            return
          }

          if (msg.type === 'knock') {
            setKnocks((prev) => {
              if (prev.some((k) => k.peerId === msg.peerId)) return prev
              playKnockChime()
              return [...prev, { peerId: msg.peerId, displayName: msg.displayName }]
            })
            return
          }

          if (msg.type === 'knock-cancelled') {
            setKnocks((prev) => prev.filter((k) => k.peerId !== msg.peerId))
            return
          }

          if (msg.type === 'room-locked') {
            setRoomLocked(Boolean(msg.locked))
            return
          }

          if (msg.type === 'host-changed') {
            setIsHost(msg.hostPeerId === localPeerIdRef.current)
            return
          }

          if (msg.type === 'peer-left') {
            const session = sessionsRef.current.get(msg.peerId)
            if (session) {
              session.close()
              sessionsRef.current.delete(msg.peerId)
            }
            setPeers((prev) => {
              const next = { ...prev }
              delete next[msg.peerId]
              return next
            })
            return
          }

          if (msg.type === 'error') {
            setIsJoining(false)
            const fatalCodes = new Set(['REMOVED', 'DENIED', 'INVALID_KEY', 'ROOM_FULL', 'BAD_REQUEST'])
            if (fatalCodes.has(msg.code) || (msg.code === 'NOT_STARTED' && !isReconnect)) {
              setJoinError(msg.message || 'Unable to join room.')
              teardownRoom(true)
            }
          }
        }

        ws.onerror = () => {
          if (!isReconnect) {
            setIsJoining(false)
            setJoinError('Could not reach the room service. Please check your connection and try again.')
          }
        }

        ws.onclose = () => {
          if (wsRef.current === ws) {
            wsRef.current = null
          }
          setIsJoining(false)

          // Never exit the meet on background/app-switch drops; reconnect until user clicks Leave!
          if (
            !intentionalLeaveRef.current &&
            activeJoinParamsRef.current &&
            (phaseRef.current === 'room' || phaseRef.current === 'waiting')
          ) {
            const attempt = reconnectAttemptRef.current++
            const delay = Math.min(6000, 900 * Math.pow(1.6, attempt))
            reconnectTimerRef.current = setTimeout(() => {
              if (!intentionalLeaveRef.current && activeJoinParamsRef.current) {
                connectSignalingRef.current?.({
                  ...activeJoinParamsRef.current,
                  isReconnect: true,
                })
              }
            }, delay)
          }
        }
      } catch (err) {
        setIsJoining(false)
        if (!isReconnect) {
          setJoinError(err?.message || 'Failed to connect.')
        }
      }
    },
    [buildLocalMeta, createPeerSession, maskUrl, teardownRoom],
  )

  useEffect(() => {
    connectSignalingRef.current = connectSignaling
  }, [connectSignaling])

  const handleJoinRoom = useCallback(
    async ({ roomId: rId, isCreating = false }) => {
      if (!rId) {
        setJoinError('Please paste an invite link first.')
        return
      }
      setJoinError('')
      setIsJoining(true)
      intentionalLeaveRef.current = false

      const cleanName = displayName.trim() || 'Guest'
      setRoomId(rId)
      setMicEnabled(preMicOn)
      setCamEnabled(preCamOn)

      const params = {
        roomId: rId,
        isCreating,
        cleanName,
        rMode: roomMode,
        rLock: lockOnCreate,
      }
      activeJoinParamsRef.current = params
      await connectSignaling(params)
    },
    [connectSignaling, displayName, lockOnCreate, preCamOn, preMicOn, roomMode],
  )

  // Auto-restore room if mobile OS reloaded the tab while user switched apps
  useEffect(() => {
    if (savedRoom?.roomId && (!hasInviteLink || savedRoom.roomId === initialRoomId)) {
      intentionalLeaveRef.current = false
      const params = {
        roomId: savedRoom.roomId,
        isCreating: Boolean(savedRoom.isCreating),
        cleanName: savedRoom.displayName || 'Guest',
        rMode: savedRoom.roomMode || 'couple',
        rLock: Boolean(savedRoom.lockOnCreate),
      }
      activeJoinParamsRef.current = params
      const timer = setTimeout(() => {
        connectSignalingRef.current?.({ ...params, isReconnect: true })
      }, 0)
      return () => clearTimeout(timer)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Intercept phone/browser Back button while in a room and show confirmation popup
  useEffect(() => {
    if (phase !== 'room' && phase !== 'waiting') return

    try {
      if (!window.history.state?.velvetRoomGuard) {
        window.history.pushState({ velvetRoomGuard: true }, '')
      }
    } catch {}

    const onPopState = () => {
      if (intentionalLeaveRef.current) return
      try {
        window.history.pushState({ velvetRoomGuard: true }, '')
      } catch {}
      setLeaveConfirmOpen(true)
    }

    const onBeforeUnload = (e) => {
      if (intentionalLeaveRef.current || phaseRef.current !== 'room') return
      e.preventDefault()
      e.returnValue = ''
    }

    window.addEventListener('popstate', onPopState)
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => {
      window.removeEventListener('popstate', onPopState)
      window.removeEventListener('beforeunload', onBeforeUnload)
    }
  }, [phase])

  // Reconnect immediately & recover WebRTC when user returns from another app
  useEffect(() => {
    const resumeMeet = () => {
      if (document.visibilityState === 'hidden') return
      if (
        !intentionalLeaveRef.current &&
        activeJoinParamsRef.current &&
        (phaseRef.current === 'room' || phaseRef.current === 'waiting')
      ) {
        const ws = wsRef.current
        if (!ws || ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
          connectSignaling({ ...activeJoinParamsRef.current, isReconnect: true })
        } else if (ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify({ type: 'ping' }))
        }

        // Restart ICE if any WebRTC peer stalled while app was backgrounded
        for (const session of sessionsRef.current.values()) {
          const state = session.pc.iceConnectionState
          if (state === 'disconnected' || state === 'failed') {
            session.pc.restartIce?.()
          }
        }

        // Resume any media elements that mobile OS paused in background
        document.querySelectorAll('video, audio').forEach((el) => {
          if (el.srcObject && el.paused) {
            el.play?.().catch(() => {})
          }
        })
      }
    }

    document.addEventListener('visibilitychange', resumeMeet)
    window.addEventListener('online', resumeMeet)
    window.addEventListener('focus', resumeMeet)
    return () => {
      document.removeEventListener('visibilitychange', resumeMeet)
      window.removeEventListener('online', resumeMeet)
      window.removeEventListener('focus', resumeMeet)
    }
  }, [connectSignaling])

  const toggleDecoyMode = useCallback(() => {
    setDecoyActive((wasActive) => {
      const next = !wasActive
      if (next) {
        if (autoMuteOnDecoy) {
          preDecoyMutedRef.current = movieMuted
          setMovieMuted(true)
          if (localShareSource === 'file' && movieSourceRef.current) {
            movieSourceRef.current.pause()
          }
        }
      } else if (autoMuteOnDecoy && !preDecoyMutedRef.current) {
        setMovieMuted(false)
      }
      return next
    })
  }, [autoMuteOnDecoy, localShareSource, movieMuted])

  useEffect(() => {
    if (phase !== 'room') return

    const onKeyDown = (e) => {
      if (e.altKey && e.key.toLowerCase() === 'd') {
        e.preventDefault()
        toggleDecoyMode()
      } else if (e.altKey && e.key.toLowerCase() === 'm') {
        e.preventDefault()
        handleToggleMic()
      } else if (e.key === 'Escape') {
        const now = Date.now()
        if (now - lastEscRef.current < 420) {
          e.preventDefault()
          toggleDecoyMode()
          lastEscRef.current = 0
        } else {
          lastEscRef.current = now
        }
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [handleToggleMic, phase, toggleDecoyMode])

  useEffect(() => {
    const el = movieSourceRef.current
    if (!el) return
    el.volume = movieMuted ? 0 : 1
  }, [movieMuted])

  const handleMovieTimeUpdate = () => {
    const el = movieSourceRef.current
    if (!el) return
    setLocalMovieState({
      paused: el.paused,
      currentTime: el.currentTime || 0,
      duration: el.duration || 0,
    })
  }

  const handleToggleMoviePlay = () => {
    const el = movieSourceRef.current
    if (!el) return
    if (el.paused) {
      el.play().catch(() => {})
    } else {
      el.pause()
    }
  }

  const handleSeekMovie = (t) => {
    const el = movieSourceRef.current
    if (!el) return
    el.currentTime = t
  }

  const handleSendMessage = (text) => {
    setMessages((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random()}`,
        sender: displayName || 'You',
        text,
        time: formatClock(),
        isSelf: true,
      },
    ])
    for (const session of sessionsRef.current.values()) {
      session.sendData({ type: 'chat', text })
    }
  }

  const handleSendReaction = (emoji) => {
    spawnFloatingReaction(emoji)
    for (const session of sessionsRef.current.values()) {
      session.sendData({ type: 'reaction', emoji })
    }
  }

  const handleToggleRoomLock = () => {
    const next = !roomLocked
    setRoomLocked(next)
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'lock-room', locked: next }))
    }
  }

  const handleApproveKnock = (peerId) => {
    setKnocks((prev) => prev.filter((k) => k.peerId !== peerId))
    wsRef.current?.send(JSON.stringify({ type: 'approve-knock', targetPeerId: peerId }))
  }

  const handleDenyKnock = (peerId) => {
    setKnocks((prev) => prev.filter((k) => k.peerId !== peerId))
    wsRef.current?.send(JSON.stringify({ type: 'deny-knock', targetPeerId: peerId }))
  }

  const handleRemovePeer = (peerId) => {
    if (!isHost || !peerId) return
    wsRef.current?.send(JSON.stringify({ type: 'remove-peer', targetPeerId: peerId }))
    const session = sessionsRef.current.get(peerId)
    if (session) {
      session.close()
      sessionsRef.current.delete(peerId)
    }
    setPeers((prev) => {
      const next = { ...prev }
      delete next[peerId]
      return next
    })
  }

  const activeDecoyKind =
    STEALTH_PRESETS.find((p) => p.id === stealthPreset)?.decoyKind || 'spreadsheet'
  const inviteUrl = roomId && resolvedShareOrigin ? buildInviteUrl(roomId, resolvedShareOrigin) : ''

  return (
    <MotionConfig reducedMotion="user">
      <video
        ref={movieSourceRef}
        playsInline
        onTimeUpdate={handleMovieTimeUpdate}
        onLoadedMetadata={handleMovieTimeUpdate}
        onPlay={handleMovieTimeUpdate}
        onPause={handleMovieTimeUpdate}
        onEnded={stopSharing}
        style={{
          position: 'fixed',
          width: 2,
          height: 2,
          opacity: 0.001,
          pointerEvents: 'none',
          bottom: 0,
          right: 0,
        }}
      />

      <AnimatePresence mode="wait" initial={false}>
        {phase === 'lobby' && (
          <Lobby
            key="phase-lobby"
            hasInviteLink={hasInviteLink}
            initialRoomId={initialRoomId}
            displayName={displayName}
            setDisplayName={setDisplayName}
            roomMode={roomMode}
            setRoomMode={setRoomMode}
            lockOnCreate={lockOnCreate}
            setLockOnCreate={setLockOnCreate}
            stealthPreset={stealthPreset}
            setStealthPreset={setStealthPreset}
            customTabTitle={customTabTitle}
            setCustomTabTitle={setCustomTabTitle}
            maskUrl={maskUrl}
            setMaskUrl={setMaskUrl}
            autoMuteOnDecoy={autoMuteOnDecoy}
            setAutoMuteOnDecoy={setAutoMuteOnDecoy}
            preMicOn={preMicOn}
            preCamOn={preCamOn}
            previewStream={localCamStream}
            mediaError={mediaError}
            onTogglePreMic={handleTogglePreMic}
            onTogglePreCam={handleTogglePreCam}
            onJoinRoom={handleJoinRoom}
            joinError={joinError}
            isJoining={isJoining}
            theme={theme}
            onToggleTheme={handleToggleTheme}
          />
        )}

        {phase === 'waiting' && (
          <motion.div
            key="phase-waiting"
            className="waiting-approval-screen"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.18 }}
          >
            <motion.div
              className="waiting-approval-card"
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={SPRINGS.gentle}
            >
              <div className="waiting-spinner" />
              <h2>Asking to join...</h2>
              <p>
                You&apos;ll join the room as soon as the host admits{' '}
                <strong>{displayName}</strong>.
              </p>
              <motion.button
                type="button"
                className="secondary-btn"
                onClick={() => teardownRoom(true)}
                whileTap={{ scale: 0.96 }}
              >
                Cancel
              </motion.button>
            </motion.div>
          </motion.div>
        )}

        {phase === 'room' && (
          <RoomView
            key="phase-room"
            inviteUrl={inviteUrl}
            displayName={displayName}
            isHost={isHost}
            roomLocked={roomLocked}
            onToggleRoomLock={handleToggleRoomLock}
            knocks={knocks}
            onApproveKnock={handleApproveKnock}
            onDenyKnock={handleDenyKnock}
            onRemovePeer={handleRemovePeer}
            peers={peers}
            localCamStream={localCamStream}
            localShareStream={localShareStream}
            localShareSource={localShareSource}
            shareMode={shareMode}
            setShareMode={setShareMode}
            includeDeviceAudio={includeDeviceAudio}
            onToggleDeviceAudio={handleToggleDeviceAudio}
            deviceAudioEnabled={deviceAudioEnabled}
            shareHasAudio={shareHasAudio}
            deviceAudioLevel={deviceAudioLevel}
            micEnabled={micEnabled}
            camEnabled={camEnabled}
            onToggleMic={handleToggleMic}
            onToggleCam={handleToggleCam}
            onStartScreenShare={handleStartScreenShare}
            onStopSharing={stopSharing}
            onSelectLocalMovieFile={handleSelectLocalMovieFile}
            localMovieState={localMovieState}
            onToggleMoviePlay={handleToggleMoviePlay}
            onSeekMovie={handleSeekMovie}
            movieMuted={movieMuted}
            stealthPreset={stealthPreset}
            setStealthPreset={setStealthPreset}
            onActivateDecoy={toggleDecoyMode}
            onLeave={() => teardownRoom(true)}
            messages={messages}
            unreadCount={unreadCount}
            chatOpen={chatOpen}
            setChatOpen={(updater) => {
              setChatOpen((prev) => {
                const next = typeof updater === 'function' ? updater(prev) : updater
                if (next) setUnreadCount(0)
                return next
              })
            }}
            onSendMessage={handleSendMessage}
            onSendReaction={handleSendReaction}
            floatingReactions={floatingReactions}
            callSeconds={callSeconds}
            shareError={shareError}
            clearShareError={() => setShareError('')}
            supportsSinkSelection={supportsSinkSelection}
            audioOutputs={audioOutputs}
            audioInputs={audioInputs}
            selectedOutputId={selectedOutputId}
            onSelectOutput={handleSelectOutputDevice}
            selectedInputId={selectedInputId}
            onSelectInput={handleSelectInputDevice}
            autoMuteOnUnplug={autoMuteOnUnplug}
            onToggleAutoMuteOnUnplug={() => setAutoMuteOnUnplug((v) => !v)}
            safetyMuted={safetyMuted}
            onUnmuteSafety={handleUnmuteSafety}
            audioNotice={audioNotice}
            clearAudioNotice={() => setAudioNotice('')}
            theme={theme}
            onToggleTheme={handleToggleTheme}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {phase === 'room' && decoyActive && (
          <WorkDecoyOverlay
            key="work-decoy"
            decoyKind={activeDecoyKind}
            micEnabled={micEnabled}
            camEnabled={camEnabled}
            movieMuted={movieMuted}
            peerConnected={Object.keys(peers).length > 0}
            knocks={knocks}
            onApproveKnock={handleApproveKnock}
            onDenyKnock={handleDenyKnock}
            onToggleMic={handleToggleMic}
            onToggleCam={handleToggleCam}
            onToggleMovieMute={() => setMovieMuted((m) => !m)}
            onExitDecoy={toggleDecoyMode}
            onLeave={() => teardownRoom(true)}
          />
        )}
      </AnimatePresence>

      <AnimatePresence>
        {leaveConfirmOpen && (phase === 'room' || phase === 'waiting') && (
          <motion.div
            key="leave-confirm"
            className="confirm-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-dialog-title"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={() => setLeaveConfirmOpen(false)}
          >
            <motion.div
              className="confirm-dialog"
              initial={{ opacity: 0, scale: 0.95, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 6 }}
              transition={SPRINGS.gentle}
              onClick={(e) => e.stopPropagation()}
            >
              <h2 id="leave-dialog-title">Leave meeting?</h2>
              <p>You&apos;re still connected. Do you want to leave this room?</p>
              <div className="confirm-actions">
                <motion.button
                  type="button"
                  className="secondary-btn"
                  onClick={() => setLeaveConfirmOpen(false)}
                  whileTap={{ scale: 0.96 }}
                >
                  Stay
                </motion.button>
                <motion.button
                  type="button"
                  className="danger-confirm-btn"
                  onClick={() => teardownRoom(true)}
                  whileTap={{ scale: 0.96 }}
                >
                  Leave
                </motion.button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  )
}
