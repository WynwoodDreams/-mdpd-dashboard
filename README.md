# MIA SI | Miami-Dade Traffic Monitor

Explore current [Miami-Dade Sheriff's Office traffic reports](https://traffic.mdpd.com/) at [mdpd-dashboard.vercel.app](https://mdpd-dashboard.vercel.app/). This independent dashboard shows county-listed incidents. A timestamp is the report creation time. The map does not measure traffic speeds, guarantee coverage, or confirm that a road is closed or clear.

## Using the map

- Select an incident type to filter the map and feed. Select a numbered cluster to zoom in. Its colored segments show the mix of reports.
- Select a marker or feed row for details, Google Maps, Street View and a shareable link. Links resolve while the report is listed.
- Jump to one of 17 areas to limit the feed to the visible map bounds. Select All reports to exit area mode. Area presets center the map and are not municipal boundaries.
- Use Layers for highway highlighting, reference landmarks and [NWS Miami-Dade flood alerts](https://api.weather.gov/alerts/active?zone=FLC086). Only alerts with NWS geometry are drawn. Alerts are checked separately every five minutes when enabled.
- Nearest sorting and the location button request browser permission. Distance is straight-line. Location is not submitted to the incident API. Map tile requests reflect the area being viewed.
- The history chart records local observations of the size of the feed over 12 hours. It cannot reconstruct missed checks or count unique incidents over time.

## Freshness

The former county route returned 404. The county site now uses [the current REST endpoint](https://traffic.mdpd.com/api/) with camelCase fields. The proxy also recognizes the older PascalCase format.

Each page load, manual refresh, return to the foreground and reconnection requests /api/traffic. Visible tabs check every minute, hidden tabs every five minutes subject to browser throttling. The browser, service worker and Vercel edge do not cache the feed. The footer distinguishes the last successful check from the newest report, both in Miami time.

The proxy deduplicates by creation time and address, filters invalid timestamps, reports over 12 hours old and times more than two minutes ahead, and rejects nonempty feeds with no valid report in the past three hours. A successful empty array means the county lists no incidents. The time limits are conservative dashboard choices and may hide long-running incidents or show an outage in a quiet period. Reports without usable local coordinates stay in the feed. Only the current tab can keep a clearly marked snapshot after a failure, up to five minutes from its last successful check. Reloading during an outage starts empty. There are no demo incidents.

## Development

Use Node 24 and npm. Install with `npm ci`, run `npm run dev` for Vite with the real proxy, `npm test` for the feed checks, and `npm run build` for production. Vercel serves dist and the function in api/traffic.js. No API keys are required. The project retains Vercel Web Analytics.

The map uses MapLibre GL with an original street style using OpenFreeMap / OpenMapTiles / OpenStreetMap, Esri imagery, and a Leaflet / OpenStreetMap street fallback when WebGL is unavailable. Supercluster groups nearby reports. Interface fonts and libraries bundle locally. Basemap and alert availability depend on their providers.

The original design and performance planning files document the earlier version only.
