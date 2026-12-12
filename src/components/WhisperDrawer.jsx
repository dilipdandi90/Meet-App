import { useState, useRef, useEffect } from 'react'
import { Send, X, Lock } from 'lucide-react'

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

  if (!open) return null

  const submit = (e) => {
    e.preventDefault()
    const text = draft.trim()
    if (!text) return
    onSendMessage(text)
    setDraft('')
  }

  return (
    <aside className="whisper-drawer" aria-label="Private Chat">
      <div className="whisper-header">
        <div className="whisper-title">
          <Lock size={14} />
          <span>Private Chat</span>
        </div>
        <button type="button" className="icon-btn-sm" onClick={onClose} aria-label="Close chat">
          <X size={16} />
        </button>
      </div>

      <div className="whisper-reactions">
        {REACTIONS.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className="reaction-chip"
            onClick={() => onSendReaction(emoji)}
            title={`Send ${emoji}`}
          >
            {emoji}
          </button>
        ))}
      </div>

      <div className="whisper-messages" ref={listRef}>
        {messages.length === 0 ? (
          <div className="whisper-empty">
            Messages stay strictly between you and vanish when the room closes.
          </div>
        ) : (
          messages.map((m) => (
            <div key={m.id} className={`whisper-bubble ${m.isSelf ? 'is-self' : 'is-peer'}`}>
              <div className="whisper-meta">
                <span>{m.sender}</span>
                <span>{m.time}</span>
              </div>
              <div className="whisper-text">{m.text}</div>
            </div>
          ))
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
        <button type="submit" className="send-btn" aria-label="Send message">
          <Send size={15} />
        </button>
      </form>
    </aside>
  )
}
