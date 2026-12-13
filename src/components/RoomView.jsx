import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import {
  Check,
  ChevronDown,
  Copy,
  Eye,
  EyeOff,
  FileVideo,
  Headphones,
  Heart,
  Lock,
  LockOpen,
  Maximize2,
  MessageCircle,
  Mic,
  MicOff,
  Minimize2,
  Monitor,
  MonitorOff,
  Moon,
  MoreHorizontal,
  Pause,
  PhoneOff,
  Play,
  Sun,
  Unlock,
  User,
  UserX,
  Video,
  VideoOff,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { STEALTH_PRESETS } from '../lib/stealth'
import { getUserCardPalette } from '../lib/palette'
import WhisperDrawer from './WhisperDrawer'
import { SPRINGS, useCompactDrawer } from '../lib/springs'
import {
  SpotlightParticipantCard,
  SpringIconButton,
} from './MotionPrimitives'

function StreamVideo({
  stream,
  muted = false,
  sinkId = 'default',
  className = '',
  mirror = false,
}) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (el.srcObject !== stream) {
      el.srcObject = stream || null
    }
    if (stream) {
      el.play?.().catch(() => {})
    }
  }, [stream])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.muted = muted
    el.volume = 1
  }, [muted])

  useEffect(() => {
    const el = ref.current
    if (!el || typeof el.setSinkId !== 'function') return
    el.setSinkId(sinkId || 'default').catch(() => {})
  }, [sinkId, stream])

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      onStalled={() => ref.current?.play?.().catch(() => {})}
      onWaiting={() => ref.current?.play?.().catch(() => {})}
      className={`${className} ${mirror ? 'is-mirrored' : ''}`}
    />
  )
}

function StreamAudio({ stream, muted = false, sinkId = 'default' }) {
  const ref = useRef(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (el.srcObject !== stream) {
      el.srcObject = stream || null
    }
    if (stream) {
      el.play?.().catch(() => {})
    }
  }, [stream])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.muted = muted
    el.volume = 1
  }, [muted])

  useEffect(() => {
    const el = ref.current
    if (!el || typeof el.setSinkId !== 'function') return
    el.setSinkId(sinkId || 'default').catch(() => {})
  }, [sinkId, stream])

  return <audio ref={ref} autoPlay playsInline muted={muted} />
}

function CustomDropdown({
  label,
  icon,
  value,
  options,
  isOpen,
  onToggle,
  onChange,
}) {
  const selected = options.find((o) => o.deviceId === value) || options[0]

  return (
    <div className="custom-dropdown">
      <span className="popover-select-label">
        {icon}
        <span>{label}</span>
      </span>
      <button
        type="button"
        className={`custom-dropdown-trigger ${isOpen ? 'is-open' : ''}`}
        aria-expanded={isOpen}
        onClick={onToggle}
      >
        <span className="custom-dropdown-value">{selected?.label || 'System default'}</span>
        <ChevronDown
          size={14}
          className={`custom-dropdown-chevron ${isOpen ? 'is-open' : ''}`}
        />
      </button>
      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            className="custom-dropdown-menu"
            role="listbox"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.16, ease: [0.2, 0.8, 0.2, 1] }}
          >
            <div className="custom-dropdown-list">
              {options.map((opt) => {
                const active = opt.deviceId === value
                return (
                  <button
                    key={opt.deviceId}
                    type="button"
                    role="option"
                    aria-selected={active}
                    className={`custom-dropdown-item ${active ? 'is-selected' : ''}`}
                    onClick={() => onChange(opt.deviceId)}
                  >
                    <span className="custom-dropdown-item-text">{opt.label}</span>
                    {active && <Check size={13} className="custom-dropdown-check" />}
                  </button>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function formatDuration(sec) {
  if (!Number.isFinite(sec) || sec < 0) return '0:00'
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = Math.floor(sec % 60)
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function RoomView({
  inviteUrl,
  displayName,
  isHost,
  roomLocked,
  onToggleRoomLock,
  knocks,
  onApproveKnock,
  onDenyKnock,
  onRemovePeer,
  peers,
  localCamStream,
  localShareStream,
  localShareSource,
  shareMode,
  setShareMode,
  includeDeviceAudio,
  onToggleDeviceAudio,
  deviceAudioEnabled,
  shareHasAudio,
  deviceAudioLevel,
  micEnabled,
  camEnabled,
  onToggleMic,
  onToggleCam,
  onStartScreenShare,
  onStopSharing,
  onSelectLocalMovieFile,
  localMovieState,
  onToggleMoviePlay,
  onSeekMovie,
  movieMuted,
  stealthPreset,
  setStealthPreset,
  onActivateDecoy,
  onLeave,
  messages,
  unreadCount,
  chatOpen,
  setChatOpen,
  onSendMessage,
  onSendReaction,
  floatingReactions,
  callSeconds,
  shareError,
  clearShareError,
  supportsSinkSelection = false,
  audioOutputs = [],
  audioInputs = [],
  selectedOutputId = 'default',
  onSelectOutput,
  selectedInputId = 'default',
  onSelectInput,
  autoMuteOnUnplug = true,
  onToggleAutoMuteOnUnplug,
  safetyMuted = false,
  onUnmuteSafety,
  audioNotice = '',
  clearAudioNotice,
  theme = 'light',
  onToggleTheme,
}) {
  const [copied, setCopied] = useState(false)
  const [showPip, setShowPip] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const [openAudioDropdown, setOpenAudioDropdown] = useState(null)
  const [hudVisible, setHudVisible] = useState(false)
  const [dismissedKnockIds, setDismissedKnockIds] = useState(() => new Set())
  const [requestsOpenOverride, setRequestsOpenOverride] = useState(false)
  const isCompactDrawer = useCompactDrawer()
  const stageRef = useRef(null)
  const fileInputRef = useRef(null)
  const hudTimerRef = useRef(null)

  const hasUndismissedKnock = knocks.some((k) => !dismissedKnockIds.has(k.peerId))
  const requestsDrawerOpen = knocks.length > 0 && (requestsOpenOverride || hasUndismissedKnock)

  const peerList = Object.values(peers)
  const remoteSharingPeer = peerList.find((p) => p.shareStream)
  const activeShareStream = remoteSharingPeer ? remoteSharingPeer.shareStream : localShareStream
  const isLocalSharer = !remoteSharingPeer && Boolean(localShareStream)
  const hasStageShare = Boolean(activeShareStream)

  const revealHudBriefly = useCallback(() => {
    setHudVisible(true)
    if (hudTimerRef.current) clearTimeout(hudTimerRef.current)
    hudTimerRef.current = setTimeout(() => {
      setHudVisible(false)
    }, 2600)
  }, [])

  useEffect(() => {
    return () => {
      if (hudTimerRef.current) clearTimeout(hudTimerRef.current)
    }
  }, [])

  useEffect(() => {
    const onFsChange = () => {
      const fs = Boolean(document.fullscreenElement)
      setIsFullscreen(fs)
      if (!fs) {
        try {
          window.screen?.orientation?.unlock?.()
        } catch {}
      }
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => document.removeEventListener('fullscreenchange', onFsChange)
  }, [])

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement && stageRef.current) {
        await stageRef.current.requestFullscreen()
        try {
          await window.screen?.orientation?.lock?.('landscape')
        } catch {
          // Optional
        }
      } else if (document.fullscreenElement) {
        await document.exitFullscreen()
      }
    } catch {
      // Ignore
    }
  }

  const copyLink = async () => {
    if (!inviteUrl) return
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Ignore
    }
  }

  const selfInitial = displayName.trim().charAt(0).toUpperCase()
  const selfPalette = getUserCardPalette(displayName || 'self')
  const soundActive = localShareStream
    ? shareHasAudio && deviceAudioEnabled
    : includeDeviceAudio

  const totalGridTiles = 1 + (peerList.length === 0 ? 1 : peerList.length)
  const gridColsClass =
    totalGridTiles >= 5
      ? 'grid-count-5plus'
      : totalGridTiles >= 3
        ? `grid-count-${totalGridTiles}`
        : 'grid-count-2'

  return (
    <motion.div
      className="room-shell"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
    >
      {peerList.map((peer) =>
        peer.camStream ? (
          <StreamAudio
            key={`audio-${peer.peerId}`}
            stream={peer.camStream}
            muted={safetyMuted}
            sinkId={selectedOutputId}
          />
        ) : null,
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onSelectLocalMovieFile(file)
          e.target.value = ''
        }}
      />

      {/* Quiet Top Bar */}
      <header className="room-topbar">
        <div className="room-left-info">
          <div className="room-status-pill">
            <span className={`live-dot ${peerList.length > 0 ? 'is-connected' : ''}`} />
            <span className="timer-num">{formatDuration(callSeconds)}</span>
          </div>

          {isHost && (
            <motion.button
              type="button"
              className="top-action-pill"
              onClick={copyLink}
              aria-label="Copy invite link"
              title="Copy invite link"
              whileTap={{ scale: 0.94 }}
            >
              <AnimatePresence mode="wait" initial={false}>
                <motion.span
                  key={copied ? 'check' : 'copy'}
                  initial={{ scale: 0.7, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  exit={{ scale: 0.7, opacity: 0 }}
                  transition={{ duration: 0.14 }}
                  style={{ display: 'inline-flex' }}
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                </motion.span>
              </AnimatePresence>
              <span>{copied ? 'Copied' : 'Invite'}</span>
            </motion.button>
          )}
        </div>

        <AnimatePresence>
          {knocks.length > 0 && !requestsDrawerOpen && (
            <motion.button
              type="button"
              className="top-requests-pill"
              onClick={() => setRequestsOpenOverride(true)}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              whileTap={{ scale: 0.94 }}
            >
              <LockOpen size={14} />
              <span>{knocks.length} waiting</span>
            </motion.button>
          )}
        </AnimatePresence>
      </header>

      <AnimatePresence>
        {shareError && (
          <motion.div
            className="share-error-toast"
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={SPRINGS.snappy}
          >
            <span>{shareError}</span>
            <button type="button" onClick={clearShareError} aria-label="Dismiss">
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {(audioNotice || safetyMuted) && (
          <motion.div
            className={`audio-notice-toast ${safetyMuted ? 'is-muted-alert' : ''}`}
            initial={{ opacity: 0, y: -10, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={SPRINGS.snappy}
          >
            <span className="audio-notice-text">
              <Headphones size={14} />
              <span>{audioNotice || 'Headphones disconnected — sound muted'}</span>
            </span>
            <div className="audio-notice-actions">
              {safetyMuted && (
                <button
                  type="button"
                  className="unmute-mini-btn"
                  onClick={onUnmuteSafety}
                >
                  Unmute
                </button>
              )}
              {audioNotice && (
                <button
                  type="button"
                  className="audio-notice-close"
                  onClick={clearAudioNotice}
                  aria-label="Dismiss"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Main Content Area */}
      <div className="room-body">
        <main
          className={`stage-container ${hasStageShare ? 'is-watching' : ''}`}
          ref={stageRef}
        >
          <div className="reaction-layer" aria-hidden="true">
            <AnimatePresence>
              {floatingReactions.map((r) => (
                <motion.span
                  key={r.id}
                  className="floating-emoji"
                  style={{ left: `${r.left}%` }}
                  initial={{ opacity: 0, y: 0, scale: 0.5 }}
                  animate={{
                    opacity: [0, 1, 1, 0],
                    y: -270,
                    x: [0, r.sway || 10, -(r.sway || 10) * 0.6, (r.sway || 10) * 0.3],
                    scale: [0.5, 1.24, 1.04, 0.9],
                  }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 2.4, ease: 'easeOut' }}
                >
                  {r.emoji}
                </motion.span>
              ))}
            </AnimatePresence>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            {hasStageShare ? (
              <motion.div
                key="theater-stage"
                className="theater-stage"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
                onClick={() => {
                  if (hudVisible) {
                    setHudVisible(false)
                  } else {
                    revealHudBriefly()
                  }
                }}
                onMouseMove={revealHudBriefly}
              >
                <StreamVideo
                  stream={activeShareStream}
                  muted={isLocalSharer || movieMuted || safetyMuted}
                  sinkId={selectedOutputId}
                  className="stage-video"
                />

                <AnimatePresence>
                  {isLocalSharer && localShareSource === 'screen' && hudVisible && (
                    <motion.div
                      className="stage-top-badges"
                      initial={{ opacity: 0, y: -8 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: -8 }}
                      transition={SPRINGS.snappy}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div
                        className={`stage-badge ${
                          !shareHasAudio
                            ? 'is-warn'
                            : deviceAudioEnabled
                              ? 'is-audio-live'
                              : 'is-muted'
                        }`}
                      >
                        {shareHasAudio ? (
                          <>
                            {deviceAudioEnabled ? <Volume2 size={13} /> : <VolumeX size={13} />}
                            {deviceAudioEnabled && (
                              <span className="eq-bars" aria-hidden="true">
                                <i style={{ height: `${Math.max(20, deviceAudioLevel * 100)}%` }} />
                                <i style={{ height: `${Math.max(30, deviceAudioLevel * 85)}%` }} />
                                <i style={{ height: `${Math.max(18, deviceAudioLevel * 95)}%` }} />
                              </span>
                            )}
                          </>
                        ) : (
                          <button
                            type="button"
                            className="re-share-mini"
                            onClick={() => onStartScreenShare(shareMode, true)}
                          >
                            Add sound
                          </button>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence>
                  {hudVisible && (
                    <motion.div
                      className="stage-corner-action"
                      initial={{ opacity: 0, scale: 0.88, y: 8 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.88, y: 8 }}
                      transition={SPRINGS.snappy}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {!isLocalSharer && (
                        <motion.button
                          type="button"
                          className="stage-util-btn"
                          onClick={() => onSendReaction('❤️')}
                          aria-label="Send heart"
                          title="Send heart"
                          whileTap={{ scale: 0.86 }}
                        >
                          <Heart size={15} />
                        </motion.button>
                      )}
                      <motion.button
                        type="button"
                        className="stage-util-btn"
                        onClick={toggleFullscreen}
                        aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                        title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                        whileTap={{ scale: 0.88 }}
                      >
                        {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                      </motion.button>
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence>
                  {showPip && (
                    <motion.div
                      className="pip-stack is-right"
                      initial={{ opacity: 0, scale: 0.9, y: 12 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                      exit={{ opacity: 0, scale: 0.9, y: 12 }}
                      transition={SPRINGS.card}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <AnimatePresence initial={false}>
                        {peerList.map((peer) => {
                          const pPalette = getUserCardPalette(
                            peer.displayName || peer.peerId,
                            selfPalette.index,
                          )
                          return (
                            <motion.div
                              key={peer.peerId}
                              layout="position"
                              className="pip-card"
                              initial={{ opacity: 0, scale: 0.92 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.92 }}
                              transition={SPRINGS.card}
                            >
                              {peer.camStream && peer.meta?.camEnabled !== false ? (
                                <StreamVideo stream={peer.camStream} muted className="pip-video" />
                              ) : (
                                <div
                                  className="pip-avatar"
                                  style={{
                                    background: pPalette.avatarBg,
                                    color: pPalette.avatarInk,
                                  }}
                                >
                                  {peer.displayName.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <div className="pip-label">
                                <span>{peer.displayName}</span>
                                {peer.meta?.micEnabled === false && <MicOff size={11} />}
                              </div>
                            </motion.div>
                          )
                        })}
                      </AnimatePresence>
                    </motion.div>
                  )}
                </AnimatePresence>

                <AnimatePresence>
                  {isLocalSharer && localShareSource === 'file' && hudVisible && (
                    <motion.div
                      className="theater-hud"
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 12 }}
                      transition={SPRINGS.snappy}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="movie-scrubber-row">
                        <button
                          type="button"
                          className="hud-icon-btn"
                          onClick={onToggleMoviePlay}
                          aria-label={localMovieState.paused ? 'Play' : 'Pause'}
                        >
                          {localMovieState.paused ? <Play size={16} /> : <Pause size={16} />}
                        </button>
                        <span className="time-code">
                          {formatDuration(localMovieState.currentTime)}
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={localMovieState.duration || 100}
                          step={0.5}
                          value={localMovieState.currentTime}
                          onChange={(e) => onSeekMovie(Number(e.target.value))}
                          className="seek-slider"
                        />
                        <span className="time-code">
                          {formatDuration(localMovieState.duration)}
                        </span>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            ) : (
              <motion.div
                key="idle-stage"
                className="idle-stage"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.16, ease: 'easeOut' }}
              >
                <LayoutGroup id="room-participant-grid">
                  <div className={`video-grid ${gridColsClass}`}>
                    <AnimatePresence initial={false}>
                      <SpotlightParticipantCard
                        key="self-card"
                        layoutId="card-self"
                        className="participant-card"
                        style={{
                          background: selfPalette.cardBg,
                          borderColor: selfPalette.cardBorder,
                        }}
                      >
                        {localCamStream && camEnabled ? (
                          <StreamVideo stream={localCamStream} muted mirror className="tile-video" />
                        ) : (
                          <div className="tile-avatar-wrap">
                            <div
                              className="tile-avatar"
                              style={{
                                background: selfPalette.avatarBg,
                                borderColor: selfPalette.cardBorder,
                                color: selfPalette.avatarInk,
                              }}
                            >
                              {selfInitial || <User size={28} />}
                            </div>
                          </div>
                        )}
                        <div className="tile-footer">
                          <span className="tile-name">{displayName.trim() || 'You'}</span>
                          <motion.span
                            key={micEnabled ? 'mic-on' : 'mic-off'}
                            className={`mic-badge ${micEnabled ? 'is-live' : ''}`}
                            initial={{ scale: 0.75 }}
                            animate={{ scale: 1 }}
                            transition={SPRINGS.pop}
                          >
                            {micEnabled ? <Mic size={13} /> : <MicOff size={13} />}
                          </motion.span>
                        </div>
                      </SpotlightParticipantCard>

                      {peerList.length === 0 ? (
                        <SpotlightParticipantCard
                          key="waiting-card"
                          layoutId="card-waiting"
                          className="participant-card waiting-card"
                        >
                          <div className="waiting-inner">
                            {isHost && (
                              <motion.button
                                type="button"
                                className="copy-invite-cta"
                                onClick={copyLink}
                                whileHover={{ y: -1 }}
                                whileTap={{ scale: 0.96 }}
                              >
                                {copied ? <Check size={15} /> : <Copy size={15} />}
                                <span>{copied ? 'Link copied' : 'Copy invite link'}</span>
                              </motion.button>
                            )}
                            <p>Waiting for someone to join</p>
                          </div>
                        </SpotlightParticipantCard>
                      ) : (
                        peerList.map((peer, idx) => {
                          const peerPalette = getUserCardPalette(
                            peer.displayName || peer.peerId,
                            (selfPalette.index + idx) % 6,
                          )
                          return (
                            <SpotlightParticipantCard
                              key={peer.peerId}
                              layoutId={`card-${peer.peerId}`}
                              className="participant-card"
                              style={{
                                background: peerPalette.cardBg,
                                borderColor: peerPalette.cardBorder,
                              }}
                            >
                              {isHost && (
                                <motion.button
                                  type="button"
                                  className="tile-remove-btn"
                                  onClick={() => onRemovePeer?.(peer.peerId)}
                                  aria-label={`Remove ${peer.displayName}`}
                                  title={`Remove ${peer.displayName}`}
                                  whileHover={{ scale: 1.1 }}
                                  whileTap={{ scale: 0.88 }}
                                >
                                  <UserX size={14} />
                                </motion.button>
                              )}
                              {peer.camStream && peer.meta?.camEnabled !== false ? (
                                <StreamVideo
                                  stream={peer.camStream}
                                  muted
                                  className="tile-video"
                                />
                              ) : (
                                <div className="tile-avatar-wrap">
                                  <div
                                    className="tile-avatar"
                                    style={{
                                      background: peerPalette.avatarBg,
                                      borderColor: peerPalette.cardBorder,
                                      color: peerPalette.avatarInk,
                                    }}
                                  >
                                    {peer.displayName.charAt(0).toUpperCase()}
                                  </div>
                                </div>
                              )}
                              <div className="tile-footer">
                                <span className="tile-name">{peer.displayName}</span>
                                <motion.span
                                  key={peer.meta?.micEnabled !== false ? 'live' : 'muted'}
                                  className={`mic-badge ${peer.meta?.micEnabled !== false ? 'is-live' : ''}`}
                                  initial={{ scale: 0.75 }}
                                  animate={{ scale: 1 }}
                                  transition={SPRINGS.pop}
                                >
                                  {peer.meta?.micEnabled !== false ? (
                                    <Mic size={13} />
                                  ) : (
                                    <MicOff size={13} />
                                  )}
                                </motion.span>
                              </div>
                            </SpotlightParticipantCard>
                          )
                        })
                      )}
                    </AnimatePresence>
                  </div>
                </LayoutGroup>
              </motion.div>
            )}
          </AnimatePresence>
        </main>

        <WhisperDrawer
          open={chatOpen}
          messages={messages}
          onSendMessage={onSendMessage}
          onSendReaction={onSendReaction}
          onClose={() => setChatOpen(false)}
        />

        {/* Slide-over Join Requests Drawer */}
        <AnimatePresence>
          {requestsDrawerOpen && (
            <motion.aside
              className="requests-drawer"
              aria-label="Join requests"
              initial={isCompactDrawer ? { opacity: 0, x: '100%' } : { width: 0, opacity: 0.5 }}
              animate={isCompactDrawer ? { opacity: 1, x: 0 } : { width: 316, opacity: 1 }}
              exit={isCompactDrawer ? { opacity: 0, x: '100%' } : { width: 0, opacity: 0.4 }}
              transition={SPRINGS.drawer}
            >
              <div className="drawer-inner requests-drawer-inner">
                <div className="requests-drawer-header">
                  <div className="requests-drawer-title">
                    <LockOpen size={15} />
                    <span>Join requests ({knocks.length})</span>
                  </div>
                  <motion.button
                    type="button"
                    className="icon-btn-sm"
                    onClick={() => {
                      setDismissedKnockIds(new Set(knocks.map((k) => k.peerId)))
                      setRequestsOpenOverride(false)
                    }}
                    aria-label="Minimize requests"
                    whileTap={{ scale: 0.88 }}
                  >
                    <X size={16} />
                  </motion.button>
                </div>

                <div className="requests-drawer-list">
                  <AnimatePresence initial={false}>
                    {knocks.map((k, idx) => {
                      const pPal = getUserCardPalette(k.displayName || k.peerId, idx)
                      return (
                        <motion.div
                          key={k.peerId}
                          layout="position"
                          className="request-person-card"
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, x: 20 }}
                          transition={SPRINGS.gentle}
                        >
                          <div className="request-person-info">
                            <span
                              className="request-avatar"
                              style={{
                                background: pPal.avatarBg,
                                color: pPal.avatarInk,
                              }}
                            >
                              {k.displayName.charAt(0).toUpperCase()}
                            </span>
                            <div>
                              <div className="request-name">{k.displayName}</div>
                              <div className="request-sub">Wants to join</div>
                            </div>
                          </div>
                          <div className="request-person-actions">
                            <motion.button
                              type="button"
                              className="knock-deny"
                              onClick={() => onDenyKnock(k.peerId)}
                              whileTap={{ scale: 0.94 }}
                            >
                              Decline
                            </motion.button>
                            <motion.button
                              type="button"
                              className="knock-approve"
                              onClick={() => onApproveKnock(k.peerId)}
                              whileTap={{ scale: 0.94 }}
                            >
                              Admit
                            </motion.button>
                          </div>
                        </motion.div>
                      )
                    })}
                  </AnimatePresence>
                </div>
              </div>
            </motion.aside>
          )}
        </AnimatePresence>
      </div>

      {/* Clean Icon-Only Control Dock */}
      <footer className="control-dock">
        <motion.div
          className="dock-pill"
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={SPRINGS.gentle}
        >
          <SpringIconButton
            className={`dock-icon-btn ${micEnabled ? '' : 'is-muted'}`}
            onClick={onToggleMic}
            ariaLabel={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            title={micEnabled ? 'Mute microphone (Alt+M)' : 'Unmute microphone (Alt+M)'}
          >
            {micEnabled ? <Mic size={19} /> : <MicOff size={19} />}
          </SpringIconButton>

          <SpringIconButton
            className={`dock-icon-btn ${camEnabled ? '' : 'is-muted'}`}
            onClick={onToggleCam}
            ariaLabel={camEnabled ? 'Turn camera off' : 'Turn camera on'}
            title={camEnabled ? 'Turn camera off' : 'Turn camera on'}
          >
            {camEnabled ? <Video size={19} /> : <VideoOff size={19} />}
          </SpringIconButton>

          <span className="dock-divider" aria-hidden="true" />

          {!localShareStream ? (
            <SpringIconButton
              className="dock-icon-btn is-primary"
              onClick={() => onStartScreenShare(shareMode, includeDeviceAudio)}
              ariaLabel="Share screen"
              title="Share screen"
            >
              <Monitor size={19} />
            </SpringIconButton>
          ) : (
            <SpringIconButton
              className="dock-icon-btn is-sharing-stop"
              onClick={onStopSharing}
              ariaLabel="Stop sharing"
              title="Stop sharing"
            >
              <MonitorOff size={19} />
            </SpringIconButton>
          )}

          <span className="dock-divider" aria-hidden="true" />

          <SpringIconButton
            className={`dock-icon-btn ${chatOpen ? 'is-active' : ''}`}
            onClick={() => setChatOpen((v) => !v)}
            ariaLabel="Chat"
            title="Chat"
          >
            <MessageCircle size={19} />
            <AnimatePresence>
              {unreadCount > 0 && (
                <motion.span
                  className="unread-dot"
                  initial={{ scale: 0 }}
                  animate={{ scale: 1 }}
                  exit={{ scale: 0 }}
                  transition={SPRINGS.pop}
                >
                  {unreadCount}
                </motion.span>
              )}
            </AnimatePresence>
          </SpringIconButton>

          <div className="more-menu-wrap">
            <SpringIconButton
              className={`dock-icon-btn ${showMoreMenu ? 'is-active' : ''}`}
              onClick={() => {
                setShowMoreMenu((v) => !v)
                setOpenAudioDropdown(null)
              }}
              ariaLabel="More options"
              title="More options"
            >
              <MoreHorizontal size={19} />
            </SpringIconButton>

            <AnimatePresence>
              {showMoreMenu && (
                <motion.div
                  className="more-popover"
                  style={{ transformOrigin: 'bottom right' }}
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={SPRINGS.gentle}
                >
                  <div className="popover-section">
                    <div className="popover-heading">Share mode</div>
                    <div className="popover-pills">
                      {[
                        { id: 'movie', label: 'Movie' },
                        { id: 'presentation', label: 'Slides' },
                        { id: 'screen', label: 'Screen' },
                      ].map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          className={shareMode === m.id ? 'is-active' : ''}
                          onClick={() => {
                            setShareMode(m.id)
                            setShowMoreMenu(false)
                          }}
                        >
                          {m.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="popover-row-btn"
                    onClick={() => {
                      setShowMoreMenu(false)
                      onActivateDecoy()
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <EyeOff size={15} />
                      <span>Hide screen (Double Esc)</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    className="popover-row-btn"
                    onClick={() => {
                      setShowMoreMenu(false)
                      fileInputRef.current?.click()
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <FileVideo size={15} />
                      <span>Play movie file...</span>
                    </span>
                  </button>

                  <button
                    type="button"
                    className={`popover-row-btn ${soundActive ? 'is-active' : ''}`}
                    onClick={() => {
                      onToggleDeviceAudio()
                      setShowMoreMenu(false)
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      {soundActive ? <Volume2 size={15} /> : <VolumeX size={15} />}
                      <span>
                        {localShareStream && !shareHasAudio
                          ? 'Re-share with sound'
                          : soundActive
                            ? 'Device sound: On'
                            : 'Device sound: Off'}
                      </span>
                    </span>
                    {soundActive && <Check size={14} />}
                  </button>

                  {hasStageShare && (
                    <button
                      type="button"
                      className="popover-row-btn"
                      onClick={() => {
                        setShowPip((v) => !v)
                        setShowMoreMenu(false)
                      }}
                    >
                      {showPip ? <EyeOff size={15} /> : <Eye size={15} />}
                      <span>{showPip ? 'Hide camera bubbles' : 'Show camera bubbles'}</span>
                    </button>
                  )}

                  {isHost && (
                    <button
                      type="button"
                      className="popover-row-btn"
                      onClick={() => {
                        onToggleRoomLock()
                        setShowMoreMenu(false)
                      }}
                    >
                      {roomLocked ? <Lock size={15} /> : <Unlock size={15} />}
                      <span>{roomLocked ? 'Unlock room' : 'Lock room'}</span>
                    </button>
                  )}

                  {isHost && peerList.length > 0 && (
                    <div className="popover-section">
                      <div className="popover-heading">People</div>
                      <div className="popover-list">
                        {peerList.map((peer) => (
                          <div key={`m-${peer.peerId}`} className="popover-person-row">
                            <span className="popover-person-name">{peer.displayName}</span>
                            <button
                              type="button"
                              className="popover-remove-btn"
                              onClick={() => {
                                onRemovePeer?.(peer.peerId)
                                setShowMoreMenu(false)
                              }}
                              aria-label={`Remove ${peer.displayName}`}
                              title={`Remove ${peer.displayName}`}
                            >
                              <UserX size={13} />
                              <span>Remove</span>
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="popover-section">
                    <div className="popover-heading">Sound &amp; headphones</div>
                    {supportsSinkSelection && audioOutputs.length > 0 && (
                      <CustomDropdown
                        label="Output"
                        icon={<Headphones size={13} />}
                        value={selectedOutputId}
                        options={audioOutputs}
                        isOpen={openAudioDropdown === 'output'}
                        onToggle={() =>
                          setOpenAudioDropdown((cur) => (cur === 'output' ? null : 'output'))
                        }
                        onChange={(id) => {
                          onSelectOutput?.(id)
                          setOpenAudioDropdown(null)
                        }}
                      />
                    )}

                    {audioInputs.length > 1 && (
                      <CustomDropdown
                        label="Mic"
                        icon={<Mic size={13} />}
                        value={selectedInputId}
                        options={audioInputs}
                        isOpen={openAudioDropdown === 'mic'}
                        onToggle={() =>
                          setOpenAudioDropdown((cur) => (cur === 'mic' ? null : 'mic'))
                        }
                        onChange={(id) => {
                          onSelectInput?.(id)
                          setOpenAudioDropdown(null)
                        }}
                      />
                    )}

                    <button
                      type="button"
                      className={`popover-row-btn ${autoMuteOnUnplug ? 'is-active' : ''}`}
                      onClick={() => onToggleAutoMuteOnUnplug?.()}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <Headphones size={15} />
                        <span>Mute if headphones unplug</span>
                      </span>
                      {autoMuteOnUnplug && <Check size={14} />}
                    </button>

                    {safetyMuted && (
                      <button
                        type="button"
                        className="popover-row-btn"
                        onClick={() => {
                          onUnmuteSafety?.()
                          setShowMoreMenu(false)
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                          <Volume2 size={15} />
                          <span>Unmute sound</span>
                        </span>
                      </button>
                    )}
                  </div>

                  <div className="popover-section">
                    <div className="popover-heading">Appearance</div>
                    <button
                      type="button"
                      className={`popover-row-btn ${theme === 'dark' ? 'is-active' : ''}`}
                      onClick={() => onToggleTheme?.()}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        {theme === 'dark' ? <Moon size={15} /> : <Sun size={15} />}
                        <span>Dark theme</span>
                      </span>
                      {theme === 'dark' && <Check size={14} />}
                    </button>
                  </div>

                  <div className="popover-section">
                    <div className="popover-heading">Browser tab</div>
                    <div className="popover-list">
                      {STEALTH_PRESETS.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className={`popover-row-btn ${stealthPreset === p.id ? 'is-active' : ''}`}
                          onClick={() => {
                            setStealthPreset(p.id)
                            setShowMoreMenu(false)
                          }}
                        >
                          <span>{p.label}</span>
                          {stealthPreset === p.id && <Check size={14} />}
                        </button>
                      ))}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <span className="dock-divider" aria-hidden="true" />

          <SpringIconButton
            className="dock-icon-btn is-leave"
            onClick={onLeave}
            ariaLabel="Leave call"
            title="Leave"
          >
            <PhoneOff size={19} />
          </SpringIconButton>
        </motion.div>
      </footer>
    </motion.div>
  )
}
