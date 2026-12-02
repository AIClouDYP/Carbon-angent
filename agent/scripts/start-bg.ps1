$ErrorActionPreference = 'Stop'

$agentRoot = Split-Path -Parent $PSScriptRoot
$projectRoot = Split-Path -Parent $agentRoot
$runtimeDir = Join-Path $projectRoot '_runtime'
New-Item -ItemType Directory -Path $runtimeDir -Force | Out-Null

$backendPort = if ($env:PORT) { [int]$env:PORT } else { 3001 }
$frontendPort = if ($env:FRONTEND_PORT) { [int]$env:FRONTEND_PORT } else { 8080 }
$startTimeoutSec = if ($env:START_TIMEOUT_SEC) { [int]$env:START_TIMEOUT_SEC } else { 300 }
$aiCheckTimeoutSec = if ($env:AI_CHECK_TIMEOUT_SEC) { [int]$env:AI_CHECK_TIMEOUT_SEC } else { 75 }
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

function Test-AiChat {
  param([int]$TimeoutSec)
  $body = @{
    agentName = 'System check'
    scenario = 'Startup connectivity check'
    stageName = 'Service check'
    content = 'Reply only OK.'
  } | ConvertTo-Json -Compress
  try {
    $response = Invoke-RestMethod -Uri "$backendUrl/api/ai/check" -Method Post -ContentType 'application/json; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($body)) -TimeoutSec $TimeoutSec
    if ($response.code -eq 200 -and $response.data.content) {
      return @{ ok = $true; model = $response.data.model }
    }
    return @{ ok = $false; error = 'AI check returned no text: ' + ($response.message -join '') }
  } catch {
    $detail = $_.Exception.Message
    if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $detail = $_.ErrorDetails.Message }
    try {
      $payload = $detail | ConvertFrom-Json
      if ($payload.message) { $detail = $payload.message }
    } catch {
      # Keep the original error when the response is not JSON.
    }
    return @{ ok = $false; error = $detail }
  }
}

function Write-AiFailure {
  param([string]$Reason)
  Write-Host "[start] AI live check failed: $Reason"
  Write-Host '[start] Frontend and backend are running, but agent chat is unavailable.'
  Write-Host '[start] Verify access to LLM_BASE_URL from agent/server/.env, then retry.'
}

$backendReady = Test-JsonEndpoint -Url "$backendUrl/api/health" -Field 'agents'
$aiReady = Test-JsonEndpoint -Url "$backendUrl/api/ai/status" -Field 'enabled'
$frontendReady = Test-Page

if ($backendReady -and $frontendReady) {
  if (-not $aiReady) {
    Write-Host '[start] AI configuration is incomplete. Check agent/server/.env.'
    exit 2
  }
  Write-Host '[start] Verifying AI model with a live request...'
  $aiCheck = Test-AiChat -TimeoutSec $aiCheckTimeoutSec
  if (-not $aiCheck.ok) {
    Write-AiFailure $aiCheck.error
    exit 2
  }
  Write-Host "[start] Project is already running: $frontendUrl"
  Write-Host "[start] AI ready: $($aiCheck.model)"
  exit 0
}

if ((Test-Port $backendPort) -and -not $backendReady) {
  throw "Port $backendPort is occupied. Stop the old service or set PORT."
}
if ((Test-Port $frontendPort) -and -not $frontendReady) {
  throw "Port $frontendPort is occupied. Stop the old service or set FRONTEND_PORT."
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$outLog = Join-Path $runtimeDir "dev-$stamp.out.log"
$errLog = Join-Path $runtimeDir "dev-$stamp.err.log"
$node = (Get-Command node -ErrorAction Stop).Source
$devScript = Join-Path $agentRoot 'scripts\dev.js'

Write-Host '[start] Starting database, agent backend, and frontend...'
$worker = Start-Process -FilePath $node -ArgumentList @($devScript) -WorkingDirectory $agentRoot -WindowStyle Hidden -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
Set-Content -LiteralPath (Join-Path $runtimeDir 'dev-bg.pid') -Value $worker.Id -Encoding ascii

$deadline = (Get-Date).AddSeconds($startTimeoutSec)
do {
  Start-Sleep -Milliseconds 700
  $backendReady = Test-JsonEndpoint -Url "$backendUrl/api/health" -Field 'agents'
  $frontendReady = Test-Page
  if ($backendReady -and $frontendReady) {
    break
  }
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

Write-Host "[start] Frontend ready: $frontendUrl"
Write-Host "[start] Agent backend ready: $backendUrl"

$aiReady = Test-JsonEndpoint -Url "$backendUrl/api/ai/status" -Field 'enabled'
if (-not $aiReady) {
  Write-Host '[start] AI configuration is incomplete. Check agent/server/.env.'
  Write-Host "[start] Logs: $runtimeDir"
  exit 2
}

Write-Host '[start] Verifying AI model with a live request...'
$aiCheck = Test-AiChat -TimeoutSec $aiCheckTimeoutSec
if (-not $aiCheck.ok) {
  Write-AiFailure $aiCheck.error
  Write-Host "[start] Logs: $runtimeDir"
  exit 2
}

Write-Host "[start] AI ready: $($aiCheck.model)"
Write-Host "[start] Project is ready: $frontendUrl"
Write-Host "[start] Logs: $runtimeDir"
