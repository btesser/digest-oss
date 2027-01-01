# Digest for iPhone and Android

The apps connect to the same journal you open on your computer. You need one running Digest server, a private HTTPS address that both devices can reach, and a separate pairing code for each phone.

## Connect your first phone

1. [Start Digest](../README.md#start-in-three-commands) and install one of the apps below. If you're updating an existing checkout, stop Digest, run `npm run update`, and restart it.
2. If you already use an HTTPS address configured in Digest, open it on the computer. Otherwise follow [Private HTTPS](#private-https) first.
3. In the signed-in **computer browser**, open **Connections → Paired phones → Pair a phone**.
4. In the app, tap **Scan pairing code**. Alternatively use **Copy pairing link** in the browser and **Paste pairing link** in the app. Check the server address, then tap **Connect**.
5. Log something on the phone and refresh the computer’s journal. Both devices use the same entries. Repeat steps 3 and 4 with a new code for another phone.

Treat the QR code and link like a password. Each works once, for five minutes. Creating a new code replaces the previous one. Don't send codes to others or post them in screenshots.

## Private HTTPS

Digest normally listens on `127.0.0.1:4310` on the host. A phone's loopback address points to the phone itself. Use a private HTTPS reverse proxy on the host with a certificate the phone trusts. Keep the server port bound to loopback. Forward requests, cookies, Authorization and Origin unchanged. Avoid logging bodies or credentials.

For example, if the server and phone are already on the same private Tailscale network and you have a free Serve endpoint, run the following on the host. Use your configured Digest port if it differs.

```sh
tailscale serve --bg 4310
```

Check which devices can reach the service on your network. Use the HTTPS address Serve prints. Avoid public port forwarding. In the Digest directory, stop Digest and set its address once, substituting your own URL.

```sh
npm run phone -- https://journal.example.org
npm start
```

Open this HTTPS address on the computer to pair. The address must be an origin, without a path or query. The command sets the journal’s expected origin. It does not create a network route or install a certificate. If you use passkeys or OAuth, keep the existing origin.

## Install from source

### iPhone

Open [Digest.xcodeproj](ios/Digest.xcodeproj) in Xcode on a Mac. Select the Digest target, choose your development team in **Signing & Capabilities** and use a unique bundle identifier if required. Select your connected iPhone and press Run. The app targets iOS 17 or later. No Apple credentials or provisioning profiles belong in this repository.

To check the simulator build without a signing team, run this from the repository root.

```sh
xcodebuild -project mobile/ios/Digest.xcodeproj -scheme Digest \
  -destination 'generic/platform=iOS Simulator' build
```

The simulator supports the paste flow. QR scanning uses VisionKit on supported iPhones. The Xcode project is checked in. If you change its structure, update `ios/project.yml` and run `xcodegen generate` in `mobile/ios`.

### Android

Open [mobile/android](android) in Android Studio with JDK 17, Gradle 8.9 and Android SDK platform 35. Select a phone running Android 8.0 or later with an up-to-date Android System WebView and press Run. For a command-line development build, set `ANDROID_HOME` and use Gradle 8.9 from the repository root.

```sh
gradle -p mobile/android :app:assembleDebug :app:lintDebug
adb install -r mobile/android/app/build/outputs/apk/debug/app-debug.apk
```

This builds a development APK signed with the local debug key. Keep release signing keys outside the checkout.

## Daily use

- Tap **Meal**, **Bowel**, **Symptom**, **Dose** or **Cannabis** to open the editor. Tap **Log** from any tab for the same options and recent meals with saved components. Recheck portions and enzyme use before saving. New entries start at the present time even if you're browsing a past date. Change **When** for an earlier event.
- **Routine** saves reusable items. Choose **Current** or **As needed** for a shortcut on the journal. Tap a shortcut, check the event and amount, then save. Editing a routine never records a dose. The shortcut shows the latest recorded event for today in the journal time zone.
- Long-press the app icon for meal, symptom, bowel and routine shortcuts on supported launchers.
- Tap a date to browse, **Daily overview** for nutrition and connected data, or **Insights** for patterns, charts and planning. **More** opens Foods, Connections and Settings. Use Settings for calendar reminders and export. [The journal guide](../docs/journal.md) covers the shared features.

The iPhone client uses SwiftUI and WKWebView. Android uses a Java activity and Android WebView. They share the server’s journal and mobile layout, with native pairing, shortcuts, file selection and export. The server handles integrations and optional analysis. Leave it running. There is no offline queue. Wait for a save confirmation before closing an entry.

## Disconnect and troubleshoot

- **Lost phone** — In the computer browser, open **Connections**, identify the device by platform and pairing time, then choose **Disconnect** and confirm. To revoke all phone sessions and cancel a pending code, run `npm run phone -- --revoke-all` on the host. Revocation blocks further server requests. It cannot erase previously viewed content or exported files.
- **New server or expired session** — Disconnect under **More → Connections**. On the connection error screen, choose **Forget this server** and pair again. If you forgot the server offline, also revoke the phone on the computer. Sessions last up to 90 days. Pair again after restoring a backup.
- **Cannot connect** — Open the configured HTTPS URL in the phone browser, check the network or VPN, and run `npm run doctor` on the host. Fix certificate or connectivity errors before trying a new code. The pairing endpoint requires direct HTTPS access without a redirect or an extra proxy login.
- **Return to local use** — Stop Digest, run `npm run phone -- --local`, restart, and separately remove the reverse proxy if you no longer need it. Changing the configured origin with this command revokes existing phones.
