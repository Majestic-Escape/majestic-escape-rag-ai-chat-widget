# Deployment

Production runs on two Oracle Cloud servers in Mumbai (me-a and me-b) behind a free Oracle network load balancer. Caddy on each server handles HTTPS and sends `support.majesticescape.in` to this service, which runs as the systemd service `me-widget`.

Only one copy may run, because support rooms and rate limits live in memory. It runs on me-a. me-b keeps a built copy that is started by hand only if me-a fails. Running more copies would first need Redis-backed rate limits and a Socket.IO Redis adapter.

Server setup, the release script, rollback, failover and auto-deploy are documented in the private ops repo: [majestic-escape-ops, `oracle/`](https://github.com/Majestic-Escape/majestic-escape-ops/tree/main/oracle). This file covers what is specific to this service.

The old staging copies (`user.me.coderelix.in`, `admin.me.coderelix.in` and a staging widget) ran on Vercel and Railway and are not running now.

## How a change goes live

Every commit pushed to `production` is built (`npm ci && npm run build`) and released automatically within a few minutes by `me-autodeploy`, a timer on me-a. A release goes live only if `/api/health` answers `"ok":true`. If it does not, the previous release stays live. The owner gets an email for every deploy. The same timer deploys `development` (the default branch) to dev and `staging` to staging.

To ship a change, branch from `development` and open a PR into it. Once merged, it is on dev within minutes. When it works on dev, open a PR from `development` to `staging` and check it on staging. Then open a PR from `staging` to `production`. Never push to `production` directly.

To undo a change, revert it on `production`. The revert deploys like any other commit. The ops README explains how to switch back to an older release by hand.

Dev: https://majestic-escape-dev.duckdns.org. Staging: https://majestic-escape-staging.duckdns.org. For the other apps put `admin.`, `api.`, `chat.` or `support.` in front, for example https://support.majestic-escape-dev.duckdns.org for this service. The site and admin there ask for a login. The test accounts `guest@`, `host@` and `admin@majestic-escape-dev.test` (staging: `@majestic-escape-staging.test`) sign in with that environment's test code. The code works only for `.test` addresses and never on live. Ask the owner for the login and the code. No real email is sent, Razorpay is in test mode, KYC is simulated, photos go to separate test buckets, and each environment has its own database (a copy of live's listings with people's details removed). Details: the ops README, sections "Auto-deploy" and "Dev and staging environments".

## Settings

Settings and secrets live on the servers in `/etc/majestic/widget.env`, not in this repo. [`.env.example`](.env.example) lists every variable. Keep the file the same on me-a and me-b. The service reads it when it starts, so restart it on me-a after a change: `sudo systemctl restart me-widget`. The build does not see this file (see "Env vars are not available during the build" in [`CLAUDE.md`](CLAUDE.md)).

The settings that break production when they are wrong:

| Where | Variable | Production value |
|---|---|---|
| this service (`widget.env`) | `MONGODB_URI` | the production Atlas database |
| this service | `JWT_SECRET` | exactly the same as `server.me`'s, or signed-in users look anonymous |
| this service | `ALLOWED_ORIGINS` | `https://majesticescape.in,https://www.majesticescape.in,https://admin.majesticescape.in` |
| this service | `ADMIN_EMAILS`, `ADMIN_USER_IDS` | leave blank: admins are looked up in the database |
| user.website (`site.env`) | `NEXT_PUBLIC_CHAT_WIDGET_URL` | `https://support.majesticescape.in/embed/widget.js` |
| admin.site (`admin.env`) | `NEXT_PUBLIC_SUPPORT_SOCKET_URL` | `https://support.majesticescape.in` |

Without `NEXT_PUBLIC_CHAT_WIDGET_URL` the site does not load the widget on its public domain and logs a `console.error` that names the variable. Without `NEXT_PUBLIC_SUPPORT_SOCKET_URL` the admin reply console cannot reach the support socket. The site and admin read both at build time, so a change takes effect with their next release.

One-time database setup (the Atlas Vector Search index `listing_vector_index`) is in [`CLAUDE.md`](CLAUDE.md): `npm run atlas:create-index`.

## Checks after a deploy or a settings change

```bash
# 1. Health. changeStream.isRunning must be true.
curl https://support.majesticescape.in/api/health

# 2. The bundle loads and is open to every origin.
curl -sI -H "Origin: https://majesticescape.in" https://support.majesticescape.in/embed/widget.js \
  | grep -i -E "^HTTP|access-control-allow-origin|content-type"
# Expect: 200, access-control-allow-origin: *, application/javascript

# 3. The site's origin may call the chat API.
curl -s -o /dev/null -w "%{http_code}\n" -X OPTIONS \
  -H "Origin: https://majesticescape.in" -H "Access-Control-Request-Method: POST" \
  https://support.majesticescape.in/api/chat
# Expect: 204

# 4. Any other origin is refused.
curl -s -o /dev/null -w "%{http_code}\n" -X OPTIONS \
  -H "Origin: https://attacker.example.com" -H "Access-Control-Request-Method: POST" \
  https://support.majesticescape.in/api/chat
# Expect: 403
```

Then in a browser: open `https://majesticescape.in/stays`, open the chat, switch to **Support** (it should say "Connected" within 1 to 2 seconds), and reply from `https://admin.majesticescape.in/dashboard/support-chat`.

## Switches

Set these in `widget.env` on both servers, then restart the service on me-a.

| To | Set | What happens |
|---|---|---|
| Turn off dated search only | `RAG_DATED_SEARCH=off` | The editor's date fields disappear on the next panel open. Saved dates are ignored and dropped at the guest's next change, and stays are searched without dates. Nothing to clean up. |
| Turn off AI drafting only | `RAG_AI_DRAFT=off` | Typed messages get "Use the filter buttons to set your search." Filters, chips and stay cards keep working with zero model calls. Do not use the admin AI switch for this: it closes the whole AI tab, filters included. |

To pause AI spending without a restart, remove credit or set a spend limit in the Anthropic Console. Drafting then rests 10 minutes at a time and answers "use the filter buttons".

## Logs and common fixes

Logs: `journalctl -u me-widget` on me-a.

| Problem | What to check |
|---|---|
| Drafting tells everyone to use the filter buttons | Log line `[llm] anthropic:claude-haiku-5-5: … paused 10 min` means Anthropic credit or a spend limit ran out. Refill; drafting resumes by itself after the pause. |
| AI spend for one day | The `ai_usage` row with `_id: "<India date>"`: `attempts` (reserved against the cap, failed calls included), `calls` (answered, so billed), `tokensIn`, `tokensOut`, `cacheRead`, `cacheWrite`. |
| Support tab stays on "Connecting…" | The site's origin must be in `ALLOWED_ORIGINS`. For the admin console, check `NEXT_PUBLIC_SUPPORT_SOCKET_URL`. |
| Listing edits never reach the chat | `/api/health` must show `changeStream.isRunning: true`. A log line saying the resume token expired is self-healing. Backfill missed edits with `POST /api/admin/embed-all` (admin JWT). Repeated `[changeStream] worker fatal` lines without recovery mean an Atlas auth or network problem. |
| The service will not start | The end of the journal names the cause, usually a missing `MONGODB_URI` or `JWT_SECRET` in `widget.env`. |
