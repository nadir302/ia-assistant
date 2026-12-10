#!/usr/bin/env pwsh
# warmup.ps1 - Warm up HireFlow services before a demo
#
# Usage:
#   ./scripts/warmup.ps1 -ApiUrl https://hireflow-api.onrender.com -AiUrl https://hireflow-ai.onrender.com
#
# Reads URLs from parameters or environment variables:
#   API_URL / AI_URL
#
# Pings /health on both services until they answer (up to ~90s per request).
# No secrets are read or printed.

param(
  [string]$ApiUrl = $env:API_URL,
  [string]$AiUrl  = $env:AI_URL,
  [int]$TimeoutSeconds = 90,
  [int]$RetryIntervalSeconds = 5
)

if (-not $ApiUrl) { throw "API_URL not set. Pass -ApiUrl or set $env:API_URL" }
if (-not $AiUrl)  { throw "AI_URL not set.  Pass -AiUrl  or set $env:AI_URL" }

$ApiUrl = $ApiUrl.TrimEnd('/')
$AiUrl  = $AiUrl.TrimEnd('/')

$deadline = (Get-Date).AddSeconds($TimeoutSeconds)

function Wait-Health([string]$name, [string]$url) {
  Write-Host "Warming up $name ($url) ..."
  while ((Get-Date) -lt $deadline) {
    try {
      $res = curl.exe -s -o $null -w "%{http_code}" --max-time 10 "$url/health" 2>$null
      if ($res -eq '200') {
        Write-Host "  $name is ready (HTTP 200)" -ForegroundColor Green
        return $true
      }
      Write-Host "  $name returned HTTP $res, retrying..." -ForegroundColor Yellow
    } catch {
      Write-Host "  $name not reachable yet, retrying..." -ForegroundColor Yellow
    }
    Start-Sleep -Seconds $RetryIntervalSeconds
  }
  Write-Host "  $name did not become ready within $TimeoutSeconds seconds" -ForegroundColor Red
  return $false
}

$apiOk  = Wait-Health "Backend API"  "$ApiUrl"
$aiOk   = Wait-Health "AI service"   "$AiUrl"
$dbOk   = Wait-Health "Backend DB"   "$ApiUrl/health/db"

if ($apiOk -and $aiOk -and $dbOk) {
  Write-Host "`nAll services are warm and ready." -ForegroundColor Green
  exit 0
} else {
  Write-Host "`nSome services are not ready. Check deployment status." -ForegroundColor Red
  exit 1
}
