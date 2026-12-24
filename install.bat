@echo off
rem Copies LocalScribe to your user folder and puts a shortcut on the desktop and Start menu.
set "TARGET=%LOCALAPPDATA%\Programs\LocalScribe"
taskkill /im LocalScribe.exe /f >nul 2>&1
robocopy "%~dp0." "%TARGET%" /mir /xf install.bat >nul
if errorlevel 8 (echo Could not copy the files. & pause & exit /b 1)
powershell -NoProfile -Command "$w = New-Object -ComObject WScript.Shell; foreach ($d in [Environment]::GetFolderPath('Desktop'), [Environment]::GetFolderPath('Programs')) { $s = $w.CreateShortcut((Join-Path $d 'LocalScribe.lnk')); $s.TargetPath = $env:TARGET + '\LocalScribe.exe'; $s.WindowStyle = 7; $s.Save() }"
echo LocalScribe is installed. Open it from your desktop.
pause
