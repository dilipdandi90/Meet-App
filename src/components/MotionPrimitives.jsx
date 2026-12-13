import { useRef } from 'react'
import { motion } from 'motion/react'
import { SPRINGS } from '../lib/springs'

/**
 * ReactBits-inspired SpotlightCard + Motion FLIP layout card.
 * Smoothly animates enter/exit and grid resize/reflow when participants join or leave,
 * while rendering a lightweight CSS-var radial spotlight on pointer hover.
 */
export function SpotlightParticipantCard({
  children,
  className = '',
  style,
  layoutId,
}) {
  const cardRef = useRef(null)

  const handlePointerMove = (e) => {
    const el = cardRef.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    el.style.setProperty('--spot-x', `${e.clientX - rect.left}px`)
    el.style.setProperty('--spot-y', `${e.clientY - rect.top}px`)
  }

  return (
    <motion.div
      ref={cardRef}
      layout
      layoutId={layoutId}
      onPointerMove={handlePointerMove}
      initial={{ opacity: 0, scale: 0.88, y: 14 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.84, y: 10 }}
      transition={{
        layout: SPRINGS.card,
        opacity: { duration: 0.22 },
        scale: SPRINGS.card,
        y: SPRINGS.card,
      }}
      className={`spotlight-card ${className}`}
      style={style}
    >
      <div className="spotlight-sheen" aria-hidden="true" />
      {children}
    </motion.div>
  )
}

/**
 * Tactile spring button for bottom control dock and preview media toggles.
 */
export function SpringIconButton({
  children,
  className = '',
  onClick,
  ariaLabel,
  title,
  disabled = false,
}) {
  return (
    <motion.button
      type="button"
      className={className}
      onClick={onClick}
      aria-label={ariaLabel}
      title={title}
      disabled={disabled}
      whileHover={disabled ? undefined : { y: -2, scale: 1.06 }}
      whileTap={disabled ? undefined : { scale: 0.91 }}
      transition={SPRINGS.snappy}
    >
      {children}
    </motion.button>
  )
}
