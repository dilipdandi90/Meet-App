import { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  EyeOff,
  Lock,
  Mic,
  MicOff,
  RefreshCw,
  User,
  Users,
  Video,
  VideoOff,
} from 'lucide-react'
import { STEALTH_PRESETS } from '../lib/stealth'
import { getUserCardPalette } from '../lib/palette'
import {
  buildInviteUrl,
  generateRoomId,
  parseRoomIdFromInput,
} from '../lib/crypto'

export default function Lobby({
  hasInviteLink,
  initialRoomId,
  shareOrigin,
  displayName,
  setDisplayName,
  roomMode,
  setRoomMode,
  lockOnCreate,
  setLockOnCreate,
  stealthPreset,
  setStealthPreset,
  customTabTitle,
  setCustomTabTitle,
  maskUrl,
  setMaskUrl,
  autoMuteOnDecoy,
  setAutoMuteOnDecoy,
  preMicOn,
  preCamOn,
  previewStream,
  mediaError,
  onTogglePreMic,
  onTogglePreCam,
  onJoinRoom,
  joinError,
  isJoining,
}) {
  const [tab, setTab] = useState(hasInviteLink ? 'join' : 'create')
  const [createRoomId, setCreateRoomId] = useState(() => generateRoomId())
  const [joinLinkInput, setJoinLinkInput] = useState(initialRoomId || '')
  const [copied, setCopied] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const videoRef = useRef(null)

  useEffect(() => {
    const el = videoRef.current
    if (!el) return
    if (previewStream && preCamOn) {
      el.srcObject = previewStream
    } else {
      el.srcObject = null
    }
  }, [previewStream, preCamOn])

  const inviteUrl = shareOrigin ? buildInviteUrl(createRoomId, shareOrigin) : ''

  const handleCopyInvite = async () => {
    if (!inviteUrl) return
    try {
      await navigator.clipboard.writeText(inviteUrl)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // Ignore
    }
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    if (tab === 'create') {
      onJoinRoom({
        roomId: createRoomId,
        isCreating: true,
      })
    } else {
      const targetRoomId = hasInviteLink
        ? initialRoomId
        : parseRoomIdFromInput(joinLinkInput)
      onJoinRoom({
        roomId: targetRoomId,
        isCreating: false,
      })
    }
  }

  const activeTabLabel =
    customTabTitle.trim() ||
    STEALTH_PRESETS.find((p) => p.id === stealthPreset)?.label ||
    'Spreadsheet'

  const initialChar = displayName.trim().charAt(0).toUpperCase()
  const previewPalette = getUserCardPalette(displayName || 'self')

  return (
    <div className="lobby-shell">
      <header className="lobby-header">
        <div className="brand-mark">
          <span className="brand-wordmark">Velvet</span>
        </div>

        <button
          type="button"
          className="stealth-link-btn"
          onClick={() => setShowAdvanced((v) => !v)}
          title="Change how this browser tab appears"
        >
          <EyeOff size={14} />
          <span>Tab: {activeTabLabel}</span>
        </button>
      </header>

      <main className="lobby-grid">
        {/* Left: Camera preview with Meet-style icon-only mic/cam controls */}
        <section className="lobby-preview-panel" aria-label="Video preview">
          <div
            className="preview-stage"
            style={
              !(previewStream && preCamOn)
                ? {
                    background: previewPalette.cardBg,
                    borderColor: previewPalette.cardBorder,
                  }
                : undefined
            }
          >
            {previewStream && preCamOn ? (
              <video ref={videoRef} autoPlay playsInline muted className="preview-video" />
            ) : (
              <div className="preview-off">
                <div
                  className="avatar-circle"
                  style={{
                    background: previewPalette.avatarBg,
                    borderColor: previewPalette.cardBorder,
                    color: previewPalette.avatarInk,
                  }}
                >
                  {initialChar || <User size={24} />}
                </div>
                {mediaError && <p className="media-note">{mediaError}</p>}
              </div>
            )}

            <div className="preview-overlay-controls">
              <button
                type="button"
                className={`circle-media-btn ${preMicOn ? 'is-on' : 'is-off'}`}
                onClick={onTogglePreMic}
                aria-label={preMicOn ? 'Mute microphone' : 'Unmute microphone'}
                title={preMicOn ? 'Mute microphone' : 'Unmute microphone'}
              >
                {preMicOn ? <Mic size={18} /> : <MicOff size={18} />}
              </button>

              <button
                type="button"
                className={`circle-media-btn ${preCamOn ? 'is-on' : 'is-off'}`}
                onClick={onTogglePreCam}
                aria-label={preCamOn ? 'Turn off camera' : 'Turn on camera'}
                title={preCamOn ? 'Turn off camera' : 'Turn on camera'}
              >
                {preCamOn ? <Video size={18} /> : <VideoOff size={18} />}
              </button>
            </div>
          </div>
        </section>

        {/* Right: Clean direct room form */}
        <form className="lobby-card" onSubmit={handleSubmit}>
          <div className="mode-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'create'}
              className={`mode-tab ${tab === 'create' ? 'is-active' : ''}`}
              onClick={() => setTab('create')}
            >
              New room
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'join'}
              className={`mode-tab ${tab === 'join' ? 'is-active' : ''}`}
              onClick={() => setTab('join')}
            >
              Join with link
            </button>
          </div>

          <div className="field-group">
            <label htmlFor="display-name">Name</label>
            <input
              id="display-name"
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Enter your name"
              autoComplete="off"
              maxLength={28}
              required
            />
          </div>

          {tab === 'create' ? (
            <div className="simple-invite-row">
              <button
                type="button"
                className="copy-link-wide"
                onClick={handleCopyInvite}
                disabled={!inviteUrl}
              >
                {copied ? <Check size={15} /> : <Copy size={15} />}
                <span>{copied ? 'Link copied' : 'Copy invite link'}</span>
              </button>
              <button
                type="button"
                className="ghost-icon-btn"
                onClick={() => setCreateRoomId(generateRoomId())}
                aria-label="New link"
                title="New link"
              >
                <RefreshCw size={15} />
              </button>
            </div>
          ) : hasInviteLink ? (
            <div className="invite-ready-pill">
              <Lock size={14} />
              <span>Ready to ask to join</span>
            </div>
          ) : (
            <div className="field-group">
              <label htmlFor="room-link">Invite link</label>
              <input
                id="room-link"
                type="text"
                value={joinLinkInput}
                onChange={(e) => setJoinLinkInput(e.target.value)}
                placeholder="Paste invite link"
                required
              />
            </div>
          )}

          <div className="accordion-box">
            <button
              type="button"
              className="accordion-trigger"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
            >
              <span>Options</span>
              {showAdvanced ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
            </button>

            {showAdvanced && (
              <div className="accordion-body">
                <div className="field-group">
                  <label>Browser tab</label>
                  <div className="preset-chips">
                    {STEALTH_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        className={`preset-chip ${stealthPreset === preset.id ? 'is-active' : ''}`}
                        onClick={() => setStealthPreset(preset.id)}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={customTabTitle}
                    onChange={(e) => setCustomTabTitle(e.target.value)}
                    placeholder="Custom tab title"
                    maxLength={70}
                  />
                </div>

                {tab === 'create' && (
                  <div className="split-options">
                    <div className="field-group">
                      <label>Size</label>
                      <div className="segmented">
                        <button
                          type="button"
                          className={roomMode === 'couple' ? 'is-active' : ''}
                          onClick={() => setRoomMode('couple')}
                        >
                          <Users size={13} /> 2 people
                        </button>
                        <button
                          type="button"
                          className={roomMode === 'group' ? 'is-active' : ''}
                          onClick={() => setRoomMode('group')}
                        >
                          Up to 6
                        </button>
                      </div>
                    </div>

                    <div className="field-group">
                      <label>Entry</label>
                      <button
                        type="button"
                        className={`toggle-chip ${lockOnCreate ? 'is-on' : ''}`}
                        onClick={() => setLockOnCreate((v) => !v)}
                      >
                        <Lock size={13} />
                        <span>{lockOnCreate ? 'Ask to join' : 'Open'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <div className="stealth-toggles">
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={maskUrl}
                      onChange={(e) => setMaskUrl(e.target.checked)}
                    />
                    <span>Clean URL after joining</span>
                  </label>
                  <label className="check-row">
                    <input
                      type="checkbox"
                      checked={autoMuteOnDecoy}
                      onChange={(e) => setAutoMuteOnDecoy(e.target.checked)}
                    />
                    <span>Silence movie when hiding screen</span>
                  </label>
                </div>
              </div>
            )}
          </div>

          {joinError && <div className="error-banner">{joinError}</div>}

          <button type="submit" className="primary-cta" disabled={isJoining}>
            {isJoining
              ? 'Connecting...'
              : tab === 'create'
                ? 'Start room'
                : 'Ask to join'}
          </button>
        </form>
      </main>
    </div>
  )
}
