# Puts a "Job Search" icon on the desktop.
$root = Split-Path $PSScriptRoot
$desktop = [Environment]::GetFolderPath('Desktop')
$shortcut = (New-Object -ComObject WScript.Shell).CreateShortcut((Join-Path $desktop 'Job Search.lnk'))
$shortcut.TargetPath = Join-Path $root 'start-dashboard.cmd'
$shortcut.WorkingDirectory = $root
$shortcut.IconLocation = Join-Path $root 'app.ico'
$shortcut.WindowStyle = 7 # keep the black window minimized
$shortcut.Save()
Write-Output "Added Job Search to $desktop"
