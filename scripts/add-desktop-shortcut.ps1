# Puts a "Job Search" icon on the desktop.
$root = Split-Path $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $desktop 'Job Search.lnk'))
$shortcut.TargetPath = Join-Path $root 'start-dashboard.cmd'
$shortcut.WorkingDirectory = $root
$icon = Join-Path $root 'data\theme\app.ico' # my own icon, if I have one
if (-not (Test-Path $icon)) { $icon = Join-Path $root 'app.ico' }
$shortcut.IconLocation = $icon
$shortcut.WindowStyle = 7 # keep the black window minimized
$shortcut.Save()
Write-Output "Added Job Search to $desktop"
