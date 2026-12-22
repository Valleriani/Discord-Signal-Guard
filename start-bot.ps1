# Runs Signal Guard and restarts it if it ever stops. Output goes to logs\bot.log.
# Run it yourself, or let install-autostart.ps1 start it hidden when you log in.
# It stops retrying only when the bot says the problem needs you (bad token,
# missing intent, or another copy already running).

$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$logDir = Join-Path $PSScriptRoot 'logs'
$log = Join-Path $logDir 'bot.log'
$entry = Join-Path $PSScriptRoot 'src\start.js'
$DontRestart = 78
$MaxLogBytes = 10MB
$RotateLogDays = 14
$KeepLogDays = 30
# Ask the bot to restart once a week (exit 0, back 15 s later) so the log can rotate.
$env:SG_RESTART_DAYS = 7

New-Item -ItemType Directory -Force -Path $logDir | Out-Null

function Write-BotLog([string]$text) {
    $line = "==== $(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $text ===="
    Add-Content -LiteralPath $log -Value $line -Encoding UTF8
    Write-Host $line
}

# The log names members the bot acted on, so it is not kept long: bot.log moves
# to bot.old.log at 10 MB or after 14 days, and bot.old.log is replaced by the
# next one or deleted after 30 days. Nothing in logs\ is older than 30 days.
function Limit-BotLog {
    $old = Join-Path $logDir 'bot.old.log'
    if ((Test-Path -LiteralPath $old) -and (Get-Item -LiteralPath $old).LastWriteTime -lt (Get-Date).AddDays(-$KeepLogDays)) {
        Remove-Item -LiteralPath $old -Force
    }
    if (-not (Test-Path -LiteralPath $log)) { return }
    if (-not (Test-LogDue)) { return }
    Move-Item -LiteralPath $log -Destination $old -Force
}

function Test-LogDue {
    if ((Get-Item -LiteralPath $log).Length -ge $MaxLogBytes) { return $true }
    $first = Get-Content -LiteralPath $log -TotalCount 1
    if ($first -notmatch '^==== (\d{4}-\d{2}-\d{2})') { return $true }
    return [datetime]::ParseExact($Matches[1], 'yyyy-MM-dd', $null) -lt (Get-Date).AddDays(-$RotateLogDays)
}

# When the bot stops, show its last lines here too, so the reason is on screen
# and not only in logs\bot.log.
function Show-BotOutput([long]$from) {
    $stream = [System.IO.File]::Open($log, 'Open', 'Read', 'ReadWrite')
    try {
        [void]$stream.Seek($from, 'Begin')
        $text = (New-Object System.IO.StreamReader($stream)).ReadToEnd()
    } finally {
        $stream.Dispose()
    }
    $lines = @($text -split "`r?`n" | Where-Object { $_ -and $_ -notmatch '^==== ' })
    if ($lines.Count -eq 0) {
        Write-Host '(the bot printed nothing; check that Node.js is installed: node --version)' -ForegroundColor Yellow
        return
    }
    $lines | Select-Object -Last 20 | ForEach-Object { Write-Host "  $_" -ForegroundColor Yellow }
}

while ($true) {
    Limit-BotLog
    Write-BotLog 'starting bot'
    $logStart = if (Test-Path -LiteralPath $log) { (Get-Item -LiteralPath $log).Length } else { 0 }
    cmd /c "node `"$entry`" >> `"$log`" 2>&1"
    $code = $LASTEXITCODE
    Show-BotOutput $logStart
    Write-BotLog "bot stopped (exit code $code)"
    if ($code -eq $DontRestart) {
        Write-BotLog 'not restarting: read the lines above in logs\bot.log and fix that first'
        break
    }
    Start-Sleep -Seconds 15
}
