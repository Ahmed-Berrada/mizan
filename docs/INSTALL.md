# Install Milon

Milon talks only to your own server over Tailscale. Install Tailscale on the phone and sign in with the same account as the server first.

## Android
1. On the phone, with Tailscale on, open `https://<machine>.<tailnet>.ts.net:10000/download`.
2. Download the APK and allow installs from your browser when Android asks. The page shows the SHA-256: it must match what `scripts/build-android.sh` printed.
3. Open Milon, enter `<machine>.<tailnet>.ts.net:10000`, choose your passphrase (first time) or enter it, and name the phone.
4. Settings → Health → Connect Health Connect, then allow weight, steps, active calories, sleep and nutrition.
5. Settings → Security → turn on the fingerprint lock.

Updates: rebuild with `scripts/build-android.sh`, copy the APK into the releases folder, download it again. The same signing key (`~/.config/mizan/release.keystore`, backed up) is required for updates to install over the old version.

## iPhone
1. Turn Tailscale on, then open the server's `https://…:10000` address in **Safari**.
2. Share → **Add to Home Screen**, then open Milon from its icon. Do this before pairing: the icon and the Safari tab don't share their data.
3. First time: choose a passphrase of 12+ characters and keep it in your password manager. Without it the data can't be recovered.

It works offline and updates itself when the server is rebuilt. No Apple Health and no Face ID (ADR 0003).

### Native build (optional)
iOS apps can only be installed outside the App Store with an Apple Developer account ($99/year) and a cloud build, because there is no Mac:
1. `cd apps/mobile && npx eas-cli@latest login` (your Expo account) and `npx eas-cli@latest device:create` (register the iPhone).
2. `npx eas-cli@latest build --platform ios --profile production-ios`: EAS asks for your Apple account and creates the certificates.
3. Open the install link EAS gives you on the iPhone, then follow steps 3–5 above (Apple Health instead of Health Connect, Face ID instead of fingerprint).

Without a developer account, the app runs in Expo Go for testing, but Apple Health, Face ID lock and offline install need the real build.

## Build the Android APK yourself
```bash
scripts/make-signing-key.sh        # once; key goes to ~/.config/mizan (back it up)
scripts/build-android.sh           # → apps/mobile/dist/mizan-<version>.apk
cp apps/mobile/dist/mizan-*.apk ~/mizan-releases/
```
Needs JDK 17 and the Android SDK (`ANDROID_HOME`). The APK targets arm64 phones only (about 2× smaller); `MIZAN_ABIS=arm64-v8a,x86_64 scripts/build-android.sh` also runs on an x86 emulator.

Bump `version` and `android.versionCode` in `apps/mobile/app.json` for each release, or Android refuses to install it as an update.
