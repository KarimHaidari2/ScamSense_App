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
4. Add the three extensions (File → New → Target…), each with Team set and **App Groups** `group.app.scamowl`:
   - **Message Filter Extension**, name `ScamOwlTexts`, bundle ID `app.scamowl.texts` →
     replace its Swift file with `ios/ScamOwlTexts/MessageFilterExtension.swift`
   - **Call Directory Extension**, name `ScamOwlCalls`, bundle ID `app.scamowl.calls` →
     replace its Swift file with `ios/ScamOwlCalls/CallDirectoryHandler.swift`
   - **Share Extension**, name `ScamOwlShare`, bundle ID `app.scamowl.share` →
     replace its Swift file with `ios/ScamOwlShare/ShareViewController.swift`, delete its storyboard,
     and in its Info.plist set `NSExtensionPrincipalClass` = `$(PRODUCT_MODULE_NAME).ShareViewController`
     (remove `NSExtensionMainStoryboard`)
   When Xcode asks "Activate scheme?", choose **Cancel**.
5. Add `ios/ScamOwlShared/ScamOwlCheck.swift` to all three extensions (target membership), and
   `ios/ScamOwlShared/scamowl-rules.js` to **ScamOwlTexts** and **ScamOwlShare** (as a resource).
6. Plug in the iPhone, choose it at the top, press ▶ Run.
7. On the iPhone: Settings → Apps → Messages → Unknown & Spam → **ScamOwl**, and
   Settings → Apps → Phone → Call Blocking & Identification → **ScamOwl**.

App Store: Apple Developer Program ($99/year) → Product → Archive → Distribute → App Store Connect →
TestFlight first, then submit for review. iPad and Mac (Apple chip) use the same app.
