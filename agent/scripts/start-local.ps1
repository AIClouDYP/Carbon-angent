$ErrorActionPreference = 'Stop'

$agentRoot = Split-Path -Parent $PSScriptRoot
$projectRoot = Split-Path -Parent $agentRoot
$runtimeDir = Join-Path $projectRoot '_runtime'
New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null

$backendPort = if ($env:PORT) { [int]$env:PORT } else { 3001 }
$frontendPort = if ($env:FRONTEND_PORT) { [int]$env:FRONTEND_PORT } else { 8080 }
$startTimeoutSec = if ($env:START_TIMEOUT_SEC) { [int]$env:START_TIMEOUT_SEC } else { 300 }
$backendUrl = "http://127.0.0.1:$backendPort"
$frontendUrl = "http://127.0.0.1:$frontendPort"

function Test-Port {
  param([int]$Port)
  $client = [System.Net.Sockets.TcpClient]::new()
  try {
    $task = $client.ConnectAsync('127.0.0.1', $Port)
    if (-not $task.Wait(500)) { return $false }
    return $client.Connected
  } catch {
    return $false
  } finally {
    $client.Dispose()
  }
}

function Test-JsonEndpoint {
  param([string]$Url, [string]$Field)
  try {
    $response = Invoke-RestMethod -Uri $Url -TimeoutSec 3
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

function Test-Page {
  try {
    $response = Invoke-WebRequest -Uri "$frontendUrl/" -UseBasicParsing -TimeoutSec 3
    return $response.StatusCode -eq 200
  } catch {
    return $false
  }
}

function Show-AiStatus {
  try {
    $status = Invoke-RestMethod -Uri "$backendUrl/api/ai/status" -TimeoutSec 3
    if ($status.code -eq 200 -and $status.data.enabled) {
      Write-Host "[start] AI configuration: $($status.data.model)"
      return
    }
    $missing = if ($status.data.missing) { $status.data.missing -join ', ' } else { 'unknown' }
    Write-Host "[start] AI configuration is incomplete: $missing"
  } catch {
    Write-Host '[start] AI configuration status is unavailable; local services are still ready.'
  }
}

$backendListening = Test-Port $backendPort
$frontendListening = Test-Port $frontendPort
$backendReady = $backendListening -and (Test-JsonEndpoint -Url "$backendUrl/api/health" -Field 'agents')
$frontendReady = $frontendListening -and (Test-Page)

if ($backendReady -and $frontendReady) {
  Show-AiStatus
  Write-Host "[start] Project is already running: $frontendUrl"
  exit 0
}

if ($backendListening -and -not $backendReady) {
  throw "Port $backendPort is occupied by another service. Stop it or set PORT."
}
if ($frontendListening -and -not $frontendReady) {
  throw "Port $frontendPort is occupied by another service. Stop it or set FRONTEND_PORT."
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$outLog = Join-Path $runtimeDir "dev-$stamp.out.log"
$errLog = Join-Path $runtimeDir "dev-$stamp.err.log"
$node = (Get-Command node -ErrorAction Stop).Source
$devScript = Join-Path $agentRoot 'scripts\dev.js'

Write-Host '[start] Starting database, backend, and frontend...'
$worker = Start-Process -FilePath $node -ArgumentList @($devScript) -WorkingDirectory $agentRoot -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
Set-Content -LiteralPath (Join-Path $runtimeDir 'dev-bg.pid') -Value $worker.Id -Encoding ascii

$deadline = (Get-Date).AddSeconds($startTimeoutSec)
do {
  Start-Sleep -Milliseconds 700
  $backendListening = Test-Port $backendPort
  $frontendListening = Test-Port $frontendPort
  $backendReady = $backendListening -and (Test-JsonEndpoint -Url "$backendUrl/api/health" -Field 'agents')
  $frontendReady = $frontendListening -and (Test-Page)
  if ($backendReady -and $frontendReady) { break }
  if ($worker.HasExited) {
    Write-Host '[start] Startup process exited. Recent logs:'
    if (Test-Path -LiteralPath $errLog) { Get-Content -LiteralPath $errLog -Tail 30 }
    if (Test-Path -LiteralPath $outLog) { Get-Content -LiteralPath $outLog -Tail 30 }
    throw 'Startup failed.'
  }
} while ((Get-Date) -lt $deadline)

if (-not ($backendReady -and $frontendReady)) {
  Write-Host "[start] Startup timed out after $startTimeoutSec seconds."
  if (Test-Path -LiteralPath $errLog) { Get-Content -LiteralPath $errLog -Tail 30 }
  if (Test-Path -LiteralPath $outLog) { Get-Content -LiteralPath $outLog -Tail 30 }
  throw "Startup timed out. See logs: $outLog and $errLog"
}

Write-Host "[start] Backend ready: $backendUrl"
Write-Host "[start] Frontend ready: $frontendUrl"
Show-AiStatus
Write-Host '[start] Project is ready.'
Write-Host "[start] Logs: $runtimeDir"
