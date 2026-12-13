import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import {
  Check,
  Copy,
  Eye,
  EyeOff,
  FileVideo,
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
  MoreHorizontal,
  Pause,
  PhoneOff,
  Play,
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
import { SPRINGS } from '../lib/springs'
import {
  SpotlightParticipantCard,
  SpringIconButton,
} from './MotionPrimitives'

function StreamVideo({ stream, muted = false, className = '', mirror = false }) {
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

  return (
    <video
      ref={ref}
      autoPlay
      playsInline
      muted={muted}
      className={`${className} ${mirror ? 'is-mirrored' : ''}`}
    />
  )
}

function StreamAudio({ stream, muted = false }) {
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

  return <audio ref={ref} autoPlay playsInline />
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
}) {
  const [copied, setCopied] = useState(false)
  const [showPip, setShowPip] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [showMoreMenu, setShowMoreMenu] = useState(false)
  const [hudVisible, setHudVisible] = useState(false)
  const stageRef = useRef(null)
  const fileInputRef = useRef(null)
  const hudTimerRef = useRef(null)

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
          <StreamAudio key={`audio-${peer.peerId}`} stream={peer.camStream} />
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
        </div>

        <div className="room-right-actions">
          <motion.button
            type="button"
            className="top-action-pill"
            onClick={onActivateDecoy}
            aria-label="Hide screen"
            title="Hide screen (Double Esc or Alt+D)"
            whileTap={{ scale: 0.92 }}
          >
            <EyeOff size={15} />
          </motion.button>
        </div>
      </header>

      {/* Incoming Join Requests */}
      <AnimatePresence>
        {knocks.length > 0 && (
          <motion.div
            className="knock-banner-stack"
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={SPRINGS.snappy}
          >
            <AnimatePresence>
              {knocks.map((k) => (
                <motion.div
                  key={k.peerId}
                  className="knock-banner"
                  initial={{ opacity: 0, y: -14, scale: 0.97 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -10, scale: 0.96 }}
                  transition={SPRINGS.snappy}
                >
                  <div className="knock-text">
                    <LockOpen size={15} />
                    <span>
                      <strong>{k.displayName}</strong> wants to join
                    </span>
                  </div>
                  <div className="knock-actions">
                    <motion.button
                      type="button"
                      className="knock-approve"
                      onClick={() => onApproveKnock(k.peerId)}
                      whileTap={{ scale: 0.94 }}
                    >
                      Admit
                    </motion.button>
                    <motion.button
                      type="button"
                      className="knock-deny"
                      onClick={() => onDenyKnock(k.peerId)}
                      whileTap={{ scale: 0.94 }}
                    >
                      Decline
                    </motion.button>
                  </div>
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        )}
      </AnimatePresence>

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
                initial={{ opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.985 }}
                transition={{ duration: 0.22 }}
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
                  muted={isLocalSharer || movieMuted}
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
                      <AnimatePresence mode="popLayout">
                        {peerList.map((peer) => {
                          const pPalette = getUserCardPalette(
                            peer.displayName || peer.peerId,
                            selfPalette.index,
                          )
                          return (
                            <motion.div
                              key={peer.peerId}
                              layout
                              className="pip-card"
                              initial={{ opacity: 0, scale: 0.85 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.85 }}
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
                initial={{ opacity: 0, scale: 0.985 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.985 }}
                transition={{ duration: 0.2 }}
              >
                <LayoutGroup id="room-participant-grid">
                  <div className={`video-grid ${gridColsClass}`}>
                    <AnimatePresence mode="popLayout">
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
                            <motion.div
                              className="tile-avatar"
                              initial={{ scale: 0.9 }}
                              animate={{ scale: 1 }}
                              transition={SPRINGS.pop}
                              style={{
                                background: selfPalette.avatarBg,
                                borderColor: selfPalette.cardBorder,
                                color: selfPalette.avatarInk,
                              }}
                            >
                              {selfInitial || <User size={28} />}
                            </motion.div>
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
                                  <motion.div
                                    className="tile-avatar"
                                    initial={{ scale: 0.88 }}
                                    animate={{ scale: 1 }}
                                    transition={SPRINGS.pop}
                                    style={{
                                      background: peerPalette.avatarBg,
                                      borderColor: peerPalette.cardBorder,
                                      color: peerPalette.avatarInk,
                                    }}
                                  >
                                    {peer.displayName.charAt(0).toUpperCase()}
                                  </motion.div>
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
            className="dock-icon-btn"
            onClick={onActivateDecoy}
            ariaLabel="Hide screen"
            title="Hide screen (Double Esc)"
          >
            <EyeOff size={19} />
          </SpringIconButton>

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
              onClick={() => setShowMoreMenu((v) => !v)}
              ariaLabel="More options"
              title="More options"
            >
              <MoreHorizontal size={19} />
            </SpringIconButton>

            <AnimatePresence>
              {showMoreMenu && (
                <motion.div
                  className="more-popover"
                  initial={{ opacity: 0, y: 10, scale: 0.95 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 8, scale: 0.95 }}
                  transition={SPRINGS.snappy}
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
