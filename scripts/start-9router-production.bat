@echo off
setlocal
set "PORT=20128"
set "HOSTNAME=127.0.0.1"
set "NODE_ENV=production"
set "ENABLE_REQUEST_LOGS=false"
set "OBSERVABILITY_ENABLED=false"
set "NODE_OPTIONS=--dns-result-order=ipv4first"
rem Wait up to 300 s for the first upstream byte (default 60 s). Clients that send stream:false get no byte until the full answer is ready.
set "FETCH_CONNECT_TIMEOUT_MS=300000"
cd /d "%~dp0.."
set "SERVER_ENTRY=.next\standalone\custom-server.js"
if exist ".next-azure-claude\standalone\custom-server.js" set "SERVER_ENTRY=.next-azure-claude\standalone\custom-server.js"
node --dns-result-order=ipv4first --max-old-space-size=512 --env-file=.env "%SERVER_ENTRY%"
