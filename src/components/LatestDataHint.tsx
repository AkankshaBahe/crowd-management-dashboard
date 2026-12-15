import { formatDate } from '../lib/time'
import { Icon } from './Icon'

interface Props {
  date: string
  /** Most recent day with activity, once known. */
  target: string | null
  loading: boolean
  onJump: (d: string) => void
}

/** Shown when the selected day is empty; offers the most recent day that has activity. */
export function LatestDataHint({ date, target, loading, onJump }: Props) {
  return (
    <div className="banner banner-info" role="status">
      <Icon name="alert" size={16} />
      <span>
        No visitor activity recorded on {formatDate(date)}.
        {loading && ' Looking for the most recent day with data…'}
        {target && target !== date && ` Most recent activity: ${formatDate(target)}.`}
      </span>
      {target && target !== date && (
        <button className="btn btn-primary small" onClick={() => onJump(target)}>
          View {formatDate(target)}
        </button>
      )}
    </div>
  )
}
