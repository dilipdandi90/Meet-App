import { useState } from 'react'
import { motion } from 'motion/react'
import { Eye, Mic, MicOff, PhoneOff, Video, VideoOff, Volume2, VolumeX } from 'lucide-react'

const SHEET_TABS = ['Q4 Budget', 'Team Schedule', 'Expenses']

const INITIAL_ROWS = [
  ['Office Operations', '$12,400', '$11,900', '-4.0%', 'Approved', 'Operations'],
  ['Software Licenses', '$28,500', '$29,200', '+2.4%', 'Active', 'Finance'],
  ['Cloud Hosting', '$19,240', '$17,900', '-7.0%', 'On Track', 'Platform'],
  ['Marketing Campaigns', '$24,000', '$24,000', '0.0%', 'In Review', 'Growth'],
  ['Equipment & Hardware', '$8,450', '$9,100', '+7.7%', 'Pending', 'IT Support'],
  ['Travel & Events', '$14,600', '$13,200', '-9.6%', 'Updated', 'People'],
  ['Customer Support Tools', '$6,820', '$6,820', '0.0%', 'Renewed', 'Support'],
]

export default function WorkDecoyOverlay({
  decoyKind = 'spreadsheet',
  micEnabled,
  camEnabled,
  movieMuted,
  peerConnected,
  knocks = [],
  onApproveKnock,
  onDenyKnock,
  onToggleMic,
  onToggleCam,
  onToggleMovieMute,
  onExitDecoy,
  onLeave,
}) {
  const [activeTab, setActiveTab] = useState(0)
  const [selectedCell, setSelectedCell] = useState('B3')
  const [viewKind, setViewKind] = useState(decoyKind === 'doc' ? 'doc' : 'spreadsheet')
  const [controlsRevealed, setControlsRevealed] = useState(false)

  return (
    <motion.div
      className="decoy-overlay"
      role="region"
      aria-label="Workspace Document"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.12 }}
    >
      <header className="decoy-topbar">
        <div className="decoy-brand">
          <span className={`decoy-logo ${viewKind === 'doc' ? 'is-doc' : 'is-sheet'}`}>
            {viewKind === 'doc' ? 'D' : 'S'}
          </span>
          <div>
            <div className="decoy-doc-title">
              {viewKind === 'doc' ? 'Weekly Team Notes & Q4 Goals' : 'Q4_Budget_Planning.xlsx'}
            </div>
            <div className="decoy-menubar">
              <span>File</span>
              <span>Edit</span>
              <span>View</span>
              <span>Insert</span>
              <span>Format</span>
              <span>Tools</span>
            </div>
          </div>
        </div>

        <div className="decoy-top-actions">
          <button
            type="button"
            className="decoy-pill-btn"
            onClick={() => setViewKind((v) => (v === 'spreadsheet' ? 'doc' : 'spreadsheet'))}
          >
            {viewKind === 'spreadsheet' ? 'Open Notes' : 'Open Sheet'}
          </button>
          <span className="decoy-share-pill">Shared</span>
        </div>
      </header>

      {viewKind === 'spreadsheet' ? (
        <div className="decoy-sheet-wrap">
          <div className="decoy-formula-bar">
            <span className="decoy-cell-ref">{selectedCell}</span>
            <span className="decoy-fx">fx</span>
            <span className="decoy-formula-val">=SUM(C2:C8)</span>
          </div>

          <div className="decoy-table-scroll">
            <table className="decoy-table">
              <thead>
                <tr>
                  <th className="decoy-row-num" />
                  <th>Category</th>
                  <th>Last Quarter</th>
                  <th>Planned</th>
                  <th>Change</th>
                  <th>Status</th>
                  <th>Department</th>
                </tr>
              </thead>
              <tbody>
                {INITIAL_ROWS.map((row, rIdx) => (
                  <tr key={row[0]}>
                    <td className="decoy-row-num">{rIdx + 2}</td>
                    {row.map((cell, cIdx) => {
                      const ref = `${String.fromCharCode(65 + cIdx)}${rIdx + 2}`
                      const isSel = selectedCell === ref
                      return (
                        <td
                          key={ref}
                          className={isSel ? 'is-selected' : ''}
                          onClick={() => setSelectedCell(ref)}
                        >
                          {cell}
                        </td>
                      )
                    })}
                  </tr>
                ))}
                {Array.from({ length: 12 }).map((_, idx) => (
                  <tr key={`empty-${idx}`}>
                    <td className="decoy-row-num">{idx + 9}</td>
                    <td onClick={() => setSelectedCell(`A${idx + 9}`)} />
                    <td onClick={() => setSelectedCell(`B${idx + 9}`)} />
                    <td onClick={() => setSelectedCell(`C${idx + 9}`)} />
                    <td onClick={() => setSelectedCell(`D${idx + 9}`)} />
                    <td onClick={() => setSelectedCell(`E${idx + 9}`)} />
                    <td onClick={() => setSelectedCell(`F${idx + 9}`)} />
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="decoy-sheet-tabs">
            {SHEET_TABS.map((name, idx) => (
              <button
                key={name}
                type="button"
                className={`decoy-sheet-tab ${activeTab === idx ? 'is-active' : ''}`}
                onClick={() => setActiveTab(idx)}
              >
                {name}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="decoy-doc-wrap">
          <article className="decoy-doc-page">
            <h1>Weekly Team Notes &amp; Planning</h1>
            <p className="decoy-doc-meta">Updated a few minutes ago · Internal team document</p>
            <h2>Priorities for this week</h2>
            <ul>
              <li>Finalize Q4 budget allocations across operations and marketing.</li>
              <li>Review upcoming release milestones and schedule customer check-ins.</li>
              <li>Prepare summary slides for Friday afternoon team sync.</li>
            </ul>
            <h2>Action items</h2>
            <p>
              Please add any remaining line items to the shared spreadsheet before Thursday
              morning so finance can sign off on the final totals.
            </p>
          </article>
        </div>
      )}

      <footer
        className="decoy-statusbar"
        onMouseEnter={() => setControlsRevealed(true)}
        onMouseLeave={() => setControlsRevealed(false)}
      >
        <div className="decoy-status-left">
          <span className={`decoy-sync-dot ${peerConnected ? 'is-live' : ''}`} />
          <span>{peerConnected ? 'Synced · Saved just now' : 'Saved locally'}</span>
          {knocks.length > 0 && (
            <span className="decoy-knock-chip">
              <span>{knocks[0].displayName} waiting</span>
              <button
                type="button"
                className="decoy-knock-btn"
                onClick={() => onApproveKnock?.(knocks[0].peerId)}
              >
                Admit
              </button>
              <button
                type="button"
                className="decoy-knock-btn is-mute"
                onClick={() => onDenyKnock?.(knocks[0].peerId)}
              >
                ×
              </button>
            </span>
          )}
          <span className="decoy-hint-muted">Double-press Esc to go back</span>
        </div>

        <div className={`decoy-bg-controls ${controlsRevealed ? 'is-open' : ''}`}>
          <button
            type="button"
            className={`decoy-mini-btn ${micEnabled ? 'is-hot' : ''}`}
            onClick={onToggleMic}
            title={micEnabled ? 'Mute mic' : 'Unmute mic'}
          >
            {micEnabled ? <Mic size={14} /> : <MicOff size={14} />}
            <span>{micEnabled ? 'Mic on' : 'Muted'}</span>
          </button>

          <button
            type="button"
            className={`decoy-mini-btn ${camEnabled ? 'is-hot' : ''}`}
            onClick={onToggleCam}
            title={camEnabled ? 'Turn camera off' : 'Turn camera on'}
          >
            {camEnabled ? <Video size={14} /> : <VideoOff size={14} />}
          </button>

          <button
            type="button"
            className={`decoy-mini-btn ${!movieMuted ? 'is-hot' : ''}`}
            onClick={onToggleMovieMute}
            title={movieMuted ? 'Unmute movie' : 'Mute movie'}
          >
            {movieMuted ? <VolumeX size={14} /> : <Volume2 size={14} />}
          </button>

          <button
            type="button"
            className="decoy-mini-btn is-return"
            onClick={onExitDecoy}
          >
            <Eye size={14} />
            <span>Back to room</span>
          </button>

          <button
            type="button"
            className="decoy-mini-btn is-danger"
            onClick={onLeave}
            title="Leave room"
          >
            <PhoneOff size={14} />
          </button>
        </div>
      </footer>
    </motion.div>
  )
}
