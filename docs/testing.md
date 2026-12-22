# Verification

Use Node 24, npm and a local PostgreSQL installation. Run `npm ci`, then `npm run typecheck`, `npm run lint`, `npm test` and `npm run build`.

Database tests use a fresh empty loopback database whose name begins with sophia_test. Use a local test role permitted to create roles and schemas. The harness creates minimal auth fixtures and applies the real migrations. Use a new database for each run. Never supply a hosted connection. Example for a local development cluster with suitable local authentication follows.

```sh
createdb -h 127.0.0.1 sophia_test_db
TEST_DATABASE_URL=postgresql://127.0.0.1/sophia_test_db npm run test:db
npx playwright install chromium
createdb -h 127.0.0.1 sophia_test_web
TEST_DATABASE_URL=postgresql://127.0.0.1/sophia_test_web npm run test:e2e
```

Use CHROMIUM_PATH for an existing compatible Chromium executable. Set PRIVATE_TEST=1 only in an authorised local checkout with the private bank. By default the fixtures are synthetic. Browser tests simulate the Supabase login identity and HTTP transport, then call PostgreSQL as the authenticated role. They cover saved progress, two browser contexts, two users, recovery and opt-out, failed submissions, sign-out and expiry. They do not validate Google credentials or the provider redirect. Verify those in production using the deployment checklist.
