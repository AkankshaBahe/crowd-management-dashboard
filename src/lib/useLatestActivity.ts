import { api } from '../api/endpoints'
import { dateIn } from './time'
import { useAsync } from './useAsync'

interface Options {
  siteId: string
  tz: string
  date: string
  isToday: boolean
  /** True once a past day has turned out to be empty, to look up where the data is. */
  emptyDay: boolean
}

/**
 * The API slows down sharply under load, and an empty day can take as long to answer as a
 * busy one. For today, first ask when the site was last active, so that an empty day needs
 * this one (cached) request instead of every analytics call on the page.
 */
export function useLatestActivity({ siteId, tz, date, isToday, emptyDay }: Options) {
  const latest = useAsync(
    async (signal) => {
      const r = await api.latestEntry(siteId, signal)
      return { siteId, date: r ? dateIn(tz, r.entryUtc) : null }
    },
    [siteId, tz],
    !!siteId && (isToday || emptyDay),
  )
  const known = latest.data?.siteId === siteId
  const latestDate = known ? latest.data!.date : null
  const done = known || (!latest.loading && !!latest.error)
  return {
    latestDate,
    loading: latest.loading,
    /** Today is known to have no activity; skip its requests. */
    todayEmpty: isToday && known && (!latestDate || latestDate < date),
    /** Still finding out whether today is worth loading. */
    waiting: !siteId || (isToday && !done),
  }
}
