# Architecture and API

[Back to ClearZone Sentinel](../README.md)

## Two kinds of road information

Survey scores and reports answer different questions. The survey describes an entire mapped road using existing measurements. A report describes a particular observation at a point and changes as people inspect or repair it.

| | Road survey | Community report |
| --- | --- | --- |
| Geometry | OpenStreetMap way, stored as a line | Submitted latitude and longitude |
| Identifier | `full_id` within one survey | UUID generated on creation |
| Value | Highest available RESRI for that way | Weighted 1–5 assessment after verification |
| Storage | Read-only files in [public/data](../public/data/README.md) | JSON records in SQLite or D1 |
| Alert | Personal threshold, 50/100/200 m | Assessed score ≥ 4, 200/500 m |
| Updates | Replace the source files deliberately | Submit, verify, assign or reassess with history |

## Browser and map

[workspace.html](../public/workspace.html) contains all screens. Hash routes such as `#survey`, `#records` and `#official` select the visible section. [app.js](../public/app.js) routes between them and refreshes community data every 20 seconds. [survey.js](../public/survey.js) loads both survey files independently of the community API.

1. The browser joins rows to the 255 GeoJSON lines by exact way ID. Missing values stay unknown. A selected road opens its contributing rows.
2. [streets.js](../public/streets.js) decodes the local street data and draws Leaflet canvas tiles. The survey layer draws the scored lines and optional source markers over that background.
3. Starting a drive resets display filters and locks the dataset and radius. The entire active survey is considered for proximity checks.
4. [drive-platform.js](../public/drive-platform.js) stores preferences in browser local storage, requests wake lock when supported and handles speech. The browser stops web guidance on navigation away from the map or when the page becomes hidden.

### Calculating a survey alert

[road-guidance.js](../public/road-guidance.js) projects coordinates into local metres around the current GPS fix. For each segment with endpoints **A** and **B**, the algorithm projects the fix onto the segment, clamps the projection to the endpoints and measures the distance to that nearest point. A zero-length segment uses its endpoint. The smallest segment distance becomes the distance to the road.

For example, a driver can be 10 m from the middle of a long road while both endpoints are more than 100 m away. Measuring only the endpoints would miss that road at a 50 m radius.

The web survey flow rejects fixes older than 15 seconds, more than one second in the future or with accuracy worse than 50 m. Valid scored roads inside the radius are sorted by distance with higher scores breaking ties. The nearest road meeting the chosen threshold supplies the alert. Spoken survey warnings have a 20-second global cooldown and a 60-second cooldown per way.

The separate community screen measures straight-line distance to report points. It pauses warnings for fixes older than 20 seconds, accuracy worse than 100 m or community data older than 60 seconds.

## Server adapters

Both entry points construct the [workspace handlers](../lib/workspace.ts) with a database, a current-user function and sign-in/sign-out link builders.

| Adapter | Identity | Persistence |
| --- | --- | --- |
| [Standalone Node server](../scripts/local.mjs) | In-memory sessions selected through `POST /local/account?role=resident`, `officer`, `admin` or `logout` | Node SQLite with a small D1-compatible query interface |
| [Hosted route](../app/api/workspace/route.ts) | User data supplied by a trusted authentication gateway | Cloudflare D1 binding named `DB` |

The standalone server binds to 127.0.0.1, checks the Host header and requires the same origin for writes. Anyone using that local server can select a test role. Hosted deployments must use the trusted identity boundary described in [hosting](hosting.md).

## Workspace API

`GET /api/workspace` returns the viewer's user information, role flags, reports, sign-in and sign-out paths, and the officer list for administrators. The local response adds `local: true`. Responses use `Cache-Control: no-store`.

The current API returns whole reports, including photos, notes, coordinates, user identifiers and history, to readers with access to this endpoint. Restrict access at the host if that information is sensitive. There is no pagination. Account for response size and the polling interval before scaling photo uploads.

`POST /api/workspace` accepts JSON from a signed-in, same-origin client. For example, the following request body creates a sample observation.

```json
{
  "action": "create",
  "record": {
    "road": "Sarovar Path",
    "type": "Poor lighting",
    "lat": 30.71032,
    "lng": 76.75716,
    "notes": "Example observation for local testing.",
    "photo": null
  }
}
```

Successful actions return `{"ok":true}`. The client reloads the workspace to obtain updated IDs, versions and history. The UI allows JPEG, PNG or WebP photos up to 1,000,000 bytes and sends them as data URLs.

### Review rules

| Action | Required role | Inputs and effect |
| --- | --- | --- |
| `create` | Signed-in user | Creates a **Reported** observation with no published assessment. |
| `verify` | Official | Requires a reported observation, seven ratings and notes. Sets **Verified**. |
| `assign` | Official | Requires a verified or assigned report, assignee, target date and instructions. Sets **Repair assigned**. |
| `reassess` | Official | Accepts a verified, assigned or repaired report. Requires seven new ratings and notes. Setting `complete` to true records **Repaired**. Otherwise the current status remains. |
| `officer` | Administrator | Grants access by name and email. Supply `remove: true` to revoke it. |

Administrators also have official permissions. Each assessment uses seven integer ratings from 1 through 5 in the order below.

| Factor | Weight |
| --- | ---: |
| Pavement distress | 25% |
| Recovery-space deficit | 20% |
| Fixed-object proximity | 15% |
| Operating speed concern | 15% |
| Lighting or visibility deficit | 10% |
| Object severity | 10% |
| Drain or edge condition | 5% |

The weighted sum is rounded to two decimals. For example, `[5, 5, 5, 1, 5, 5, 4]` produces 4.35. The community UI uses provisional bands below 2.5, from 2.5 to below 4, and at or above 4. A repair assignment preserves the previous score until reassessment.

### Storage and editing conflicts

The [SQL migration](../drizzle/0000_pretty_ben_urich.sql) creates two tables.

- `hazards(id, data, version)` stores a UUID, the JSON report and an integer revision starting at 1. Each review appends its actor, date, action, note, status and before/after scores to the report's history.
- `officers(email, name, added_by)` records approved accounts. The administrator is selected separately through `ADMIN_EMAIL`.

Review actions send the report's `id` and `version`. The server checks the version and conditions the update on that same version. If two reviewers load version 3 and the first saves version 4, the second receives HTTP 409. Reload and review the newer evidence before submitting again.

Other responses include 400 for invalid input, 401 for missing sign-in, 403 for insufficient permission or a different origin, 404 for a missing report and 413 for an oversized request.
