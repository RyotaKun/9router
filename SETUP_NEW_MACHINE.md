# 9Router — New Machine Setup Guide (`RyotaKun/9router`)

This guide sets up your custom `RyotaKun/9router` fork in production standalone mode on `http://127.0.0.1:20128`.

Already running 9Router and want a newer upstream version? Follow [UPGRADE_FROM_UPSTREAM.md](UPGRADE_FROM_UPSTREAM.md).

---

## Quick Agent Prompt (Copy-Paste)

Paste this into Antigravity, Claude Code, or Codex on your new computer:

```text
Set up my custom 9Router fork on this computer so it runs in production mode on http://127.0.0.1:20128.

Repository: https://github.com/RyotaKun/9router (branch: master)
Upstream (add as `upstream` remote): https://github.com/decolua/9router

Steps:
1. Check prerequisites: verify Git and Node.js >= 20.18.1 (Node 22 LTS or 24 preferred) is on PATH — the Windows start scripts call bare `node`, so a portable Node must be added to the user PATH.
   - Corporate network check: run `node -e "fetch('https://api.anthropic.com/v1/models').then(r=>console.log('ok',r.status)).catch(e=>console.log('FAIL',e.cause?.code))"`. If it prints `FAIL UNABLE_TO_GET_ISSUER_CERT_LOCALLY`, the network re-signs HTTPS with a CA that Windows trusts but Node does not. Set the user environment variable `NODE_USE_SYSTEM_CA=1` (do NOT disable TLS verification), and run the remaining steps with it set. It cannot go in `.env` — Node reads it before loading the env file.
2. Clone https://github.com/RyotaKun/9router into my repos folder (ask me the path if not obvious) and add `upstream` remote pointing to https://github.com/decolua/9router.
3. Run `npm install`, then confirm `node -e "require('better-sqlite3')"` succeeds. It is an optionalDependency, so npm skips it silently if its install fails, but `npm run build` fails without it (`Module not found: Can't resolve 'better-sqlite3'`). If it is missing, run `npm install better-sqlite3 --no-save --foreground-scripts` to see the real error (usually the certificate issue above; with no prebuilt binary it compiles from source and needs Python + VS C++ build tools).
4. Create `.env` from `.env.example`:
   - Generate a strong random `JWT_SECRET` and ask me for `INITIAL_PASSWORD` (or set a temporary one and tell me).
   - Set `PORT=20128`, `NODE_ENV=production`, `ENABLE_REQUEST_LOGS=false`, `OBSERVABILITY_ENABLED=false`, `AUTH_COOKIE_SECURE=false`, `REQUIRE_API_KEY=false`, `BASE_URL=http://localhost:20128`, `NEXT_PUBLIC_BASE_URL=http://localhost:20128`.
   - On Windows, remove/comment out `DATA_DIR=/var/lib/9router` so 9Router defaults to `%APPDATA%\9router\db\data.sqlite`.
   - If I am migrating an existing `data.sqlite` from my old PC, ask me before overwriting and keep the same `API_KEY_SECRET`, `MACHINE_ID_SALT`, and `JWT_SECRET`.
5. Run `npm run build` (uses webpack + automatically runs `postbuild` to copy standalone assets into `.next/standalone/custom-server.js`).
6. Start 9Router on port 20128:
   - On Windows: use `scripts\start-9router.bat` (or `scripts\start-9router-silent.vbs` for background/silent mode — all scripts already use relative paths, `--dns-result-order=ipv4first`, and `FETCH_CONNECT_TIMEOUT_MS=300000`). Optionally create a `9Router.lnk` shortcut in `shell:startup` pointing to `scripts\start-9router-silent.vbs` for auto-start on login.
   - On macOS/Linux: run `PORT=20128 HOSTNAME=127.0.0.1 NODE_ENV=production NODE_OPTIONS="--dns-result-order=ipv4first" FETCH_CONNECT_TIMEOUT_MS=300000 node --dns-result-order=ipv4first --max-old-space-size=512 --env-file=.env .next/standalone/custom-server.js`.
7. Verify with `http://127.0.0.1:20128/api/health` (`{"ok":true}`) and `http://127.0.0.1:20128/api/version`, and report the dashboard URL (`http://127.0.0.1:20128`) and API base URL (`http://127.0.0.1:20128/v1`).
```

---

## Manual Step-by-Step Setup

### 1. Prerequisites
- **Git**
- **Node.js `>= 20.18.1`** (Node 22 LTS or Node 24 recommended), on PATH — the Windows start scripts call bare `node`
- **Corporate network / TLS inspection:** if Node HTTPS calls fail with `UNABLE_TO_GET_ISSUER_CERT_LOCALLY`, set the user env var `NODE_USE_SYSTEM_CA=1` before continuing. See [Troubleshooting](#troubleshooting).

### 2. Clone the Fork
```powershell
git clone https://github.com/RyotaKun/9router.git
cd 9router
git remote add upstream https://github.com/decolua/9router.git
```

### 3. Install Dependencies
```powershell
npm install
```
Then confirm the SQLite driver installed:
```powershell
node -e "require('better-sqlite3'); console.log('better-sqlite3 OK')"
```
*(`better-sqlite3` is optional **at runtime** — 9Router falls back to `node:sqlite` / `sql.js` — but **`npm run build` fails without it**. npm skips a failed optional install silently. See [Troubleshooting](#troubleshooting).)*

### 4. Configure `.env`
```powershell
Copy-Item .env.example .env
```

Edit `.env`:
```env
JWT_SECRET=<generate-a-long-random-string>
INITIAL_PASSWORD=<your-dashboard-login-password>
PORT=20128
NODE_ENV=production

API_KEY_SECRET=endpoint-proxy-api-key-secret
MACHINE_ID_SALT=endpoint-proxy-salt
ENABLE_REQUEST_LOGS=false
OBSERVABILITY_ENABLED=false
AUTH_COOKIE_SECURE=false
REQUIRE_API_KEY=false

BASE_URL=http://localhost:20128
CLOUD_URL=https://9router.com
NEXT_PUBLIC_BASE_URL=http://localhost:20128
NEXT_PUBLIC_CLOUD_URL=https://9router.com
```

> **Windows note:** Remove or comment out `DATA_DIR=/var/lib/9router` so 9Router defaults to `%APPDATA%\9router\db\data.sqlite` (macOS/Linux default: `~/.9router/db/data.sqlite`).

### 5. Build Standalone Production Bundle
```powershell
npm run build
```
`postbuild` automatically copies static/public assets and `custom-server.js` into `.next/standalone/`.

### 6. Start 9Router on Port `20128`

**Windows:**
```powershell
.\scripts\start-9router.bat
```
For silent background auto-start on Windows login:
1. Press `Win + R` → run `shell:startup`.
2. Create a shortcut (`9Router.lnk`) pointing to `scripts\start-9router-silent.vbs`.

**macOS / Linux:**
```bash
PORT=20128 HOSTNAME=127.0.0.1 NODE_ENV=production \
NODE_OPTIONS="--dns-result-order=ipv4first" FETCH_CONNECT_TIMEOUT_MS=300000 \
node --dns-result-order=ipv4first --max-old-space-size=512 --env-file=.env .next/standalone/custom-server.js
```

### 7. Verify
```powershell
curl.exe http://127.0.0.1:20128/api/health
curl.exe http://127.0.0.1:20128/api/version
```
- **Dashboard:** `http://127.0.0.1:20128`
- **API Base URL:** `http://127.0.0.1:20128/v1`

### 8. Optional: Migrate Existing Providers & Keys
1. Stop 9Router on both machines.
2. Copy `%APPDATA%\9router\db\data.sqlite` from the old PC to the new PC.
3. Keep the same `API_KEY_SECRET`, `MACHINE_ID_SALT`, and `JWT_SECRET` in `.env` so existing API keys stay valid.
4. Start 9Router and verify `curl.exe http://127.0.0.1:20128/v1/models`.

---

## Troubleshooting

### `UNABLE_TO_GET_ISSUER_CERT_LOCALLY` (corporate TLS inspection)
Some corporate networks re-sign HTTPS traffic with their own root CA. Windows trusts it; Node's bundled CA list does not. Symptoms:
- `npm install` silently skips `better-sqlite3` (`prebuild-install warn install unable to get local issuer certificate`, then `node-gyp` fails to download Node headers).
- At runtime, **every upstream provider call fails** — 9Router starts and `/api/health` is fine, but nothing reaches Claude/GPT/Gemini.

Test:
```powershell
node -e "fetch('https://api.anthropic.com/v1/models').then(r=>console.log('ok',r.status)).catch(e=>console.log('FAIL',e.cause?.code))"
```
`ok 401` is healthy (no key sent). `FAIL UNABLE_TO_GET_ISSUER_CERT_LOCALLY` means you need the fix.

Fix — make Node also trust the Windows certificate store (TLS verification stays on):
```powershell
[Environment]::SetEnvironmentVariable('NODE_USE_SYSTEM_CA', '1', 'User')
```
Then open a new terminal and re-run the test. Notes:
- It must be a real environment variable. Putting it in `.env` does **not** work — Node reads it at startup, before `--env-file` is loaded.
- `NODE_OPTIONS=--use-system-ca` also works for one-off commands, but `start-9router-production.bat` overwrites `NODE_OPTIONS`, so use the env var for the server.
- Verified on Node 22.23.4; older Node versions may not support it — use Node 22 LTS or 24.
- Never "fix" this with `NODE_TLS_REJECT_UNAUTHORIZED=0` or `npm config set strict-ssl false`.

### Build fails: `Module not found: Can't resolve 'better-sqlite3'`
`better-sqlite3` is an optionalDependency, so a failed install does not fail `npm install`, but webpack needs it to build. Reinstall it and read the real error:
```powershell
npm install better-sqlite3 --no-save --foreground-scripts
node -e "require('better-sqlite3'); console.log('better-sqlite3 OK')"
```
- Certificate errors → fix the TLS issue above first.
- `No prebuilt binaries found` → it compiles from source; this needs Python 3 and Visual Studio C++ build tools (on macOS: Xcode CLT; on Linux: `build-essential`).

### `'node' is not recognized` when starting via the `.bat` / `.vbs`
The start scripts call bare `node`. If you use a portable Node, add its folder to the **user** PATH (System Properties → Environment Variables), then log out and back in so the `shell:startup` shortcut picks it up.
