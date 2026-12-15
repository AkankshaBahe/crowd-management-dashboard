import { cached, cachedPost, request } from './client'
import type {
  DemographicsResponse,
  DwellResponse,
  EntryExitRecord,
  EntryExitResponse,
  FootfallResponse,
  OccupancyResponse,
  RangeQuery,
  Site,
} from './types'

export const api = {
  login: (email: string, password: string) =>
    request<{ token: string }>('/api/auth/login', { method: 'POST', body: { email, password }, auth: false }),

  sites: (signal?: AbortSignal) => request<Site[]>('/api/sites', { signal }),

  footfall: (q: RangeQuery, signal?: AbortSignal) =>
    cachedPost<FootfallResponse>('/api/analytics/footfall', q, signal),

  dwell: (q: RangeQuery, signal?: AbortSignal) =>
    cachedPost<DwellResponse>('/api/analytics/dwell', q, signal),

  occupancy: (q: RangeQuery, signal?: AbortSignal) =>
    cachedPost<OccupancyResponse>('/api/analytics/occupancy', q, signal),

  demographics: (q: RangeQuery, signal?: AbortSignal) =>
    cachedPost<DemographicsResponse>('/api/analytics/demographics', q, signal),

  entryExit: (q: RangeQuery & { pageSize: number; pageNumber: number }, signal?: AbortSignal) =>
    cachedPost<EntryExitResponse>('/api/analytics/entry-exit', q, signal),

  /** The site's most recent entry in the last 120 days, remembered for two minutes. */
  latestEntry: (siteId: string, signal?: AbortSignal) =>
    cached<EntryExitRecord | null>(
      `latest ${siteId}`,
      2 * 60_000,
      async () => {
        const toUtc = Date.now()
        const body = { siteId, fromUtc: toUtc - 120 * 86_400_000, toUtc, pageSize: 1, pageNumber: 1 }
        const res = await request<EntryExitResponse>('/api/analytics/entry-exit', { method: 'POST', body, signal })
        return res.records[0] ?? null
      },
      signal,
    ),
}
