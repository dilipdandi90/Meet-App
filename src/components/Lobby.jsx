import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, LayoutGroup, motion } from 'motion/react'
import {
  Check,
  ChevronDown,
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
import { buildInviteUrl, generateRoomId, parseRoomIdFromInput } from '../lib/crypto'
import { SPRINGS } from '../lib/springs'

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
    <motion.div
      className="lobby-shell"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.2 }}
    >
      <motion.header
        className="lobby-header"
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={SPRINGS.gentle}
      >
        <div className="brand-mark">
          <span className="brand-wordmark">Velvet</span>
        </div>

        <motion.button
          type="button"
          className="stealth-link-btn"
          onClick={() => setShowAdvanced((v) => !v)}
          title="Change how this browser tab appears"
          whileHover={{ y: -1 }}
          whileTap={{ scale: 0.96 }}
        >
          <EyeOff size={14} />
          <span>Tab: {activeTabLabel}</span>
        </motion.button>
      </motion.header>

      <main className="lobby-grid">
        {/* Left: Camera preview */}
        <motion.section
          className="lobby-preview-panel"
          aria-label="Video preview"
          initial={{ opacity: 0, y: 16, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...SPRINGS.gentle, delay: 0.04 }}
        >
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
                <motion.div
                  key={initialChar || 'empty'}
                  className="avatar-circle"
                  initial={{ scale: 0.88, opacity: 0.7 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={SPRINGS.pop}
                  style={{
                    background: previewPalette.avatarBg,
                    borderColor: previewPalette.cardBorder,
                    color: previewPalette.avatarInk,
                  }}
                >
                  {initialChar || <User size={24} />}
                </motion.div>
                <AnimatePresence>
                  {mediaError && (
                    <motion.p
                      className="media-note"
                      initial={{ opacity: 0, y: 4 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0 }}
                    >
                      {mediaError}
                    </motion.p>
                  )}
                </AnimatePresence>
              </div>
            )}

            <div className="preview-overlay-controls">
              <motion.button
                type="button"
                className={`circle-media-btn ${preMicOn ? 'is-on' : 'is-off'}`}
                onClick={onTogglePreMic}
                aria-label={preMicOn ? 'Mute microphone' : 'Unmute microphone'}
                title={preMicOn ? 'Mute microphone' : 'Unmute microphone'}
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.9 }}
                transition={SPRINGS.snappy}
              >
                {preMicOn ? <Mic size={18} /> : <MicOff size={18} />}
              </motion.button>

              <motion.button
                type="button"
                className={`circle-media-btn ${preCamOn ? 'is-on' : 'is-off'}`}
                onClick={onTogglePreCam}
                aria-label={preCamOn ? 'Turn off camera' : 'Turn on camera'}
                title={preCamOn ? 'Turn off camera' : 'Turn on camera'}
                whileHover={{ scale: 1.08 }}
                whileTap={{ scale: 0.9 }}
                transition={SPRINGS.snappy}
              >
                {preCamOn ? <Video size={18} /> : <VideoOff size={18} />}
              </motion.button>
            </div>
          </div>
        </motion.section>

        {/* Right: Clean direct room form */}
        <motion.form
          className="lobby-card"
          onSubmit={handleSubmit}
          initial={{ opacity: 0, y: 18, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ ...SPRINGS.gentle, delay: 0.08 }}
        >
          <LayoutGroup id="lobby-tabs">
            <div className="mode-tabs" role="tablist">
              {[
                { id: 'create', label: 'New room' },
                { id: 'join', label: 'Join with link' },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  className={`mode-tab ${tab === t.id ? 'is-active' : ''}`}
                  onClick={() => setTab(t.id)}
                >
                  {tab === t.id && (
                    <motion.span
                      layoutId="lobby-tab-pill"
                      className="mode-tab-pill"
                      transition={SPRINGS.snappy}
                    />
                  )}
                  <span className="mode-tab-label">{t.label}</span>
                </button>
              ))}
            </div>
          </LayoutGroup>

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

          <AnimatePresence mode="wait" initial={false}>
            {tab === 'create' ? (
              <motion.div
                key="create-tab"
                className="simple-invite-row"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <motion.button
                  type="button"
                  className="copy-link-wide"
                  onClick={handleCopyInvite}
                  disabled={!inviteUrl}
                  whileTap={{ scale: 0.98 }}
                >
                  {copied ? <Check size={15} /> : <Copy size={15} />}
                  <span>{copied ? 'Link copied' : 'Copy invite link'}</span>
                </motion.button>
                <motion.button
                  type="button"
                  className="ghost-icon-btn"
                  onClick={() => setCreateRoomId(generateRoomId())}
                  aria-label="New link"
                  title="New link"
                  whileTap={{ rotate: 90, scale: 0.92 }}
                  transition={SPRINGS.snappy}
                >
                  <RefreshCw size={15} />
                </motion.button>
              </motion.div>
            ) : hasInviteLink ? (
              <motion.div
                key="join-ready"
                className="invite-ready-pill"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <Lock size={14} />
                <span>Ready to ask to join</span>
              </motion.div>
            ) : (
              <motion.div
                key="join-input"
                className="field-group"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.16 }}
              >
                <label htmlFor="room-link">Invite link</label>
                <input
                  id="room-link"
                  type="text"
                  value={joinLinkInput}
                  onChange={(e) => setJoinLinkInput(e.target.value)}
                  placeholder="Paste invite link"
                  required
                />
              </motion.div>
            )}
          </AnimatePresence>

          <div className="accordion-box">
            <button
              type="button"
              className="accordion-trigger"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
            >
              <span>Options</span>
              <motion.span
                animate={{ rotate: showAdvanced ? 180 : 0 }}
                transition={{ duration: 0.2 }}
                style={{ display: 'inline-flex' }}
              >
                <ChevronDown size={15} />
              </motion.span>
            </button>

            <AnimatePresence initial={false}>
              {showAdvanced && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                  style={{ overflow: 'hidden' }}
                >
                  <div className="accordion-body">
                    <div className="field-group">
                      <label>Browser tab</label>
                      <div className="preset-chips">
                        {STEALTH_PRESETS.map((preset) => (
                          <motion.button
                            key={preset.id}
                            type="button"
                            className={`preset-chip ${stealthPreset === preset.id ? 'is-active' : ''}`}
                            onClick={() => setStealthPreset(preset.id)}
                            whileTap={{ scale: 0.94 }}
                          >
                            {preset.label}
                          </motion.button>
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
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <AnimatePresence>
            {joinError && (
              <motion.div
                className="error-banner"
                initial={{ opacity: 0, y: -4, scale: 0.98 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, scale: 0.97 }}
              >
                {joinError}
              </motion.div>
            )}
          </AnimatePresence>

          <motion.button
            type="submit"
            className="primary-cta"
            disabled={isJoining}
            whileHover={isJoining ? undefined : { y: -1 }}
            whileTap={isJoining ? undefined : { scale: 0.98 }}
            transition={SPRINGS.snappy}
          >
            {isJoining
              ? 'Connecting...'
              : tab === 'create'
                ? 'Start room'
                : 'Ask to join'}
          </motion.button>
        </motion.form>
      </main>
    </motion.div>
  )
}
