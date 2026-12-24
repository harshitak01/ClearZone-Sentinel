# Data and third-party notices

The [MIT license](LICENSE) covers ClearZone Sentinel's original software. Separately licensed data, libraries, artwork, tools and dependencies retain their own terms.

## Mapping and field data

- Road geometry, background streets and map labels are derived from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The OpenStreetMap database is available under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). This attribution also applies to the maps in the README screenshots.
- The project bundles [survey road geometry](public/data/survey-roads.geojson) and a [local basemap extract](public/data/streets.json). [Data notes](public/data/README.md) describe the encoding, matching and score aggregation. The Android evaluation assets contain copies of the survey data and road geometry.
- The original survey CSV files and the corresponding JSON observations are supplied project data. The software license does not grant separate rights to third-party data. No independent license for the field observations was supplied with the export.

## Bundled software and assets

| Component | License or notice |
| --- | --- |
| Leaflet 1.9.4, including the Android copy | [BSD 2-Clause](public/vendor/leaflet.LICENSE) |
| Inter variable font | [SIL Open Font License 1.1](public/vendor/inter.LICENSE) |
| Lucide icons and inherited Feather icons | [Lucide and Feather notices](public/vendor/lucide.LICENSE) |
| Sites Vite plugin | [MIT](build/sites-vite-plugin.LICENSE) |
| shadcn Tailwind styles | [MIT](vendor/shadcn-tailwind-4.13.0.LICENSE.md) |
| Gradle wrapper and scripts | [Apache License 2.0](android/gradle/LICENSE) |

The [Android source download](public/downloads/clearzone-android-source.zip) is a snapshot of the evaluation project. Preserve applicable attribution and license notices when redistributing its contents. Other package dependencies are identified in [pnpm-lock.yaml](pnpm-lock.yaml) and the Android Gradle files.
