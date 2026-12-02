$ErrorActionPreference = 'Stop'

$agentRoot = Split-Path -Parent $PSScriptRoot
$projectRoot = Split-Path -Parent $agentRoot
$pidFile = Join-Path $projectRoot '_runtime\dev-bg.pid'
$backendPort = if ($env:PORT) { [int]$env:PORT } else { 3001 }
$frontendPort = if ($env:FRONTEND_PORT) { [int]$env:FRONTEND_PORT } else { 8080 }

function Get-ProjectListenProcessId {
  param([int]$Port)
  $connection = Get-NetTCPConnection -State Listen -LocalPort $Port -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($connection) { return [int]$connection.OwningProcess }
  return 0
}

function Test-ProjectEndpoint {
  param([string]$Url, [string]$Field)
  try {
    $response = Invoke-RestMethod -Uri $Url -TimeoutSec 2
    if ($response.code -ne 200) { return $false }
    if ($Field) {
      $value = $response.data.PSObject.Properties[$Field]
      return [bool]($value -and $value.Value)
    }
    return $true
  } catch {
    return $false
  }
}

function Test-ProjectPage {
  try {
    $response = Invoke-WebRequest -Uri "http://127.0.0.1:$frontendPort/" -UseBasicParsing -TimeoutSec 2
    return $response.StatusCode -eq 200 -and $response.Content -match '零碳园区'
  } catch {
    return $false
  }
}

$stopped = $false
$workerIds = @()

if (Test-Path -LiteralPath $pidFile) {
  $workerId = [int](Get-Content -LiteralPath $pidFile -Raw).Trim()
  if (Get-Process -Id $workerId -ErrorAction SilentlyContinue) {
    $workerIds += $workerId
  }
}

$backendPid = Get-ProjectListenProcessId -Port $backendPort
if ($backendPid -and (Test-ProjectEndpoint -Url "http://127.0.0.1:$backendPort/api/health" -Field 'agents')) {
  $workerIds += $backendPid
}

$frontendPid = Get-ProjectListenProcessId -Port $frontendPort
if ($frontendPid -and (Test-ProjectPage)) {
  $workerIds += $frontendPid
}

$workerIds = $workerIds | Select-Object -Unique
foreach ($id in $workerIds) {
  & taskkill.exe /PID $id /T /F | Out-Null
  $stopped = $true
}

if (Test-Path -LiteralPath $pidFile) {
  Remove-Item -LiteralPath $pidFile -Force
}

if ($stopped) {
  Write-Host '[stop] Frontend and backend services stopped.'
} else {
  Write-Host '[stop] Project is not running.'
}
