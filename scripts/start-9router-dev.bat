@echo off
setlocal
cd /d "%~dp0.."
call npm run dev -- -p 20128 -H 127.0.0.1
