# Stops Signal Guard and removes the start-at-login task.

& (Join-Path $PSScriptRoot 'stop-bot.ps1')
Unregister-ScheduledTask -TaskName 'Signal Guard Bot' -Confirm:$false -ErrorAction SilentlyContinue
Write-Host 'Start-at-login removed.'
