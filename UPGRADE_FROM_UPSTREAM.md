# 9Router — Upgrading the Fork From Upstream (`RyotaKun/9router`)

This guide brings the fork up to date with `decolua/9router` and installs the new build on a machine that already runs 9Router in standalone mode. For a first install, use [SETUP_NEW_MACHINE.md](SETUP_NEW_MACHINE.md).

It was last followed on 29 December 2026 to go from 0.5.123 to 0.6.5.

---

## Before You Start

- **Node:** build with the same major Node version that runs the gateway (see `.nvmrc`). `better-sqlite3` is compiled for that version.
- **Clean working tree:** commit or stash local edits first. If the running build contains uncommitted edits, save them on a local branch so they can be re-applied after the merge.
- **Secrets stay put:** keep the same `.env` values (`JWT_SECRET`, `API_KEY_SECRET`, `MACHINE_ID_SALT`, `INITIAL_PASSWORD`). Changing them invalidates existing API keys and logins.
- **Expect a short outage:** the gateway is down for under a minute during step 7.

Two paths are used below. Replace them with your own:

| Name | Meaning | Example |
|---|---|---|
| `<runtime-dir>` | Folder the service starts `custom-server.js` from | a copy of `.next/standalone` |
| `<data-dir>` | Value of `DATA_DIR`; holds `db/data.sqlite` | `~/.9router` by default |

---

## 1. Fetch and Trial-Merge

```bash
git remote add upstream https://github.com/decolua/9router.git   # once
git fetch origin
git fetch upstream master --tags
git merge-tree --write-tree --name-only origin/master upstream/master
```

The last command changes nothing. It lists the files that would conflict.

## 2. Merge on a Branch

```bash
git switch -c feature/upgrade-upstream-vX.Y.Z origin/master
git merge --no-ff upstream/master
```

Resolve conflicts by keeping both behaviours wherever the fork added something upstream does not have. Places that have conflicted before:

| File | Fork behaviour to keep | Upstream behaviour to keep |
|---|---|---|
| `open-sse/translator/request/claude-to-openai.js` | Send `max_completion_tokens` for gpt-5, o-series and codex models | Cap output at the model's real limit (`opts.modelMaxOutput`) |
| `open-sse/utils/requestLogger.js` | Secret sanitising and the log size limit (`boundedJson`, `appendSanitizedFile`) | Reasoning redaction and the per-stream log filters |

Run `node --check <file>` on each resolved file before committing.

## 3. Install Dependencies

```bash
npm install
```

`package-lock.json` is not tracked in this fork, so `npm ci` fails with "package.json and package-lock.json are not in sync" after an upstream version bump. Use `npm install`.

## 4. Run the Tests

```bash
cd tests
npm install --no-package-lock
npx vitest run --config ./vitest.config.js
```

- If `npm install` fails with `Cannot read properties of null (reading 'edgesOut')`, run it with a newer npm. The test runner itself can still run on the gateway's Node version.
- Upstream ships with failing tests, so a red run does not by itself mean the merge is wrong. Compare against untouched upstream:

```bash
git worktree add --detach ../9router-upstream upstream/master
ln -s "$PWD/node_modules" ../9router-upstream/node_modules
ln -s "$PWD/tests/node_modules" ../9router-upstream/tests/node_modules
(cd ../9router-upstream/tests && npx vitest run --config ./vitest.config.js)
```

Only failures that appear in the merge and not on upstream need attention. On 29 December 2026 the merge had 70 failures out of 5,634 tests, upstream alone had 69, and none were caused by the merge. Some upstream tests are order-dependent, so re-run a suspect file on its own in both trees before drawing a conclusion.

Remove the worktree afterwards with `git worktree remove ../9router-upstream`.

## 5. Build

```bash
NEXT_PUBLIC_BASE_URL=http://127.0.0.1:20128 NEXT_TELEMETRY_DISABLED=1 npm run build
```

`postbuild` copies static files, `public/` and `custom-server.js` into `.next/standalone/`. That folder is the complete runtime.

## 6. Trial Start on a Spare Port

Test the new build against a **copy** of the database before touching the live gateway. Remove the provider connections from the copy first: the gateway refreshes provider tokens in the background, and a second instance holding the same logins could rotate them out from under the live one.

```bash
mkdir -p /tmp/9router-trial/db
sqlite3 <data-dir>/db/data.sqlite ".backup '/tmp/9router-trial/db/data.sqlite'"
sqlite3 /tmp/9router-trial/db/data.sqlite "delete from providerConnections; delete from providerNodes;"

cd .next/standalone
DATA_DIR=/tmp/9router-trial PORT=20138 HOSTNAME=127.0.0.1 NODE_ENV=production \
BASE_URL=http://127.0.0.1:20138 REQUIRE_API_KEY=true \
node --env-file=<path-to-.env> custom-server.js
```

In another terminal:

```bash
curl http://127.0.0.1:20138/api/health
curl http://127.0.0.1:20138/api/version
```

Check that the version is the new one, that the start-up log shows the database migration finishing, and that `POST /v1/chat/completions` without a key returns `401`. Then stop the trial instance and delete `/tmp/9router-trial`.

## 7. Publish and Install

Push the merge once the build and trial start are good:

```bash
git push origin feature/upgrade-upstream-vX.Y.Z:master
```

Then swap the runtime. Keep the old runtime and a copy of the data until the new version has run for a while.

**macOS (launchd service):**

```bash
launchctl bootout gui/$(id -u)/<service-label>
cp -R <data-dir> <backup-dir>/9router-data-before
mv <runtime-dir> <backup-dir>/9router-runtime-old
cp -R .next/standalone <runtime-dir>
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/<service-label>.plist
```

**Windows:** stop with `scripts\stop-9router.bat`, back up `%APPDATA%\9router` and the old `.next\standalone` folder, then start with `scripts\start-9router-production.bat`. This path was not exercised during the 29 December upgrade, which was done on macOS.

## 8. Verify

```bash
curl http://127.0.0.1:20128/api/health
curl http://127.0.0.1:20128/api/version
curl -H "Authorization: Bearer <api-key>" http://127.0.0.1:20128/v1/models
```

Also confirm that the dashboard login works, that the provider connections are still listed, and that one small chat request through a real model returns `200`.

The `usage` block in a chat reply can report more prompt tokens than the gateway recorded for the same request. Read usage from the dashboard or the `usageHistory` table when you need the real figure.

## Roll Back

1. Stop the service.
2. Move the new `<runtime-dir>` aside and move `9router-runtime-old` back in its place.
3. Replace `<data-dir>` with `9router-data-before`. The new version upgrades the database on first start, so the old version needs the old database.
4. Start the service and repeat the checks in step 8.

The gateway also writes its own copy of the database to `<data-dir>/db/backups/` just before it upgrades the schema.
