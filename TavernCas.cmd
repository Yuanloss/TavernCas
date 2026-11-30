@echo off
cd /d "%~dp0"
if exist "runtime\node.exe" (
  start "" /min "runtime\node.exe" tools\serve.mjs
) else (
  start "" /min node tools\serve.mjs
)
