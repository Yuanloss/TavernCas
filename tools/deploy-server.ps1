param(
  [Parameter(Mandatory = $true)][string]$KeyPath,
  [string]$User = 'ubuntu',
  [string]$Server = '58.87.104.12',
  [string]$RemoteDir = '/opt/taverncas/api'
)

$files = @(
  'server/src/db.js',
  'server/src/index.js',
  'server/src/auth.js',
  'server/src/cli.js'
)
foreach ($f in $files) {
  if (-not (Test-Path $f)) { throw "缺少文件：$f" }
}

Write-Host "上传服务端代码到 ${User}@${Server}:${RemoteDir} ..."
scp -i $KeyPath $files "${User}@${Server}:${RemoteDir}/src/"

Write-Host '重启 API ...'
ssh -i $KeyPath "${User}@${Server}" "sudo systemctl restart taverncas-api && sleep 1 && systemctl is-active taverncas-api && curl -sk https://127.0.0.1:8443/api/health"

Write-Host '完成。验证新接口：'
Write-Host "  https://${Server}:8443/api/forum/posts"
