# Runs Signal Guard and restarts it if it ever stops. Output goes to logs\bot.log.
# Run it yourself, or let install-autostart.ps1 start it hidden when you log in.
# It stops retrying only when the bot says the problem needs you (bad token,
# missing intent, or another copy already running).

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$logDir = Join-Path $PSScriptRoot 'logs'
$log = Join-Path $logDir 'bot.log'
$entry = Join-Path $PSScriptRoot 'src\index.js'
$DontRestart = 78
$MaxLogBytes = 10MB

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Write-BotLog([string]$text) {
    $line = "==== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $text ===="
    Add-Content -LiteralPath $log -Value $line -Encoding UTF8
    Write-Host $line
}

function Limit-BotLog {
    if (-not (Test-Path -LiteralPath $log)) { return }
    if ((Get-Item -LiteralPath $log).Length -lt $MaxLogBytes) { return }
    Move-Item -LiteralPath $log -Destination (Join-Path $logDir 'bot.old.log') -Force
}

while ($true) {
    Limit-BotLog
    Write-BotLog 'starting bot'
    cmd /c "node --env-file=.env `"$entry`" >> `"$log`" 2>&1"
    $code = $LASTEXITCODE
    Write-BotLog "bot stopped (exit code $code)"
    if ($code -eq $DontRestart) {
        Write-BotLog 'not restarting: read the lines above in logs\bot.log and fix that first'
        break
    }
    Start-Sleep -Seconds 15
}
