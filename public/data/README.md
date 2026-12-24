# Sector 45 survey data

The two CSV files describe the same 255 OpenStreetMap ways. Each is a separate survey. The web app reads the corresponding entries in [surveys.json](surveys.json) and offers the CSV files as original downloads.

| Source | Score column | Rows | Scored rows | Scored ways | Observed range |
| --- | --- | ---: | ---: | ---: | ---: |
| [Survey 1](survey-1.csv) | `RESRI_Score` | 263 | 60 | 52 | 0.15–3.90 |
| [Survey 2](survey-2.csv) | `RESRI_SCORE` | 478 | 478 | 255 | 0.45–4.20 |

## From a row to a road

1. Pick one survey. The map defaults to Survey 2 on the first visit.
2. Match `record.raw.full_id` to `feature.properties.full_id` in [survey-roads.geojson](survey-roads.geojson). Keep the leading `w` on the way ID. Matching by name would merge unrelated unnamed roads.
3. Group the matching rows and take the maximum non-missing score per way. Survey 1 has repeated scored observations for some roads, so its 60 scored rows cover 52 ways. Its remaining 203 ways have unknown scores.
4. Keep the original rows for inspection. The mean in the register is computed over scored rows. It can differ from the average of the road maxima.

For example, `w129434088` on Sarovar Path has a maximum of 0.15 in Survey 1 and 0.45 in Survey 2. The two results stay separate. Community assessments never overwrite either value.

## Geometry and attribution

- Source points use latitude and longitude fields. GeoJSON coordinates use longitude first. Guidance measures the shortest distance to a segment of the matched line.
- [streets.json](streets.json) supplies background streets, labels, buildings and parks. It has no role in scoring. In its geometry layers each pair of integers represents longitude and latitude offsets in millionths of a degree from 76.75° E and 30.7° N. See [streets.js](../streets.js) for decoding.
- Road geometry and background data are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). The basemap snapshot is dated 24 December 2026. See the [third-party notices](../../THIRD_PARTY_NOTICES.md) for scope.

Run `node tests/road-guidance.cjs` from the repository root to check matches, aggregation, missing scores, location quality and segment distances.
