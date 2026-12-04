# ScamOwl: All Links in One Place

Everything you need, on one page. Passwords and keys are **not** here. They stay in your private cheat sheet.

## The app

| What | Link |
|---|---|
| ScamOwl app (live) | https://scamowl.app/ |
| GitHub project | https://github.com/KarimHaidari2/ScamSense_App |
| Privacy Policy | https://scamowl.app/privacy.html |
| Terms of Use | https://scamowl.app/terms.html |
| **Owner dashboard** (only you) | https://scamowl.app/owner.html |
| Owner dashboard with sample data | https://scamowl.app/owner.html?demo |

## The two Google scripts

Open the **Copy the code** link, select all, copy, and paste it into that script on script.google.com.

| Script | Copy the code | See on GitHub |
|---|---|---|
| **ScamOwl Daily Report** (morning report + Gmail blocking) | [Copy the code](https://raw.githubusercontent.com/KarimHaidari2/ScamSense_App/main/daily-report/Code.gs) | [daily-report/](https://github.com/KarimHaidari2/ScamSense_App/tree/main/daily-report) |
| **Mahi Server** (lets Mahi answer and search the web) | [Copy the code](https://raw.githubusercontent.com/KarimHaidari2/ScamSense_App/main/mahi-server/Code.gs) | [mahi-server/](https://github.com/KarimHaidari2/ScamSense_App/tree/main/mahi-server) |

Where to paste the code: https://script.google.com (open the script with the matching name).

## ScamOwl Server (the "Mahi Server" script): what to run

| Run this | What it does |
|---|---|
| `setupServer` | Run once. Makes your **ScamOwl Owner Dashboard** Google Sheet (Users, Activity, Alerts) and the 8 AM report timer for every user. The log shows the Sheet's link. |
| `sendReportsNow` | Sends every user their daily report right now (for testing) |
| `sendWeeklyNow` | Sends you this week's owner summary right now (it also comes every Monday at 8 AM) |
| `setupSupport` | Run once (asks for Google Drive). Makes the **Cases**, **Messages**, and **Quick replies** tabs and the private photo folder for live help |
| `setupPush` | Optional. Makes the phone-alert keys and the **Phone alerts** tab (it also happens by itself the first time you tap Turn on phone alerts) |
| (no setup needed) | Accounts: the server makes its own `PW_PEPPER` Script Property the first time someone makes a password. **Never delete or change PW_PEPPER**, or every password stops working (people would need Forgot password). Signed-in devices are in the **Sessions** tab. |
| `writeServicesTab` | Adds or refreshes the **Services** tab in the dashboard: every outside service, why we use it, and what it costs |
| `setupFtc` | Run once after adding the Script Property `FTC_API_KEY` (free key: https://api.data.gov/signup/). Reads the FTC's public scam-call complaints every hour for **Scam Radar** and adds numbers reported 5+ times to every phone's scam list. (Opening Scam Radar in the Owner app also starts it.) |

## Daily Report: what to run

Pick the function from the menu at the top of the script editor and click **Run**.

| Run this | What it does |
|---|---|
| `setup` | Turns on the 8 AM report and blocking every 15 minutes |
| `sendReportNow` | Sends a report right now (for testing) |
| `connectOutlook` | Adds Outlook to the report (follow the steps in the log) |
| `finishOutlook` | Use this only if `connectOutlook` stopped waiting before you were done |
| `showAppLink` | Shows the link to paste into the app: Settings → Advanced → Daily report link |
| `auditInbox` | **Inbox check:** runs ScamOwl on your last 500 Gmail and 500 Outlook emails without blocking anything, and lists every one it would flag in a Google Sheet ("ScamOwl Inbox Check"). Mark each Real or Scam. Run it again if it pauses. |
| `auditSpam` | **Spam check:** runs ScamOwl on your Gmail Spam and Outlook Junk folders (last 30 days) and lists every email with what it would say, so you can see how many scams it catches |
| `auditReset` | Starts the inbox and spam checks over with new sheets |
| `stopDailyReport` / `stopBlocking` | Turns the report or the blocking off |

## Accounts and consoles

| What | Link |
|---|---|
| Google Apps Script (both scripts) | https://script.google.com |
| Google Cloud project (Gmail sign-in) | https://console.cloud.google.com |
| Claude Console (AI key, spending limit) | https://console.anthropic.com |
| Azure portal (Outlook app "scamsense") | https://portal.azure.com |
| Azure app registrations | https://portal.azure.com/#view/Microsoft_AAD_IAM/ActiveDirectoryMenuBlade/~/RegisteredApps |
| Microsoft sign-in code page | https://microsoft.com/devicelogin |
| Remove Outlook access | https://account.live.com/consent/Manage |
| Remove Google access | https://myaccount.google.com/permissions |

## Public IDs (safe to share)

| What | Value |
|---|---|
| Microsoft app (client) ID | `1187ff8b-fa16-43d4-acb6-788bb696c627` |
| Old public Mahi server link (archived Dec 2, 2026; the apps use it only as a name the front door recognizes) | https://script.google.com/macros/s/AKfycbz_Lw2GX89fmcu1Dq2T_ueiPwPD8-JkvKHiCmqDqlkY01GmiR7Cw9wE5iV1GIgUWnZg/exec |
| Front door (every app request goes here) | https://scamsense-514006.appspot.com |

The Mahi Server's real address is private: Apps Script → Deploy → Manage deployments → **Private (door only)**. It's never written here.

## ScamOwl Shield and the front door

| What | Link |
|---|---|
| Shield page (Owner app) | https://scamowl.app/owner.html#security |
| Shield Live (public) | https://scamowl.app/shield-live.html |
| Scam Radar (Owner app) | https://scamowl.app/owner.html#radar |
| Scam Radar with sample data | https://scamowl.app/owner.html?demo#radar |
| FTC data key signup (free) | https://api.data.gov/signup/ |
| Shield Live with sample data | https://scamowl.app/shield-live.html?demo |
| Cloud Shell | https://shell.cloud.google.com |
| Google Cloud project scamsense-514006 | https://console.cloud.google.com/home/dashboard?project=scamsense-514006 |
| App Engine (front door) | https://console.cloud.google.com/appengine?project=scamsense-514006 |
| Front door logs | https://console.cloud.google.com/logs/query?project=scamsense-514006 |
| Billing (free trial ends Mar 2, 2027; $1 budget alert) | https://console.cloud.google.com/billing |
| Door setup (paste into Cloud Shell) | `bash <(curl -fsSL https://raw.githubusercontent.com/KarimHaidari2/ScamSense_App/main/door/setup.sh)` (add `new` to set a new private address) |
| FBI crime report | https://www.ic3.gov |
| Who runs an IP address | https://search.arin.net/rdap/ |

**Updating the server:** paste Code.gs → Deploy → Manage deployments → **Private (door only)** → ✏️ → New version → Deploy.

## Guides

| Guide | Link |
|---|---|
| Outlook setup (Azure) | [docs/outlook-setup.md](docs/outlook-setup.md) |
| How the app is built (file map) | [README.md](README.md) |
| Services we use (Twilio, Trestle, AI…) and why | [docs/services.md](docs/services.md) |

## Never put these on GitHub

- The AI key (it lives only in each script's **Project Settings → Script Properties** as `ANTHROPIC_API_KEY`)
- The phone check keys (Mahi Server Script Properties: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_VERIFY_SID`, `TRESTLE_API_KEY`)
- The optional leak check key (`HIBP_API_KEY`)
- The FTC data key (`FTC_API_KEY`)
- `DOOR_SECRET` (Mahi Server Script Properties and Cloud Shell `~/scamsense-door/.secret`) and the private server address

Script Property `OWNER_LOGINS` (not secret): the Google email(s) allowed into the Owner dashboard, comma-separated.
- Any password
- The daily report link with `?key=` at the end
