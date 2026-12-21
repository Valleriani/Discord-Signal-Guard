# Makes Signal Guard start by itself (hidden) whenever you log in to Windows,
# and starts it right now. Run once. Undo with uninstall-autostart.ps1.

$ErrorActionPreference = 'Stop'
$taskName = 'Signal Guard Bot'
$script = Join-Path $PSScriptRoot 'start-bot.ps1'

$action = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$script`"" `
    -WorkingDirectory $PSScriptRoot
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
$settings = New-ScheduledTaskSettingsSet `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -StartWhenAvailable `
    -ExecutionTimeLimit ([TimeSpan]::Zero) `
    -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Settings $settings `
    -Description 'Runs the Signal Guard Discord bot and restarts it if it stops.' -Force | Out-Null
Start-ScheduledTask -TaskName $taskName

Write-Host "Installed and started '$taskName'. It will start by itself when you log in."
Write-Host "Watch it with:  Get-Content '$PSScriptRoot\logs\bot.log' -Wait -Tail 30"
