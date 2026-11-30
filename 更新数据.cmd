@echo off
chcp 65001 >nul
cd /d "%~dp0"
set NODE=runtime\node.exe
if not exist "%NODE%" set NODE=node
echo [1/2] 抓取最新卡牌与卡图...
"%NODE%" tools\fetch.mjs
echo.
echo [2/2] 回补历史基线快照...
"%NODE%" tools\fetch-baseline.mjs --patch 37.0 --season "酒馆战棋第14赛季 · 达拉然的黑暗之赐" --state archived --fetched-at 2026-11-03T00:00:00.000Z
echo.
echo 完成，重新双击 TavernCas.vbs 即可看到新数据。
pause