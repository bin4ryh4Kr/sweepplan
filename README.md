<p align="center"><img src="docs/icon.png" width="128" alt="SweepPlan icon"></p>
<h1 align="center">SweepPlan</h1>
<p align="center">A free bidding app for commercial cleaners. Survey the facility, model the labor and cost, compare schedules, and send the proposal from your phone.</p>
<p align="center">Made by <a href="https://www.beautyandmusclepm.com/?utm_source=github&utm_medium=readme&utm_campaign=sweepplan">Beauty &amp; Muscle</a>, a veteran-owned and woman-owned cleaning company in coastal North Carolina.</p>
<p align="center"><img src="docs/screen-sites.png" width="240" alt="SweepPlan site portfolio"> <img src="docs/screen-facility.png" width="240" alt="SweepPlan facility survey"></p>

> **Preview.** SweepPlan is an early public preview. The core bidding flow works; some features below are still being checked on real phones (noted where that applies). Back up your data from Settings.

Cleaning homes instead? See its sister app, [Roomleaf](https://github.com/bin4ryh4Kr/roomleaf).

## Download

**Android:** get it free at **[beautyandmusclepm.com/apps](https://beautyandmusclepm.com/apps?utm_source=github&utm_medium=readme&utm_campaign=sweepplan)**. Fill in the short form, tap the download, and open the `.apk` on your phone. Your phone will ask you to allow the install. The app does not update itself: get new versions from the same page and install over the old one to keep your data.

**iPhone:** not yet.

## What it does

- **Facility survey:** areas, floor types, restrooms, traffic and extras for offices, medical offices, gyms and more.
- **Cost model:** labor, supplies and margin from your own rates, with the assumptions shown so you can defend the number.
- **Schedule comparison:** see the same site priced at different visits per week side by side.
- **Site portfolio:** keep every site you bid or clean, ready for re-bids.
- **Proposals and invoices:** branded PDFs with your logo, ready to share.
- **Scope of work drafts:** turn walkthrough notes into a scope sorted by area, with your exclusions carried over. Anything missing from the draft is listed for you to review.
- **Pipeline and schedule:** track leads, plan the week, check crew capacity and catch double bookings.
- **Timesheets, expenses and mileage:** log them by hand and share a report.
- **Room scan (optional):** take up to four photos of a room and the AI suggests the room type, floor, condition and cleaning tasks for you to review. It never sets the area or the price.
- **Online AI (optional):** free, with nothing to download and no account. It reads room photos and receipts and drafts scope wording. There is a daily limit shared by everyone using the apps. If you work without signal, you can add an offline AI in Settings (about 2.8 GB, recent phones only).
- **Floor measuring with AR (optional, being tested):** mark four corners on phones that support Google Play Services for AR and see each wall length as you go. Check it against a tape measure; typing dimensions always works.

No account, no ads, no tracking. Your sites, prices and documents stay on your phone, so use the backup in Settings. The small line at the bottom of each PDF says the app came from us.

The app goes online only when you ask for it. When you tap an AI button, the photos or notes you chose go to our AI service on Cloudflare, which answers and does not store them or use them to train AI. The app tells you this before the first time. To enforce the daily limit, the service keeps a scrambled code made from your network address, and the next day's use clears it. Keep people, patient information and paperwork out of your photos. The optional offline AI downloads from Hugging Face.

Nothing in this app is legal, tax or pricing advice. Check your terms and prices for your own business and state.

## Build it

Needs Node 22 or newer. Android also needs JDK 21 and the Android SDK with the NDK and CMake (the on-phone AI engine is compiled from source).

```sh
npm install
npm test            # pricing, documents and storage checks
npm run dev         # run it in a browser
npm run android     # release build; signing needs your own key
```

The shared pricing, documents and operations code is in `packages/core`; the SweepPlan screens are in `apps/premisefield` (its original internal name, kept so updates keep saved data).

Built with React, Vite, Capacitor, jsPDF and llama.cpp.
