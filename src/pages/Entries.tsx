import { useEffect, useMemo, useState } from 'react'
import { api } from '../api/endpoints'
import { Icon } from '../components/Icon'
import { LatestDataHint } from '../components/LatestDataHint'
import { PageHeader } from '../components/Layout'
import { useDashboard } from '../live/DashboardContext'
import { dayWindows, formatDate, parseLocal } from '../lib/time'
import { useAsync } from '../lib/useAsync'
import { useLatestActivity } from '../lib/useLatestActivity'

const PAGE_SIZES = [10, 25, 50, 100]

function initials(name: string) {
  return name
    .replace(/^(mr|mrs|ms|miss|dr)\.?\s+/i, '')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
}

/** "30/10/2026 19:36:04" -> "7:36 PM" */
function clock(local: string | null | undefined) {
  const p = parseLocal(local)
  if (!p) return '--'
  const [h, m] = p.time.split(':').map(Number)
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

/** 31.02 min -> "00:31" (hh:mm) */
function hhmm(min: number | null) {
  if (min == null) return '--'
  const total = Math.round(min)
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

export function Entries() {
  const { site, date, setDate } = useDashboard()
  const siteId = site?.siteId ?? ''
  const tz = site?.timezone ?? 'UTC'
  const [pageSize, setPageSize] = useState(10)
  const [page, setPage] = useState(1)
  const win = useMemo(() => dayWindows(date, tz), [date, tz])

  useEffect(() => {
    setPage(1)
  }, [siteId, date, pageSize])

  const [emptyDay, setEmptyDay] = useState(false)
  const activity = useLatestActivity({ siteId, tz, date, isToday: win.isToday, emptyDay })
  const { todayEmpty, waiting } = activity

  const res = useAsync(
    (signal) => api.entryExit({ siteId, ...win.current, pageSize, pageNumber: page }, signal),
    [siteId, win, pageSize, page],
    !waiting && !todayEmpty,
  )
  const loading = waiting || res.loading
  const data = res.data
  const noRecords = todayEmpty || (!loading && !res.error && data?.totalRecords === 0)
  useEffect(() => {
    setEmptyDay(noRecords)
  }, [noRecords])
  const totalPages = Math.max(data?.totalPages ?? 1, 1)
  const total = data?.totalRecords ?? 0
  const start = total ? (page - 1) * pageSize + 1 : 0
  const end = Math.min(page * pageSize, total)

  return (
    <div className="page">
      <PageHeader title="Crowd Entries" />

      {noRecords && <LatestDataHint date={date} target={activity.latestDate} loading={activity.loading} onJump={setDate} />}

      <section className="card table-card">
        <div className="table-scroll">
          <table className="table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Sex</th>
                <th>Zone</th>
                <th>Entry</th>
                <th>Exit</th>
                <th>Dwell Time</th>
              </tr>
            </thead>
            <tbody aria-busy={loading}>
              {loading &&
                Array.from({ length: Math.min(pageSize, 10) }, (_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 6 }, (__, j) => (
                      <td key={j}>
                        <span className="skeleton skeleton-line" />
                      </td>
                    ))}
                  </tr>
                ))}
              {!loading && res.error && (
                <tr>
                  <td colSpan={6} className="state-cell">
                    <p>{res.error}</p>
                    <button className="btn btn-outline small" onClick={res.reload}>
                      <Icon name="refresh" size={14} /> Retry
                    </button>
                  </td>
                </tr>
              )}
              {noRecords && (
                <tr>
                  <td colSpan={6} className="state-cell">
                    No entries recorded for {formatDate(date)}. Pick another date with the calendar above.
                  </td>
                </tr>
              )}
              {!loading &&
                !res.error &&
                data?.records.map((r) => (
                  <tr key={`${r.personId}-${r.entryUtc}`}>
                    <td>
                      <div className="person">
                        <span className={`avatar avatar-${r.gender ?? 'x'}`} aria-hidden="true">
                          {initials(r.personName)}
                        </span>
                        {r.personName}
                      </div>
                    </td>
                    <td className="cap">{r.gender ?? '--'}</td>
                    <td>
                      <span className={`zone-chip zone-${r.severity}`}>
                        {r.zoneName.replace(site?.name ?? '', '').replace(/zone/i, '').trim().toLowerCase() || r.zoneName}
                      </span>
                    </td>
                    <td>{clock(r.entryLocal)}</td>
                    <td>{r.exitLocal ? clock(r.exitLocal) : <span className="inside">Inside</span>}</td>
                    <td>{hhmm(r.dwellMinutes)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="pager">
        <span className="pager-info">
          {total ? `${start.toLocaleString()}–${end.toLocaleString()} of ${total.toLocaleString()}` : loading ? 'Loading…' : '0 records'}
        </span>
        <Pagination page={page} totalPages={totalPages} onChange={setPage} disabled={loading} />
        <label className="pager-size">
          Rows
          <select value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))}>
            {PAGE_SIZES.map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
      </footer>
    </div>
  )
}

function Pagination({ page, totalPages, onChange, disabled }: { page: number; totalPages: number; onChange: (p: number) => void; disabled?: boolean }) {
  const pages = useMemo(() => {
    const set = new Set([1, 2, 3, page - 1, page, page + 1, totalPages].filter((p) => p >= 1 && p <= totalPages))
    const sorted = [...set].sort((a, b) => a - b)
    const out: (number | '…')[] = []
    sorted.forEach((p, i) => {
      if (i && p - sorted[i - 1] > 1) out.push('…')
      out.push(p)
    })
    return out
  }, [page, totalPages])

  return (
    <nav className="pagination" aria-label="Pagination">
      <button className="pg-arrow" onClick={() => onChange(page - 1)} disabled={disabled || page <= 1} aria-label="Previous page">
        <Icon name="chevLeft" size={16} />
      </button>
      {pages.map((p, i) =>
        p === '…' ? (
          <span key={`e${i}`} className="pg-ellipsis">
            …
          </span>
        ) : (
          <button key={p} className={`pg ${p === page ? 'active' : ''}`} aria-current={p === page ? 'page' : undefined} onClick={() => onChange(p)} disabled={disabled}>
            {p.toLocaleString()}
          </button>
        ),
      )}
      <button className="pg-arrow" onClick={() => onChange(page + 1)} disabled={disabled || page >= totalPages} aria-label="Next page">
        <Icon name="chevRight" size={16} />
      </button>
    </nav>
  )
}
