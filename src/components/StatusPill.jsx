import { STATUS } from '../lib/schedule.js'

// Color-coded availability pill (FREE / PARTIAL / BUSY / TENTATIVE). `size="sm"`
// renders the compact chip used inside day cards and legends.
export function StatusPill({ status, size }) {
  const meta = STATUS[status] || STATUS.free
  return (
    <span className={`status-pill status-${meta.id} ${size === 'sm' ? 'status-sm' : ''}`}>
      {meta.label}
    </span>
  )
}
