$ErrorActionPreference = 'Stop'
$agentRoot = Split-Path -Parent $PSScriptRoot
$projectRoot = Split-Path -Parent $agentRoot
$script = Join-Path $agentRoot 'scripts\gf_industry_auto_queue.cjs'
$logRoot = Join-Path $agentRoot '_verify\gf-auto-scheduler\logs'
New-Item -ItemType Directory -Path $logRoot -Force | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$log = Join-Path $logRoot "run-$stamp.log"
Set-Location -LiteralPath $projectRoot
Remove-Item Env:GF_LIMIT -ErrorAction SilentlyContinue
Remove-Item Env:GF_INTERVAL_MS -ErrorAction SilentlyContinue
& node $script *>> $log
$exitCode = $LASTEXITCODE
if ($exitCode -ne 0) { "exitCode=$exitCode" | Out-File -LiteralPath $log -Append -Encoding UTF8 }
exit $exitCode
