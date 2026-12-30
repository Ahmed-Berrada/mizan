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

4. Settings → **Notifications** → **Turn on notifications**, then allow them. Milon asks about each meal and training at the times you choose there. Only from the home screen icon.

It works offline and updates itself when the server is rebuilt. No Face ID (ADR 0003). Apple Health data comes through a Shortcut, below.

### Sleep, steps and heart from the Apple Watch
A Shortcut sends the last 7 days to your server (ADR 0006). About 15 minutes, once. The same steps are in the app: **Settings → Apple Watch**, with the address and the token to copy.

> **Not tried on a real iPhone yet.** The server side is tested; the names below come from Apple's English app and may differ a little on your version. Check the first result against the Health app.

**1. Sleep.** Open the Shortcuts app, tap **+**, and add these actions in order:
1. **Find Health Samples**: *Type* is **Sleep**, *Start Date* is in the last **7 days**, **Limit** off.
2. **Repeat with Each**, on *Health Samples*.
3. Inside the loop, **Text**, with four values of *Repeat Item* separated by semicolons: `Start Date;End Date;Value;Source`. To pick a value, insert *Repeat Item*, tap it, and choose the property.
4. In that Text, tap *Start Date* → **Date Format** → **ISO 8601**, with **Include ISO 8601 Time** on. Same for *End Date*. (Without this, English and French dates are still read, but not the time zone.)
5. After **End Repeat**, **Set Variable**: name it `sleep`, value *Repeat Results*.

**2. Steps and heart.**
1. The same five actions for **Steps**, with **Group by: Day** and *Source* is **your watch**. Name the variable `steps`. The source matters: the iPhone and the watch both count the same walk. Without grouping and with every source, the server sorts it out, but the Shortcut gets slow and may go over the 256 KB limit.
2. Once more for **Resting Heart Rate**, without grouping. Name it `heart`.
3. Optional, for a connected scale: **Weight**, named `weight`. A weigh-in typed in the app always wins.

**3. Send.**
1. **Get Contents of URL** with the address shown in the app (`https://…/api/health-import`).
2. **Show More** → *Method*: **POST**.
3. *Headers*: add `Authorization`. In the app tap **Create the token**, then **Copy the token**, and paste it here. It is shown once; leave the screen without it and you make a new one.
4. *Request Body*: **JSON**, with three **Text** fields `sleep`, `steps` and `heart`, each holding its variable.
5. **Show Notification** with *Contents of URL*, to see the answer. Remove it once it works.
6. Run it with Tailscale on, and allow Shortcuts to read Health. The app then shows what arrived and any line it did not understand.

**4. Every morning.** Shortcuts → **Automation** → **+** → **App** → an app you open every morning → **Is Opened** → **Run Immediately** → pick the Shortcut. Health can't be read while the iPhone is locked, so opening an app is safer than a fixed time. Sending several times a day is fine: nothing counts twice.

**5. Workouts.** A web app can't start a workout on the watch (ADR 0006), so start **Strength Training** there. A second Shortcut, named **Milon workout** (in French **Milon séance**), then sends what the watch measured:
1. The five actions of part 1 for **Heart Rate**, *Start Date* in the last **3 hours**, **Group by: Minute**. Name the variable `pulse`.
2. The same for **Active Energy**, **Group by: Minute**, *Source* is **your watch**. Name it `energy`.
3. Send as in part 3, same token, with two **Text** fields `pulse` and `energy`.
4. **Automation** → **+** → **Apple Watch Workout** → **Ends** → **Run Immediately** → pick it.

The server matches the samples to the sets ticked at that time and stores the average and highest heart rate and the energy of that workout. The number of sets and the kilos stay in Milon.

| Answer | What to do |
|---|---|
| `locked` | The server restarted: unlock it in the app. The next send catches up. |
| `unauthorized` | The token was replaced or stopped: make a new one. |
| `nothing_read` | The iPhone was locked, or Shortcuts may not read Health (Health → your picture → Apps → Shortcuts). |
| `body_too_large` | Group the steps by day. |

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
