# ITQAAN phone app

The web pages (`web/`) packed with Capacitor. App ID `com.itqaanacademy.app` cannot change once published.

1. `npm run sync` builds the pages for the app and copies them into `android/`.
2. Put `keystore.properties` (kept outside git, with the signing key) in `android/` and set `sdk.dir` in `android/local.properties`.
3. Raise `versionCode` in `android/app/build.gradle` for every new version.
4. In `android/`: `./gradlew assembleRelease` (Java 21) → `app/build/outputs/apk/release/app-release.apk`.

Every update must be signed with the same key, or phones refuse it.

## Built by GitHub

`.github/workflows/android-app.yml` builds and signs the app after every change to its pages on `main` and
replaces the file behind one fixed link:
<https://github.com/raadtech2026-usame/itqaan-academy-system/releases/download/app/ITQAAN.apk>

It needs two repository secrets: `APP_KEYSTORE_BASE64` and `APP_KEYSTORE_PASSWORD`.
