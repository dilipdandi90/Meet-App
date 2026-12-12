import { useCallback, useEffect, useRef, useState } from 'react'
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

  return (
    <div className="room-shell">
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

          <button
            type="button"
            className="top-action-pill"
            onClick={copyLink}
            aria-label="Copy invite link"
            title="Copy invite link"
          >
            {copied ? <Check size={14} /> : <Copy size={14} />}
            <span>{copied ? 'Copied' : 'Invite'}</span>
          </button>
        </div>

        <div className="room-right-actions">
          <button
            type="button"
            className="top-action-pill"
            onClick={onActivateDecoy}
            aria-label="Hide screen"
            title="Hide screen (Double Esc or Alt+D)"
          >
            <EyeOff size={15} />
          </button>
        </div>
      </header>

      {/* Incoming Join Requests */}
      {knocks.length > 0 && (
        <div className="knock-banner-stack">
          {knocks.map((k) => (
            <div key={k.peerId} className="knock-banner">
              <div className="knock-text">
                <LockOpen size={15} />
                <span>
                  <strong>{k.displayName}</strong> wants to join
                </span>
              </div>
              <div className="knock-actions">
                <button
                  type="button"
                  className="knock-approve"
                  onClick={() => onApproveKnock(k.peerId)}
                >
                  Admit
                </button>
                <button
                  type="button"
                  className="knock-deny"
                  onClick={() => onDenyKnock(k.peerId)}
                >
                  Decline
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {shareError && (
        <div className="share-error-toast">
          <span>{shareError}</span>
          <button type="button" onClick={clearShareError} aria-label="Dismiss">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="room-body">
        <main
          className={`stage-container ${hasStageShare ? 'is-watching' : ''}`}
          ref={stageRef}
        >
          <div className="reaction-layer" aria-hidden="true">
            {floatingReactions.map((r) => (
              <span key={r.id} className="floating-emoji" style={{ left: `${r.left}%` }}>
                {r.emoji}
              </span>
            ))}
          </div>

          {hasStageShare ? (
            <div
              className={`theater-stage ${hudVisible ? 'hud-active' : ''}`}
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

              {isLocalSharer && localShareSource === 'screen' && (
                <div
                  className={`stage-top-badges hud-fade ${hudVisible ? 'is-visible' : ''}`}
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
                </div>
              )}

              <div
                className={`stage-corner-action hud-fade ${hudVisible ? 'is-visible' : ''}`}
                onClick={(e) => e.stopPropagation()}
              >
                {!isLocalSharer && (
                  <button
                    type="button"
                    className="stage-util-btn"
                    onClick={() => onSendReaction('❤️')}
                    aria-label="Send heart"
                    title="Send heart"
                  >
                    <Heart size={15} />
                  </button>
                )}
                <button
                  type="button"
                  className="stage-util-btn"
                  onClick={toggleFullscreen}
                  aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                  title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
                >
                  {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
                </button>
              </div>

              {showPip && (
                <div className="pip-stack is-right" onClick={(e) => e.stopPropagation()}>
                  {peerList.map((peer) => {
                    const pPalette = getUserCardPalette(
                      peer.displayName || peer.peerId,
                      selfPalette.index,
                    )
                    return (
                      <div key={peer.peerId} className="pip-card">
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
                      </div>
                    )
                  })}
                </div>
              )}

              {isLocalSharer && localShareSource === 'file' && (
                <div
                  className={`theater-hud hud-fade ${hudVisible ? 'is-visible' : ''}`}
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
                    <span className="time-code">{formatDuration(localMovieState.duration)}</span>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="idle-stage">
              <div className="video-grid">
                <div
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
                    <span className={`mic-badge ${micEnabled ? 'is-live' : ''}`}>
                      {micEnabled ? <Mic size={13} /> : <MicOff size={13} />}
                    </span>
                  </div>
                </div>

                {peerList.length === 0 ? (
                  <div className="participant-card waiting-card">
                    <div className="waiting-inner">
                      <button type="button" className="copy-invite-cta" onClick={copyLink}>
                        {copied ? <Check size={15} /> : <Copy size={15} />}
                        <span>{copied ? 'Link copied' : 'Copy invite link'}</span>
                      </button>
                      <p>Waiting for someone to join</p>
                    </div>
                  </div>
                ) : (
                  peerList.map((peer, idx) => {
                    const peerPalette = getUserCardPalette(
                      peer.displayName || peer.peerId,
                      (selfPalette.index + idx) % 6,
                    )
                    return (
                      <div
                        key={peer.peerId}
                        className="participant-card"
                        style={{
                          background: peerPalette.cardBg,
                          borderColor: peerPalette.cardBorder,
                        }}
                      >
                        {isHost && (
                          <button
                            type="button"
                            className="tile-remove-btn"
                            onClick={() => onRemovePeer?.(peer.peerId)}
                            aria-label={`Remove ${peer.displayName}`}
                            title={`Remove ${peer.displayName}`}
                          >
                            <UserX size={14} />
                          </button>
                        )}
                        {peer.camStream && peer.meta?.camEnabled !== false ? (
                          <StreamVideo stream={peer.camStream} muted className="tile-video" />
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
                          <span
                            className={`mic-badge ${peer.meta?.micEnabled !== false ? 'is-live' : ''}`}
                          >
                            {peer.meta?.micEnabled !== false ? (
                              <Mic size={13} />
                            ) : (
                              <MicOff size={13} />
                            )}
                          </span>
                        </div>
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          )}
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
        <div className="dock-pill">
          <button
            type="button"
            className={`dock-icon-btn ${micEnabled ? '' : 'is-muted'}`}
            onClick={onToggleMic}
            aria-label={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
            title={micEnabled ? 'Mute microphone (Alt+M)' : 'Unmute microphone (Alt+M)'}
          >
            {micEnabled ? <Mic size={19} /> : <MicOff size={19} />}
          </button>

          <button
            type="button"
            className={`dock-icon-btn ${camEnabled ? '' : 'is-muted'}`}
            onClick={onToggleCam}
            aria-label={camEnabled ? 'Turn camera off' : 'Turn camera on'}
            title={camEnabled ? 'Turn camera off' : 'Turn camera on'}
          >
            {camEnabled ? <Video size={19} /> : <VideoOff size={19} />}
          </button>

          <span className="dock-divider" aria-hidden="true" />

          {!localShareStream ? (
            <button
              type="button"
              className="dock-icon-btn is-primary"
              onClick={() => onStartScreenShare(shareMode, includeDeviceAudio)}
              aria-label="Share screen"
              title="Share screen"
            >
              <Monitor size={19} />
            </button>
          ) : (
            <button
              type="button"
              className="dock-icon-btn is-sharing-stop"
              onClick={onStopSharing}
              aria-label="Stop sharing"
              title="Stop sharing"
            >
              <MonitorOff size={19} />
            </button>
          )}

          <span className="dock-divider" aria-hidden="true" />

          <button
            type="button"
            className="dock-icon-btn"
            onClick={onActivateDecoy}
            aria-label="Hide screen"
            title="Hide screen (Double Esc)"
          >
            <EyeOff size={19} />
          </button>

          <button
            type="button"
            className={`dock-icon-btn ${chatOpen ? 'is-active' : ''}`}
            onClick={() => setChatOpen((v) => !v)}
            aria-label="Chat"
            title="Chat"
          >
            <MessageCircle size={19} />
            {unreadCount > 0 && <span className="unread-dot">{unreadCount}</span>}
          </button>

          <div className="more-menu-wrap">
            <button
              type="button"
              className={`dock-icon-btn ${showMoreMenu ? 'is-active' : ''}`}
              onClick={() => setShowMoreMenu((v) => !v)}
              aria-label="More options"
              title="More options"
            >
              <MoreHorizontal size={19} />
            </button>

            {showMoreMenu && (
              <div className="more-popover">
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
                    <span>
                      {roomLocked ? 'Unlock room' : 'Lock room'}
                    </span>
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
              </div>
            )}
          </div>

          <span className="dock-divider" aria-hidden="true" />

          <button
            type="button"
            className="dock-icon-btn is-leave"
            onClick={onLeave}
            aria-label="Leave call"
            title="Leave"
          >
            <PhoneOff size={19} />
          </button>
        </div>
      </footer>
    </div>
  )
}
