# Rebuild the AUVRA r15 Android QA app

The 11 October 2026 handover used `AUVRA-QA-20261011-r15-arm64.apk`. This branch restores the application from that handover against `87b4364`. The source snapshot is [7096996](https://github.com/nikitabansal01/mobileFEKD/commit/7096996ba61b5cc360a4cfc1bac23bca46cfa90b). The next commit adds these instructions.

The calendar edit control is in [CalendarBottomSheet](components/CalendarBottomSheet.tsx). It opens [SimpleDatePicker](components/SimpleDatePicker.tsx) and saves through [cycleCalendarService](services/cycleCalendarService.ts). The app starts in [App.tsx](App.tsx). Use the checked-in Android project. Running Expo prebuild can replace the native settings used for r15.

## 1. Check out the branch and install dependencies

Use a new folder with a JDK 17 installation, Android SDK platform 36, Build Tools 36.0.0, NDK 27.1.12297006 and CMake 3.22.1. Set `JAVA_HOME` and `ANDROID_HOME` for your machine. The Gradle wrapper is included. The verification build used macOS, Node 26.8.1 and npm 11.19.0. The lockfile selects Expo SDK 54 and React Native 0.81.5.

```sh
git clone --branch codex/auvra-r15-20261011 --single-branch https://github.com/nikitabansal01/mobileFEKD.git auvra-r15
cd auvra-r15
npm ci --ignore-scripts
```

Skipping dependency install scripts preserves the Firebase utility file in the archived build. Use the lockfile as committed.

## 2. Add local client configuration

Create a git-ignored `.env` in the checkout root or export the same names in your build environment. These are the settings for this build. The older example file alone is incomplete.

```dotenv
EXPO_PUBLIC_API_URL=
EXPO_PUBLIC_FIREBASE_API_KEY=
EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN=
EXPO_PUBLIC_FIREBASE_PROJECT_ID=
EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET=
EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
EXPO_PUBLIC_FIREBASE_APP_ID=
EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=
EXPO_PUBLIC_BILLING_MODE=off
```

Use the original v1 Render base URL accepted by [the configuration check](scripts/check-native-config.cjs), without a path suffix. Use the Firebase web app settings and the Google web OAuth client ID for the same project. Billing defaults to off when the variable is omitted. No purchase keys are needed for r15. Expo embeds public settings in the client. Keep service account keys, database credentials and provider secrets out of the mobile build.

## 3. Build and verify

Run from the checkout root. Use the release variant with ARM64 selected. The separate `qa` variant changes the application ID and version suffix.

```sh
node --test tests/*.test.cjs
./node_modules/.bin/tsc --noEmit
export NODE_ENV=production
node scripts/check-native-config.cjs release
cd android
./gradlew :app:assembleRelease -PreactNativeArchitectures=arm64-v8a --max-workers=4
"$ANDROID_HOME/build-tools/36.0.0/apksigner" verify --print-certs app/build/outputs/apk/release/app-release.apk
```

The output is `android/app/build/outputs/apk/release/app-release.apk`. The first build may need network access for Gradle and Android dependencies. The verification build used a populated Gradle cache with `--offline`.

| Check | Expected result |
| --- | --- |
| Package and version | `com.auvra.health` · 1.0.1 (1) |
| Android | ARM64 · minimum API 24 · target API 36 |
| Signing | Existing Android debug certificate, for QA only |
| Billing | Off |
| Runtime | Embedded app bundle, no Metro server required |

The original was built with local Gradle. No EAS login, EAS secrets or EAS build profile were required. The optional `preview` profile in [eas.json](eas.json) requests an internal APK and uses remote app versioning. Its signing and version may differ. Use a separately managed release key for any future store build.

## What was verified

The SHA-256 of the original delivered file is `8580651efa1574eee27090738179496b0b9647263799dfdbe8ed93c87f9f8e88`. Use it to identify that file only. The archived Metro source map and verification build agree on all 2,143 source paths and corresponding source content entries. The compiled Hermes payload matches apart from its header hash and trailing checksum. The signing certificate, Android manifest, DEX files and other packaged assets also match. Rebuilt native libraries and a generated development-server IP resource differ, so the whole APK has a different checksum.
