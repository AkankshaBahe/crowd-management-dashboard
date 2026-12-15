# Crowd Management System – Dashboard

A responsive single-page dashboard for monitoring venue crowds: login, live occupancy, footfall and dwell-time KPIs with day-over-day comparison, occupancy and demographics time-series charts, a paginated entry/exit log, and real-time Socket.IO alerts.

**Live demo:** https://crowd-dashboard-kappa.vercel.app
**Staging test account:** `test@test.com` / `1234567890`

## Tech stack

| Concern | Choice |
|---|---|
| Framework | React 19 + TypeScript, built with Vite |
| Routing | React Router (protected routes, lazy-loaded pages) |
| Charts | Recharts |
| Real-time | socket.io-client |
| Styling | Plain CSS with custom properties (no UI framework), IBM Plex Sans |

## Getting started

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-check + production build into dist/
npm run preview    # serve the production build locally
```

The API base URL defaults to the staging backend. To point elsewhere, copy `.env.example` to `.env.local` and set:

```
VITE_API_BASE_URL=https://hiring-dev.internal.kloudspot.com
```

REST and Socket.IO share this origin.

## Features

### Login
- Email and masked password with a show/hide toggle.
- Failed sign-in shows an inline error; success redirects to the page the user originally requested (default `/overview`).
- The JWT is kept in `sessionStorage`, never logged, and attached only as a `Bearer` header. The session ends automatically when the token's `exp` passes or when any API call returns `401`.

### Overview
- **Site and date pickers** in the header. "Today" is computed in the **site's own timezone** (from `/api/sites`), and converted to the UTC epoch-millis window the analytics API expects.
- **KPI cards:**
  - **Live occupancy**: taken from the `live_occupancy` socket event when viewing today; otherwise the latest hourly average, compared with the previous hour.
  - **Footfall**: compared with *yesterday up to the same time of day*, so a partial day is never compared with a full one. While viewing today, `entry` alerts from the socket increment it live, with no polling.
  - **Average dwell time**: compared with the previous day.
- **Occupancy timeline:** hourly average people on site, with the peak hour called out.
- **Demographics:** a male/female share donut and a male-vs-female line chart over time.
- **Empty-day handling:** if the selected day has no activity, the dashboard looks up the most recent day that has data and offers to jump to it. The staging simulator is not always running.

### Crowd Entries
- Paginated entry/exit sessions (10 / 25 / 50 / 100 rows) with visitor, gender, zone and security level, entry and exit time, and dwell time.
- Visitors without an exit show a "Still inside" badge, which answers *"which visitors are still inside?"*
- Server-side pagination using `pageNumber` / `pageSize`, with first/last and neighbouring page buttons.

### Real-time alerts (Socket.IO)
- Connects once after login with `transports: ['websocket']` and the JWT in the handshake `auth`. A status pill shows *Live / Connecting / Offline*.
- `alert` events go to a notification bell with an unread badge and a panel you can filter to *This site* or *All sites*. High-severity zone movements at the selected site also pop a short-lived toast.
- `live_occupancy` events update the Live Occupancy card, keeping per-zone counts and the site total.
- Payload parsing is defensive, accepting common field-name variants such as `action`/`type` and `ts`/`timestamp`. The staging simulator was idle during development, so the exact event shape could not be observed.

## Project structure

```
src/
  api/           fetch client (auth header, 401 handling, error messages), typed endpoints
  auth/          AuthContext: login/logout, JWT expiry, session persistence
  live/          LiveContext (Socket.IO alerts + live occupancy), DashboardContext (site/date)
  components/    Layout (sidebar, header), StatCard, ChartCard, AlertsPanel, Icon, SeverityBadge
  pages/         Login, Overview, Entries
  lib/           timezone-aware date windows, formatting, useAsync (abortable requests)
```

## Design decisions

- **Timezone-correct days.** Analytics are bucketed in UTC, but a venue's "today" is its local day. Querying with the browser's timezone would misalign Dubai and San Francisco data, so all windows are derived from the site's timezone.
- **Fair comparisons.** "vs yesterday" uses the same elapsed window as today.
- **Neutral vs directional deltas.** Higher footfall is shown green and lower footfall red. Occupancy and dwell changes are shown neutral, because more people or longer stays are not inherently good or bad.
- **No polling.** REST loads on demand (site/date change or Refresh). Live changes come only from the socket, as the brief requires.
- **Abortable requests.** Changing site or date cancels in-flight requests so stale responses never overwrite fresh ones. The staging API can take several seconds, so every card shows its own skeleton and fills in independently.
- **Caching.** Analytics for finished time windows are cached for 10 minutes in the tab's session (cleared on logout), so revisiting or refreshing a page, site or date is instant. Windows that end "now" are always refetched. For today, one quick lookup checks for activity first and skips the heavier requests if there is none.
- **Design.** The UI follows the Figma prototype supplied with the brief: teal mesh sidebar, grouped KPI cards with trend lines, occupancy chart with a LIVE marker, demographics donut and analysis chart, alerts drawer, and a centred pager.

## Deployment

The app is a static SPA, and any static host works. Rewrites to `index.html` are included for client-side routes:

- **Vercel:** `vercel.json` (framework preset: Vite, output `dist`)
- **Netlify:** `public/_redirects` (build `npm run build`, publish `dist`)

Set `VITE_API_BASE_URL` in the host's environment settings if you are not using the default staging backend.
