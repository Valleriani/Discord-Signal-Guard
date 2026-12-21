# Stops Signal Guard: the restart loop first (so it can't bring the bot back), then the bot.
# Only touches processes started from this folder.

$taskName = 'Signal Guard Bot'
$loop = Join-Path $PSScriptRoot 'start-bot.ps1'
$entry = Join-Path $PSScriptRoot 'src\'  # matches src\start.js and runs of the older src\index.js

if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
    Stop-ScheduledTask -TaskName $taskName
}

function Stop-ByCommandLine([string]$name, [string]$needle) {
    $procs = Get-CimInstance Win32_Process -Filter "Name='$name'" |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($needle) }
    foreach ($p in $procs) {
        Stop-Process -Id $p.ProcessId -Force -ErrorAction SilentlyContinue
        Write-Host "Stopped $name (PID $($p.ProcessId))"
    }
}

Stop-ByCommandLine 'powershell.exe' $loop
Stop-ByCommandLine 'node.exe' $entry
Write-Host 'Signal Guard is stopped.'
