@echo off
cd /d "%~dp0"
title HexDrop — Local Game Server
echo Starting HexDrop local server and opening browser...
echo (Keep this window open while playing. Press Ctrl+C to stop.)
echo.
call npm run dev -- --open
pause
