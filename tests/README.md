# CrewView V2 preview checks

Run from the repository root in a disposable checkout. These checks use synthetic roster data, a mock Supabase HTTP service and an in-memory Postgres instance. They require no real keys.

1. Run `npm ci --ignore-scripts --omit=optional` and `npm install --no-save @electric-sql/pglite@0.6.4`.
2. Run `node tests/rls.mjs`. This checks the migration twice, two independent owners, duplicate revisions, cross-account writes, anonymous reads and delete denial.
3. Install Python Playwright and Chromium with `python -m pip install playwright` and `python -m playwright install chromium`.
4. Build the local test site and serve it.

```sh
SUPABASE_URL=https://abcdefghijklmnopqrst.supabase.co SUPABASE_PUBLISHABLE_KEY=sb_publishable_test node build.mjs
cp dist/quickcalc.html dist/quickcalc
python -m http.server 8197 --bind 127.0.0.1 -d dist
```

5. In a second terminal run `python tests/cloud.py`. It uses two mobile browser contexts, imports an old roster, checks restoration on a new device, simulates offline edits, resolves a conflict, restores a previous version and checks guest isolation.

## Deployment

Apply `supabase/crewview.sql` once to the intended Supabase project before relying on backups. Only use the publishable key in the browser. Verify with two test accounts and synthetic data before inviting crew. A cloud removal appends a tombstone. Previous revisions remain accessible to their owner until account deletion. Local storage has browser-specific limits and is not encrypted by CrewView. Signing out hides offline copies without erasing them. Do not use shared devices. Original PDF files and photos are excluded from backup.
