import { useState, useRef, useEffect } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import { Send, X, Lock } from 'lucide-react'
import { SPRINGS } from '../lib/springs'

const REACTIONS = ['❤️', '🍿', '😂', '🥹', '🔥', '👏']

export default function WhisperDrawer({
  open,
  messages,
  onSendMessage,
  onSendReaction,
  onClose,
}) {
  const [draft, setDraft] = useState('')
  const listRef = useRef(null)

  useEffect(() => {
    if (open && listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight
    }
  }, [open, messages])

  const submit = (e) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    onSendMessage(text)
    setDraft('')
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.aside
          className="whisper-drawer"
          aria-label="Private Chat"
          initial={{ opacity: 0, x: 36 }}
          animate={{ opacity: 1, x: 0 }}
          exit={{ opacity: 0, x: 36 }}
          transition={SPRINGS.drawer}
        >
          <div className="whisper-header">
            <div className="whisper-title">
              <Lock size={14} />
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
                whileHover={{ scale: 1.18, y: -2 }}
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
                Messages stay strictly between you and vanish when the room closes.
              </div>
            ) : (
              <AnimatePresence initial={false}>
                {messages.map((m) => (
                  <motion.div
                    key={m.id}
                    className={`whisper-bubble ${m.isSelf ? 'is-self' : 'is-peer'}`}
                    initial={{ opacity: 0, y: 10, scale: 0.96 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={SPRINGS.snappy}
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

          <form className="whisper-input-row" onSubmit={submit}>
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Write a message..."
              maxLength={400}
            />
            <motion.button
              type="submit"
              className="send-btn"
              aria-label="Send message"
              whileTap={{ scale: 0.9 }}
            >
              <Send size={15} />
            </motion.button>
          </form>
        </motion.aside>
      )}
    </AnimatePresence>
  )
}
