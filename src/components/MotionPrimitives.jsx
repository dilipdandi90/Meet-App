import { useRef } from 'react'
import { motion } from 'motion/react'
import { EASE_SMOOTH } from '../lib/springs'

/**
 * ReactBits-inspired SpotlightCard + Motion FLIP layout card.
 * Smoothly animates enter/exit and position reflow without stretching video or avatars,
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
      layout="position"
      layoutId={layoutId}
      onPointerMove={handlePointerMove}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{
        layout: { duration: 0.28, ease: EASE_SMOOTH },
        opacity: { duration: 0.2, ease: 'easeOut' },
        scale: { duration: 0.24, ease: EASE_SMOOTH },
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
      whileHover={disabled ? undefined : { y: -1.5, scale: 1.05 }}
      whileTap={disabled ? undefined : { scale: 0.92 }}
      transition={{ duration: 0.15, ease: EASE_SMOOTH }}
    >
      {children}
    </motion.button>
  )
}
