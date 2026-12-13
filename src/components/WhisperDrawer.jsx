import { useState, useRef, useEffect } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Send, X, Lock } from 'lucide-react'
import { SPRINGS, useCompactDrawer } from '../lib/springs'

const REACTIONS = ['❤️', '🍿', '😂', '🥹', '🔥', '👏']
const QUICK_MESSAGES = ['Okay', 'Start it', 'Stop it', "I'm watching", 'Wait a sec']

export default function WhisperDrawer({
  open,
  messages,
  onSendMessage,
  onSendReaction,
  onClose,
}) {
  const [draft, setDraft] = useState('')
  const listRef = useRef(null)
  const textareaRef = useRef(null)
  const isCompact = useCompactDrawer()

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [open, messages])

  const resizeInput = (el) => {
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }

  const sendCurrentDraft = () => {
    const text = draft.trim()
    if (!text) return
    onSendMessage(text)
    setDraft('')
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
    }
  }

  const submit = (e) => {
    e.preventDefault()
    sendCurrentDraft()
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendCurrentDraft()
    }
  }

  const canSend = Boolean(draft.trim())

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          className="whisper-drawer"
          aria-label="Private Chat"
          initial={isCompact ? { opacity: 0, x: '100%' } : { width: 0, opacity: 0.5 }}
          animate={isCompact ? { opacity: 1, x: 0 } : { width: 328, opacity: 1 }}
          exit={isCompact ? { opacity: 0, x: '100%' } : { width: 0, opacity: 0.4 }}
          transition={SPRINGS.drawer}
        >
          <div className="drawer-inner">
            <div className="whisper-header">
              <div className="whisper-title">
                <span className="whisper-title-icon">
                  <Lock size={13} />
                </span>
                <span>Private Chat</span>
              </div>
              <motion.button
                type="button"
                className="icon-btn-sm"
                onClick={onClose}
                aria-label="Close chat"
                whileTap={{ scale: 0.88 }}
              >
                <X size={16} />
              </motion.button>
            </div>

            <div className="whisper-reactions">
              {REACTIONS.map((emoji) => (
                <motion.button
                  key={emoji}
                  type="button"
                  className="reaction-chip"
                  onClick={() => onSendReaction(emoji)}
                  title={`Send ${emoji}`}
                  whileHover={{ scale: 1.14, y: -2 }}
                  whileTap={{ scale: 0.86 }}
                  transition={SPRINGS.pop}
                >
                  {emoji}
                </motion.button>
              ))}
            </div>

            <div className="whisper-messages" ref={listRef}>
              {messages.length === 0 ? (
                <div className="whisper-empty">
                  <div className="whisper-empty-badge" aria-hidden="true">
                    <Lock size={18} />
                  </div>
                  <p>Messages stay strictly between you and vanish when the room closes.</p>
                </div>
              ) : (
                <AnimatePresence initial={false}>
                  {messages.map((m) => (
                    <motion.div
                      key={m.id}
                      className={`whisper-bubble ${m.isSelf ? 'is-self' : 'is-peer'}`}
                      initial={{ opacity: 0, y: 8 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={SPRINGS.gentle}
                    >
                      <div className="whisper-meta">
                        <span>{m.sender}</span>
                        <span>{m.time}</span>
                      </div>
                      <div className="whisper-text">{m.text}</div>
                    </motion.div>
                  ))}
                </AnimatePresence>
              )}
            </div>

            <div className="whisper-quick-row" aria-label="Quick replies">
              {QUICK_MESSAGES.map((text) => (
                <motion.button
                  key={text}
                  type="button"
                  className="quick-msg-chip"
                  onClick={() => onSendMessage(text)}
                  whileTap={{ scale: 0.94 }}
                  transition={SPRINGS.pop}
                >
                  {text}
                </motion.button>
              ))}
            </div>

            <form className="whisper-input-row" onSubmit={submit}>
              <div className="whisper-composer">
                <textarea
                  ref={textareaRef}
                  rows={1}
                  value={draft}
                  onChange={(e) => {
                    setDraft(e.target.value)
                    resizeInput(e.target)
                  }}
                  onKeyDown={handleKeyDown}
                  placeholder="Write a message..."
                  maxLength={400}
                />
                <motion.button
                  type="submit"
                  className={`send-btn ${canSend ? 'is-ready' : ''}`}
                  disabled={!canSend}
                  aria-label="Send message"
                  whileTap={canSend ? { scale: 0.9 } : undefined}
                >
                  <Send size={15} />
                </motion.button>
              </div>
            </form>
          </div>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
