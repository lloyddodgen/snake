@echo off
REM Double-click this to play. Starts the local server and opens the browser.
REM Opening index.html directly does not work: browsers block ES modules on file://
cd /d "%~dp0"
node serve.mjs --open
pause
