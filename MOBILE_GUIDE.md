# CIRCLEO — Web, PWA, Android & iOS Guide

CIRCLEO uses a single React + Vite codebase that runs on **Web**, **installable PWA (Android, iOS, Desktop)**, and **native Android & iOS apps via Capacitor**.

## 1. Web & PWA (Works Immediately on All Devices)

- **Android (Chrome):** Open the deployed HTTPS URL → tap menu (`⋮`) → **Add to Home screen / Install app**.
- **iOS (Safari):** Open the deployed HTTPS URL → tap **Share** → **Add to Home Screen**.
- **Desktop (Chrome/Edge):** Click the install icon in the address bar.

Security note: The service worker ([public/sw.js](public/sw.js)) caches only static same-origin app-shell files and **never** caches Supabase Auth, REST, Realtime, or signed Storage URLs.

## 2. Native Android App (via Capacitor + Android Studio)

1. Build the web bundle:
   ```bash
   npm run build
   ```
2. Install the Android platform and sync:
   ```bash
   npm install @capacitor/android
   npx cap add android
   npx cap sync android
   ```
3. Open in Android Studio to run on an emulator/device or generate an APK/AAB:
   ```bash
   npx cap open android
   ```

## 3. Native iOS App (via Capacitor + Xcode on macOS)

> **Note:** Building iOS `.ipa` binaries requires macOS with Xcode.

1. Build the web bundle:
   ```bash
   npm run build
   ```
2. Install the iOS platform and sync:
   ```bash
   npm install @capacitor/ios
   npx cap add ios
   npx cap sync ios
   ```
3. Open in Xcode to run on a simulator/device or archive for TestFlight / App Store:
   ```bash
   npx cap open ios
   ```

## 4. Supabase Redirect URLs

In **Supabase Dashboard → Authentication → URL Configuration**, add:
- Your deployed HTTPS web domain
- `capacitor://localhost` (iOS native)
- `https://localhost` (Android native)
