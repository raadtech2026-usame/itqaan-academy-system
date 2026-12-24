# ITQAAN phone app

The web pages (`web/`) packed with Capacitor. App ID `tech.raadsystems.schools` cannot change once published.

1. `npm run sync` builds the pages for the app and copies them into `android/`.
2. Put `keystore.properties` (kept outside git, with the signing key) in `android/` and set `sdk.dir` in `android/local.properties`.
3. Raise `versionCode` in `android/app/build.gradle` for every new version.
4. In `android/`: `./gradlew assembleRelease` (Java 21) → `app/build/outputs/apk/release/app-release.apk`.

Every update must be signed with the same key, or phones refuse it.
