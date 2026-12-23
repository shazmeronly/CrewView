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
guards missing fit button labels and uses local PDF.js modules. OCR and
the full airport list still require network access on a fresh installation.
Optional Node graphics packages are excluded via .npmrc. Review the CLI
plist dependency advisory before CI. Only process trusted build metadata.

fictional.pdf contains invented January 2030 rows with a deliberately
different printed duty total for the source reconciliation test. Import
it with external requests blocked, verify 31 days, then reload and check
MH144 remains visible. It is excluded from the app bundle.
