# ScamOwl phone apps

One app for **iPhone, iPad, Mac (Apple chip) and Android**. It shows the live ScamOwl app
(https://scamowl.app), so every website update reaches the phone apps right away, and adds the protection
only an installed app can give:

| | Android | iPhone / iPad |
|---|---|---|
| Scam calls | Checked **before they ring** (numbers not in contacts). Scam numbers are silenced or blocked, with a note saying why. Faked caller ID too. | Calls from scam numbers show **"Scam Likely - ScamOwl"**, or are blocked. |
| Scam texts | Share → ScamOwl (Android lets only the main texting app read texts) | Texts from unknown senders are checked **on the phone** and scams go to **Junk**. Texts never leave the phone. |
| Anything | Share → ScamOwl | Share → ScamOwl (answer shown right away, on the phone) |

The scam-number list comes from the ScamOwl server (`mode: "numbers"`): numbers 2+ different people
reported, plus ones the owner marked `verified` in the **Scam numbers** tab. `cleared` removes a number.

## If Xcode says "Missing package product 'CapApp-SPM'"

`npx cap sync ios` on the Mac once wrote a broken line into `ios/App/CapApp-SPM/Package.swift`
(`.iOS(.v"$)` instead of `.iOS(.v15)`). Fix, then check it resolves:

```
cd ~/ScamSense_App/mobile && sed -i '' -E 's/\.iOS\(\.v[^)]*\)/.iOS(.v15)/' ios/App/CapApp-SPM/Package.swift && cd ios/App/CapApp-SPM && swift package resolve
```

## Shipping a new TestFlight build

1. Raise the build number (General tab → Build, e.g. 1 → 2) on all four targets.
2. Pick "Any iOS Device (arm64)" → Product → Archive → Distribute App → App Store Connect.
3. In App Store Connect → TestFlight, add the build to the "Testers" group.

## Next time on the Mac (to do)

1. `cd ~/ScamSense_App && git pull`, then `open mobile/ios/App/App.xcworkspace`.
2. Plug in the iPhone, pick it at the top of Xcode, press ▶ Run. This brings:
   - **Test my call protection** (Phone protection → Scam calls → Test it)
   - **Daily background update** of the scam-number list (no need to open the app)
   - a fresh 7 days on the free account (until the $99 account is set up)
3. On the iPhone: ScamOwl → Phone protection → Scam calls → **Update now**, then **Test it** with a friend's number.
4. If Xcode shows a red error, take a screenshot and send it to Claude.

## What's where

- `capacitor.config.json`: app name ScamOwl, ID `app.scamowl`, loads https://scamowl.app
- `android/app/src/main/java/app/scamowl/`: `ScamCallScreeningService` (calls), `ScamNumbers` (the list),
  `ScamOwlProtectPlugin` (talks to the app screens), `MainActivity` (Share → ScamOwl)
- `ios/App/App/`: `ScamOwlProtectPlugin.swift`, `MainViewController.swift`, `App.entitlements` (App Group)
- `ios/ScamOwlShared/`: `ScamOwlCheck.swift` + `scamowl-rules.js` (the scam rules, run on the phone)
- `ios/ScamOwlTexts/`, `ios/ScamOwlCalls/`, `ios/ScamOwlShare/`: the three iPhone extensions
- `../js/46-phone-protect.js`: the "Phone protection" card and screen (only shown inside the app)

After changing the scam rules (`js/02-scam-rules.js`): `node scripts/build-rules.js`.

## Android: build and install

On Windows or Mac: install **Android Studio**, open the `mobile/android` folder, press ▶ Run with the phone
plugged in (USB debugging on). Or build an APK: `cd mobile/android && ./gradlew assembleDebug`.

Google Play: a developer account ($25 once) → Android Studio → Build → Generate Signed App Bundle → upload.
Keep the signing key file safe and private (never on GitHub).

## iPhone: build and install (Mac)

1. Install **Xcode** (App Store, with the iOS platform) and **Node.js** (nodejs.org, LTS). The app needs iOS 15 or newer.
2. `cd mobile && npm install && npx cap sync ios && npx cap open ios`
3. Xcode → **App** target → Signing & Capabilities → Team: your Apple account.
   Check that **App Groups** shows `group.app.scamowl` (add it with + Capability if not).
4. The three extensions (**ScamOwlTexts**, **ScamOwlCalls**, **ScamOwlShare**) are already in the Xcode project
   (added by `python3 scripts/add-ios-extensions.py`, safe to re-run). For each of them, open its target →
   Signing & Capabilities → choose the same **Team**. They share the App Group `group.app.scamowl`
   (`ios/ScamOwlShared/ScamOwlExtension.entitlements`).
5. New Xcode (iOS 27 SDK) needs the scene life cycle (`SceneDelegate.swift`) and iOS 15 or newer. Both are done.
6. Plug in the iPhone, choose it at the top, press ▶ Run.
7. On the iPhone: Settings → Apps → Messages → Unknown & Spam → **ScamOwl**, and
   Settings → Apps → Phone → Call Blocking & Identification → **ScamOwl**.

App Store: Apple Developer Program ($99/year) → Product → Archive → Distribute → App Store Connect →
TestFlight first, then submit for review. iPad and Mac (Apple chip) use the same app.
