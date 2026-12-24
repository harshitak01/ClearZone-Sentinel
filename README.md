# ClearZone Sentinel

ClearZone Sentinel maps roadside survey scores across **255 roads in Sector 45 and Burail, Chandigarh**. Select a road to inspect its source observations, preview a proximity alert, or report a hazard for review. The original survey and the community repair history stay separate.

![ClearZone desktop map showing surveyed roads in Sector 45, the RESRI colour scale and drive controls](docs/images/live-map.png)

[Quick start](#quick-start) · [Architecture](#architecture) · [Survey data](#reading-the-map) · [Report workflow](#community-reports) · [Tests](#testing) · [License](#license)

## Quick start

Use **Node.js 22.18 or newer** with built-in SQLite and TypeScript support. The standalone server uses Node's built-in modules and the browser assets in this repository. You can run it without installing npm packages or configuring a cloud account.

```sh
git clone https://github.com/harshitak01/ClearZone-Sentinel.git
cd ClearZone-Sentinel
npm run dev
```

Open **[http://127.0.0.1:5173](http://127.0.0.1:5173)**. On Windows, you can also double-click `Start ClearZone.cmd` inside the cloned repository. Keep the terminal open and press Ctrl+C to stop the server.

| To try | In the application |
| --- | --- |
| Inspect a road | Search for `w129434088` or `Sarovar Path`. Open **Road details** to inspect the underlying rows. |
| Compare surveys | Switch datasets in **Map layers**. The score for `w129434088` changes from 0.45 in Survey 2 to 0.15 in Survey 1. |
| Preview an alert | Select **Try demo**. The blue dot is a simulated position on a surveyed road. The demo requires no location permission. |
| Export a selection | Open **Survey records**, choose a road type or search term, then select **Export filtered CSV**. |
| Report an issue | Select a road and choose **Report hazard**. Check the map pin, enter an observation and submit it with a local account. |

<details>
<summary>See the mobile map and a simulated drive alert</summary>

<p>
  <img src="docs/images/mobile-map.png" width="300" alt="Mobile map with road scores, voice alerts and radius selector">
  <img src="docs/images/drive-demo.png" width="300" alt="Demo alert for a road with a survey score of 4.20">
</p>

</details>

## Architecture

The browser handles map rendering, survey queries and distance calculations. The server manages community reports, account permissions and review history. Both the local and hosted servers call the same TypeScript functions.

```mermaid
flowchart LR
    subgraph Browser
        UI["workspace.html"]
        Survey["Survey register and drive mode"]
        Map["Leaflet map"]
        Reports["Community and official screens"]
        UI --> Survey
        UI --> Reports
        Survey --> Map
        GPS["Browser GPS"] --> Survey
    end

    Data["Survey JSON and GeoJSON"] --> Survey
    Base["Local street data"] --> Map
    Reports --> API["GET / POST /api/workspace"]
    API --> Core["lib/workspace.ts"]
    Core --> Local["Local adapter"]
    Core --> Hosted["Hosted adapter"]
    Local --> SQLite[("SQLite")]
    Hosted --> D1[("Cloudflare D1")]
```

Only one server adapter runs for a given installation. The local server serves `public/workspace.html` at the root. The hosted app redirects to that same file. The diagram shows data flow. During startup, each adapter supplies its database and identity functions to the shared handlers.

| Responsibility | Implementation |
| --- | --- |
| Page layout, controls and responsive styles | [workspace.html](public/workspace.html), [map.css](public/map.css), [style.css](public/style.css) |
| Search, filtering, record details, CSV export and drive state | [survey.js](public/survey.js) |
| Grouping observations by road and measuring distance to a line | [road-guidance.js](public/road-guidance.js) |
| Local basemap, labels and online tile fallback | [streets.js](public/streets.js) |
| Saved preferences, browser speech, wake lock and installation | [drive-platform.js](public/drive-platform.js) |
| Reports, map picker, review forms and community alerts | [app.js](public/app.js) |
| Validation, permissions, review transitions and conflict checks | [lib/workspace.ts](lib/workspace.ts) |
| Loopback HTTP server, test sessions and SQLite | [scripts/local.mjs](scripts/local.mjs) |
| Hosted Worker, D1 and identity integration | [API route](app/api/workspace/route.ts), [authentication](app/chatgpt-auth.ts), [Vite configuration](vite.config.ts) |
| Android WebView and foreground location service | [Android project](android/README.md) |

See [Architecture and API](docs/architecture.md) for the distance calculation, alert conditions, request examples, database schema and version checks.

## Reading the map

The map uses the highest available **RESRI** roadside screening score for each OpenStreetMap way in the selected survey. Several observations may belong to one way. The register keeps every original row. Grey dashed roads have no recorded score.

| Dataset | Source rows | Rows with scores | Roads with scores |
| --- | ---: | ---: | ---: |
| [Survey 1](public/data/survey-1.csv) | 263 | 60 | 52 of 255 |
| [Survey 2](public/data/survey-2.csv), the default | 478 | 478 | 255 of 255 |

The map shows the supplied scores on a continuous scale. A road's colour cannot locate a specific defect along its length. A low or missing score does not establish that a road is safe. See [data notes](public/data/README.md) for field names, coverage and attribution.

### Drive alerts

Choose **Start drive** while stationary, set a score threshold and select a radius of 50, 100 or 200 metres. A qualifying road can trigger an alert even if it is on an adjacent street. The calculation uses proximity to mapped road segments and does not infer the driver's lane, direction or route.

The browser pauses survey alerts when the position is older than 15 seconds or accuracy is worse than 50 metres. Leaving the map, hiding the page or locking the screen stops web guidance. Location, speech and screen wake lock depend on device support and permission.

## Community reports

The local sign-in menu provides three test accounts. Use fictional observations and photos when trying the workflow.

1. As **Road user**, submit an observation with a map pin, notes and an optional JPEG, PNG or WebP photo up to 1 MB.
2. As **Administrator**, open **Official workspace**. Approve `officer@local.test` to enable review access for the Field officer account.
3. As **Field officer**, verify the report using all seven ratings, add inspection notes and assign a team and due date.
4. After inspection, reassess the ratings and confirm completion. Open the report to see the previous and current scores, notes and status changes.

Community assessments use a weighted 1–5 score. They are stored separately from RESRI survey observations. The [review rules](docs/architecture.md#review-rules) explain the factors and allowed actions.

## Running and maintaining the project

| Command | Purpose |
| --- | --- |
| `npm run dev` or `npm start` | Start the standalone server on loopback. Set `PORT` to change 5173. |
| `npm test` | Run the road geometry and report workflow checks. |
| `pnpm run dev:hosted` | Run the optional framework development profile after [hosted setup](docs/hosting.md). |
| `pnpm run build` | Build the hosted Worker and web assets. |
| `pnpm run start:hosted` | Preview the built Worker locally with Wrangler. |

**Local data.** The server creates `.sites-runtime/reports.sqlite` on first run. This file holds reports, photos, history and permissions. Sessions expire on server restart. The database is ignored by Git, but a synced project folder can still copy it to a cloud drive. Use `CLEARZONE_TEST=1` for an empty in-memory database that disappears when the process stops.

**Deployment.** Keep the standalone server on loopback. Local sign-in lets anyone with access choose Administrator. A shared installation needs trusted authentication, an administrator account and a D1 database. Follow [hosted setup](docs/hosting.md). GitHub Pages alone cannot run the reports API.

**Map connectivity.** The browser loads the Sector 45 basemap from the project. Moving outside local coverage or zooming out can request OpenStreetMap tiles. The service worker caches the fallback page and app icons. A complete offline session still requires access to the app server.

**Android.** The [Android evaluation source](android/README.md) includes its own bundled web interface and a foreground service. Its interface can differ from the current website. The downloadable archive contains source code. Device testing and an Android build are required to evaluate screen-off alerts.

## Testing

```sh
npm test
```

- [Road guidance](tests/road-guidance.cjs) verifies all 255 matches in both datasets, maximum scores, unknown values, distances to line segments, threshold boundaries and stale or inaccurate fixes.
- [Workspace workflow](tests/workflow.cjs) checks denied access, version conflicts, assignments, reassessments, score history and invalid ratings using a test database adapter.

For a browser check, follow the quick-start examples, submit a test report, review it under a second account and refresh the page. Real GPS and audio behaviour require a supported device.

## License

ClearZone Sentinel's original software is released under the [MIT License](LICENSE). OpenStreetMap data is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) under ODbL 1.0. See [third-party notices](THIRD_PARTY_NOTICES.md) for the mapping library, font, icons, framework assets and survey data.
