# Pulls the script folder from GitHub. Octarine's branch button does not do this.
$root = Resolve-Path (Join-Path $PSScriptRoot "..")
Set-Location $root
git pull --ff-only origin master
