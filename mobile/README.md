# CrewView iOS foundation

Baseline main 0da02a16e93b264f495450b042634f3fe223ed9d. Vercel production
deployment dpl_BQYoC18CYLG51kXEBYXVGrKBD9gx was READY during inspection.
Recheck production branch and preview triggers before authorizing a push.
Keep mobile tooling and tests out of the public deployment when integrating.

From mobile/ with Node 24 and npm 11 run

    npm ci --ignore-scripts
    npm test
    npm run sync

The checked-in Xcode project uses Swift Package Manager. On a Mac with
Xcode 26 or newer, open ios/App/App.xcodeproj and select an iPhone simulator.
Check the deployment target against WebKit module and PDF.js API support
on the oldest supported OS. Signing and bundle registration remain pending.

build.mjs recreates www from the parent directory. Never edit www or
ios/App/App/public by hand. The mobile build removes PWA registration,
guards missing fit button labels and uses local PDF.js modules. English OCR and the airport directory are packaged locally.
Optional Node graphics packages are excluded via .npmrc. Review the CLI
plist dependency advisory before CI. Only process trusted build metadata.

fictional.pdf contains invented January 2030 rows with a deliberately
different printed duty total for the source reconciliation test. Import
it with external requests blocked, verify 31 days, then reload and check
MH144 remains visible. It is excluded from the app bundle.

## Offline verification

Run python offline.py after syncing on Linux with Python Playwright and
/usr/bin/chromium. The loopback server serves only the synced public directory.
Fresh contexts block requests outside that origin. The test creates a synthetic
screenshot in memory and verifies OCR text, PDF restoration and matching sample
calculator output. It does not certify operational calculations.

The CSV and MIT notice are extracted unchanged from the PyPI airportsdata
20261207 wheel. On updates review licensing, change the cache key in build.mjs
and verify the new digest in test.mjs. English 4.0.0_best_int is the default
Tesseract.js 5 LSTM dataset. Both WASM loaders embed their own binary.
Vendor CDN defaults are overridden. No external app services are required
for the tested workflows. npm and SwiftPM may need network access at build time.

The CLI chain uses plist 3.1.1. GHSA-rwwr-mcmf-whxp flags versions below
5.0.1 for binary parsing. The installed parser uses XML DOM. Avoid untrusted
build inputs and recheck upstream compatibility before CI. No forced overrides.
