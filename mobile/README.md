# ITQAAN phone app

The app opens the system itself (`server.url` in `capacitor.config.json`), so a redeploy of the system reaches
every phone at once and nobody installs anything. `www/index.html` is only shown when the system cannot be reached.
A new app is needed only when something in this folder changes (icon, name, Capacitor plugins). A plugin added to
`web/package.json` must be added here too, and phones without the new app do not have it.

App ID `com.itqaanacademy.app` cannot change once published.

1. `npm run sync` copies the settings and `www/` into `android/`.
2. Put `keystore.properties` (kept outside git, with the signing key) in `android/` and set `sdk.dir` in `android/local.properties`.
3. Raise `versionCode` in `android/app/build.gradle` for every new version.
4. In `android/`: `./gradlew assembleRelease` (Java 21) → `app/build/outputs/apk/release/app-release.apk`.

Every update must be signed with the same key, or phones refuse it.

## Built by GitHub

`.github/workflows/android-app.yml` builds and signs the app after every change in `mobile/` on `main` and
replaces the file behind one fixed link:
<https://github.com/raadtech2026-usame/itqaan-academy-system/releases/download/app/ITQAAN.apk>

It needs two repository secrets: `APP_KEYSTORE_BASE64` and `APP_KEYSTORE_PASSWORD`.
