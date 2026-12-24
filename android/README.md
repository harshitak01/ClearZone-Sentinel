# ClearZone Sentinel — Android evaluation source

**Status: source implementation; not compiled, installed or device-tested in the delivery environment. No APK is supplied.**

## Build

Use Android Studio with JDK 17, Android SDK Platform 35 and Build Tools 35.0.0. The project uses Android Gradle Plugin 8.9.2 and the included Gradle 8.11.1 wrapper. Open this `android` directory as the project and allow dependency synchronization. Alternatively, set `ANDROID_HOME` to your installed SDK and run:

```sh
./gradlew assembleDebug
```

On Windows use `gradlew.bat assembleDebug`. A successful build should produce `app/build/outputs/apk/debug/app-debug.apk`. Only a successful build creates that file. The normal debug build uses the local development signing key; a public production release requires your own protected release key and distribution process.

The source archive includes the website assets and both supplied datasets. The map and score calculations run locally. Map tiles still require an internet connection. Do not publish the APK publicly without deciding whether to distribute your embedded survey data.

## Drive and permissions

1. Install a successfully built APK on your Android test phone.
2. Open ClearZone Sentinel, configure a warning threshold and radius, and tap Start drive while stationary.
3. Grant precise location and notification permission; enable phone Location.
4. Confirm the persistent “ClearZone drive is active” notification appears.
5. For screen-off testing, keep the drive active and lock the phone or minimize the activity. The native location foreground service, rather than WebView JavaScript, evaluates the roads and triggers notifications/TTS.
6. End the drive with Stop drive in the app or its ongoing notification.

No background-location permission, boot receiver or automatic restart is used. A session starts only from the visible activity. The location foreground service is intended to keep that session running while the activity is minimized. Android may stop it because of battery management, memory pressure, permission changes or force-stop. A force-stopped app does not protect the user and must be reopened with a new explicitly started drive.

Notification sound, vibration, speech availability, media volume, DND, silent mode, Bluetooth routing and battery settings affect delivery. The app respects notification controls and does not bypass DND or force maximum volume. TTS is suppressed in silent/vibrate mode; notification behaviour follows the channel settings. No screen-off reliability claim should be made until field testing passes on the target phone.

## Architecture

- `MainActivity.java`: locally bundled branded WebView UI, `WebViewAssetLoader`, same-origin native bridge, permission flow, service status display. External links open in a browser, never inside the privileged WebView.
- `DriveService.java`: `location` foreground service with persistent notification and Stop action; GPS updates, freshness/accuracy gate, notification channel, rate-limited speech and alert notification. `START_NOT_STICKY`; stops and releases location/audio resources when ended.
- `RoadIndex.java`: on-device dataset loading, maximum non-missing score per OSM way and distance to actual road segments.
- `app/src/main/assets/`: exact website UI and embedded survey files. Community submissions and official review open the hosted workspace; they are not a separate native backend.

## Required device verification

Test precise/approximate/denied location, notification denial, disabled GPS, missing TTS voice, media volume, silent mode, DND, Bluetooth, actual road approach, neighbouring-road false alerts, GPS loss, a stationary device, 15-second stale fixes, accuracy worse than 50 m, app minimized, screen locked, task swiped away, battery saver, force-stop, Stop from notification, Stop from app and restarting an activity during an existing drive. Check there are no new GPS updates or spoken alerts after Stop. Confirm only one drive service runs.

The example map/demo is not an emulator GPS test. Test while stationary or as a passenger with another person driving. The app is a survey-based awareness prototype, not certified navigation, accident prediction or a substitute for observing road conditions.

## Survey semantics

Both files remain separate. File 2 has complete score coverage and is the default. All 255 road IDs have matching OSM lines. Each road’s display/warning score is the highest supplied non-missing score for its ID. No official risk bands or per-factor hazard locations were provided. Grey roads are unknown. Warnings use point-to-road distance and may refer to adjacent roads; route, lane and direction matching are not implemented.
