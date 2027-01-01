# One-time: after this, the folder pulls from GitHub every 5 minutes.
$root = Resolve-Path (Join-Path $PSScriptRoot "..")
$pull = Join-Path $root "tools\auto-update.ps1"
$pwsh = (Get-Command pwsh -ErrorAction SilentlyContinue).Source
if (-not $pwsh) { $pwsh = "powershell.exe" }
$action = New-ScheduledTaskAction -Execute $pwsh -Argument "-NoProfile -WindowStyle Hidden -File `"$pull`""
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) -RepetitionInterval (New-TimeSpan -Minutes 5) -RepetitionDuration ([TimeSpan]::FromDays(3650))
Register-ScheduledTask -TaskName "dodger-git-update" -Action $action -Trigger $trigger -Force | Out-Null
Write-Output "dodger-git-update every 5 minutes: $root"
