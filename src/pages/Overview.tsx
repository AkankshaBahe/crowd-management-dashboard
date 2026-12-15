import { useEffect, useMemo, useState } from 'react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { api } from '../api/endpoints'
import type { DemographicsBucket, OccupancyBucket } from '../api/types'
import { ChartCard, LegendItem } from '../components/ChartCard'
import { Icon } from '../components/Icon'
import { LatestDataHint } from '../components/LatestDataHint'
import { PageHeader } from '../components/Layout'
import { Kpi, pctChange } from '../components/StatCard'
import { useDashboard } from '../live/DashboardContext'
import { useLive } from '../live/LiveContext'
import { dayWindows, parseLocal } from '../lib/time'
import { useAsync } from '../lib/useAsync'
import { useLatestActivity } from '../lib/useLatestActivity'

const C = {
  occupancy: '#4f9a92',
  male: '#6a9c96',
  female: '#b3dcd7',
  grid: '#eceff1',
  axis: '#5f6b72',
  live: '#c0392b',
}

/** "08:00" -> "8:00" (as on the design's axis) */
const hourLabel = (b: { local: string }) => (parseLocal(b.local)?.time ?? '').replace(/^0(\d)/, '$1')
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 0 })

/** 8.5 min -> "08min 30sec" */
function dwellText(min: number) {
  const total = Math.round(min * 60)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}h ${pad(m)}min` : `${pad(m)}min ${pad(s)}sec`
}

export function Overview() {
  const { site, date, setDate } = useDashboard()
  const { occupancy: liveOcc, onAlert } = useLive()
  const siteId = site?.siteId ?? ''
  const tz = site?.timezone ?? 'UTC'

  // Freeze "now" per selection so requests aren't re-issued on every render.
  const win = useMemo(() => dayWindows(date, tz), [date, tz])
  const q = { siteId, ...win.current }
  const qPrev = { siteId, ...win.previous }
  const deps = [siteId, win]
  const ready = !!siteId

  const [emptyDay, setEmptyDay] = useState(false)
  const activity = useLatestActivity({ siteId, tz, date, isToday: win.isToday, emptyDay })
  const { todayEmpty, waiting } = activity
  const load = !waiting && !todayEmpty

  const footfall = useAsync((s) => api.footfall(q, s), deps, load)
  const occ = useAsync((s) => api.occupancy(q, s), deps, load)
  const dwell = useAsync((s) => api.dwell(q, s), deps, load)
  const demo = useAsync((s) => api.demographics(q, s), deps, load)
  const footfallPrev = useAsync((s) => api.footfall(qPrev, s), deps, load)
  const occPrev = useAsync((s) => api.occupancy(qPrev, s), deps, load)
  const dwellPrev = useAsync((s) => api.dwell(qPrev, s), deps, load)

  // Live entries since the page loaded (today only) keep footfall current without polling.
  const [liveEntries, setLiveEntries] = useState(0)
  useEffect(() => {
    setLiveEntries(0)
  }, [siteId, win])
  useEffect(
    () =>
      onAlert((a) => {
        if (win.isToday && a.siteId === siteId && a.action === 'entry') setLiveEntries((n) => n + 1)
      }),
    [onAlert, siteId, win],
  )

  const occBuckets = useMemo(() => (occ.data?.buckets ?? []).filter((b) => b.utc < win.current.toUtc), [occ.data, win])
  const demoBuckets = useMemo(() => (demo.data?.buckets ?? []).filter((b) => b.utc < win.current.toUtc), [demo.data, win])

  // Live occupancy: socket value today, else the latest hourly average; compared with the same hour yesterday.
  const live = win.isToday ? liveOcc[siteId] : undefined
  // Latest hour with recorded activity (the simulator can stop mid-day).
  let lastIdx = occBuckets.length - 1
  while (lastIdx > 0 && !occBuckets[lastIdx].avg) lastIdx--
  const lastBucket = occBuckets[lastIdx]
  const prevSameHour = occPrev.data?.buckets[lastIdx]
  const occValue = live ? live.total : lastBucket ? Math.round(lastBucket.avg) : null

  const footfallValue = todayEmpty ? liveEntries : footfall.data ? footfall.data.footfall + liveEntries : null
  const against = win.isToday ? 'yesterday' : 'previous day'

  const totals = demoBuckets.reduce((t, b) => ({ male: t.male + b.male, female: t.female + b.female }), { male: 0, female: 0 })
  const demoTotal = totals.male + totals.female
  const pctOf = (n: number) => (demoTotal ? `${Math.round((n / demoTotal) * 100)}%` : '0%')

  const zeroFootfall = !footfall.loading && footfall.data?.footfall === 0
  useEffect(() => {
    setEmptyDay(zeroFootfall)
  }, [zeroFootfall])
  const noActivity = !liveEntries && (zeroFootfall || todayEmpty)

  return (
    <div className="page">
      <PageHeader title="Overview" />

      {ready && noActivity && <LatestDataHint date={date} target={activity.latestDate} loading={activity.loading} onJump={setDate} />}

      <h2 className="section-title">Occupancy</h2>
      <div className="kpi-row">
        <div className="card kpi-group">
          <Kpi
            title={win.isToday ? 'Live Occupancy' : 'Occupancy'}
            loading={!live && (waiting || occ.loading)}
            error={!live ? occ.error : null}
            value={occValue == null ? '—' : fmt(occValue)}
            badge={live ? <span className="live-tag">LIVE</span> : null}
            delta={occValue == null ? null : { pct: pctChange(occValue, prevSameHour?.avg), against }}
            note={!live && lastBucket ? `Last recorded at ${hourLabel(lastBucket)}` : undefined}
          />
          <Kpi
            title={win.isToday ? "Today's Footfall" : 'Footfall'}
            loading={waiting || footfall.loading}
            error={footfall.error}
            value={footfallValue == null ? '—' : fmt(footfallValue)}
            delta={{ pct: footfallPrev.loading ? null : pctChange(footfallValue, footfallPrev.data?.footfall), against }}
          />
        </div>
        <div className="card kpi-group">
          <Kpi
            title="Avg Dwell Time"
            loading={waiting || dwell.loading}
            error={dwell.error}
            value={dwell.data?.dwellRecords ? dwellText(dwell.data.avgDwellMinutes) : '—'}
            delta={{
              pct:
                dwell.data?.dwellRecords && dwellPrev.data?.dwellRecords
                  ? pctChange(dwell.data.avgDwellMinutes, dwellPrev.data.avgDwellMinutes)
                  : null,
              against,
            }}
          />
        </div>
      </div>

      <ChartCard
        title="Overall Occupancy"
        loading={waiting || occ.loading}
        error={occ.error}
        onRetry={occ.reload}
        empty={!occBuckets.some((b) => b.avg > 0)}
        legend={<LegendItem color={C.occupancy} label="Occupancy" />}
        height={300}
      >
        <OccupancyChart data={occBuckets} liveAt={win.isToday && occBuckets.length ? hourLabel(occBuckets[occBuckets.length - 1]) : null} />
      </ChartCard>

      <h2 className="section-title">Demographics</h2>
      <div className="demo-row">
        <ChartCard title="Chart of Demographics" loading={waiting || demo.loading} error={demo.error} onRetry={demo.reload} empty={!demoTotal} height={300}>
          <div className="donut-wrap">
            <div className="donut">
              <ResponsiveContainer width="100%" height={200}>
                <PieChart>
                  <Pie
                    data={[
                      { name: 'Males', value: totals.male },
                      { name: 'Females', value: totals.female },
                    ]}
                    dataKey="value"
                    innerRadius="68%"
                    outerRadius="96%"
                    paddingAngle={1.5}
                    stroke="none"
                    startAngle={90}
                    endAngle={-270}
                    isAnimationActive={false}
                  >
                    <Cell fill={C.male} />
                    <Cell fill={C.female} />
                  </Pie>
                  <Tooltip formatter={(v) => [`${fmt(Number(v))} (${pctOf(Number(v))})`, '']} separator="" />
                </PieChart>
              </ResponsiveContainer>
              <div className="donut-center">
                <span>Total Crowd</span>
                <strong>{fmt(demoTotal)}</strong>
              </div>
            </div>
            <ul className="demo-legend">
              <li>
                <Icon name="person" size={18} className="male-icon" />
                <strong>{pctOf(totals.male)}</strong> Males
              </li>
              <li>
                <Icon name="person" size={18} className="female-icon" />
                <strong>{pctOf(totals.female)}</strong> Females
              </li>
            </ul>
          </div>
        </ChartCard>
        <ChartCard
          title="Demographics Analysis"
          loading={waiting || demo.loading}
          error={demo.error}
          onRetry={demo.reload}
          empty={!demoTotal}
          legend={
            <>
              <LegendItem color={C.male} label="Male" />
              <LegendItem color={C.female} label="Female" />
            </>
          }
          height={300}
        >
          <DemographicsChart data={demoBuckets} />
        </ChartCard>
      </div>
    </div>
  )
}

const axisProps = {
  tick: { fill: C.axis, fontSize: 12 },
  tickLine: false,
  axisLine: { stroke: '#d5dade' },
} as const

const yLabel = { value: 'Count', angle: -90, position: 'insideLeft', offset: 18, fill: C.axis, fontSize: 12 } as const
const xLabel = { value: 'Time', position: 'insideBottom', offset: -2, fill: C.axis, fontSize: 12 } as const

function LiveMarkerLabel({ viewBox }: { viewBox?: { x: number; y: number } }) {
  if (!viewBox) return null
  const { x, y } = viewBox
  return (
    <g>
      <rect x={x - 9} y={y - 4} width={18} height={40} rx={3} fill={C.live} />
      <text x={x} y={y + 16} fill="#fff" fontSize={9} fontWeight={700} textAnchor="middle" transform={`rotate(-90 ${x} ${y + 16})`}>
        LIVE
      </text>
    </g>
  )
}

function OccupancyChart({ data, liveAt }: { data: OccupancyBucket[]; liveAt: string | null }) {
  const rows = data.map((b) => ({ hour: hourLabel(b), avg: Math.round(b.avg * 10) / 10 }))
  return (
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={rows} margin={{ top: 12, right: 16, left: 8, bottom: 16 }}>
        <defs>
          <linearGradient id="occFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C.occupancy} stopOpacity={0.22} />
            <stop offset="100%" stopColor={C.occupancy} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={C.grid} strokeDasharray="4 4" />
        <XAxis dataKey="hour" {...axisProps} interval="preserveStartEnd" minTickGap={28} label={xLabel} />
        <YAxis {...axisProps} axisLine={false} allowDecimals={false} width={56} label={yLabel} />
        <Tooltip cursor={{ stroke: C.axis, strokeDasharray: '3 3' }} formatter={(v) => [fmt(Number(v)), 'Occupancy']} />
        {liveAt && <ReferenceLine x={liveAt} stroke={C.live} strokeDasharray="3 3" strokeWidth={1.5} label={<LiveMarkerLabel />} />}
        <Area type="monotone" dataKey="avg" stroke={C.occupancy} strokeWidth={2} fill="url(#occFill)" activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}

function DemographicsChart({ data }: { data: DemographicsBucket[] }) {
  const rows = data.map((b) => ({ hour: hourLabel(b), male: b.male, female: b.female }))
  return (
    <ResponsiveContainer width="100%" height={300}>
      <AreaChart data={rows} margin={{ top: 12, right: 16, left: 8, bottom: 16 }}>
        <defs>
          <linearGradient id="demoFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={C.male} stopOpacity={0.16} />
            <stop offset="100%" stopColor={C.male} stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke={C.grid} strokeDasharray="4 4" />
        <XAxis dataKey="hour" {...axisProps} interval="preserveStartEnd" minTickGap={28} label={xLabel} />
        <YAxis {...axisProps} axisLine={false} allowDecimals={false} width={56} label={yLabel} />
        <Tooltip cursor={{ stroke: C.axis, strokeDasharray: '3 3' }} />
        <Area type="monotone" dataKey="male" name="Male" stroke={C.male} strokeWidth={2} fill="url(#demoFill)" activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} isAnimationActive={false} />
        <Area type="monotone" dataKey="female" name="Female" stroke={C.female} strokeWidth={2} fill="none" activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
