import type { ChipStatus } from '../hdl/tester'

export const STATUS_INFO: Record<ChipStatus | 'pending', { icon: string; label: string; short: string }> = {
  pass: { icon: '✓', short: 'Tests passed', label: 'Every row of the truth table is correct' },
  fail: { icon: '✗', short: 'Tests failed', label: 'Some rows do not match the expected values' },
  error: { icon: '!', short: 'Errors', label: 'The chip has errors and cannot be simulated' },
  auto: { icon: '◇', short: 'Computed table', label: 'Computed table only: no expected values to check' },
  none: { icon: '·', short: 'No truth table', label: 'No truth table' },
  pending: { icon: '…', short: 'Checking', label: 'Checking…' },
}

export function StatusIcon({ status }: { status?: ChipStatus }) {
  const s = status ?? 'pending'
  return (
    <span className={`status ${s}`} title={STATUS_INFO[s].label}>
      {STATUS_INFO[s].icon}
    </span>
  )
}
