$ErrorActionPreference = 'Stop'
$package = (Resolve-Path "$PSScriptRoot\..\dist\Animation-Office-Setup-x64.msi").Path
$dist = Split-Path $package
$target = Join-Path $env:LOCALAPPDATA 'Programs\animation-office'
$exe = Join-Path $target 'Animation Office.exe'
$registrations = @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*')
if ((Test-Path $target) -or (Get-ItemProperty $registrations -ErrorAction SilentlyContinue | Where-Object DisplayName -eq 'Animation Office')) {
  throw 'Existing installation detected. Use a clean test account.'
}
foreach ($folder in 'DesktopDirectory','Programs') {
  if (Test-Path (Join-Path ([Environment]::GetFolderPath($folder)) 'Animation Office.lnk')) { throw 'Existing shortcut detected.' }
}
function Invoke-OfficeInstaller($mode,$name) {
  $log = Join-Path $dist "$name.log"
  $argsLine = "$mode `"$package`" /qn /norestart /L*v `"$log`""
  $proc = Start-Process -FilePath "$env:SystemRoot\System32\msiexec.exe" -ArgumentList $argsLine -WindowStyle Hidden -Wait -PassThru
  Write-Output "$name exit $($proc.ExitCode)"
  if ($proc.ExitCode -ne 0) { throw "See $log" }
}
Invoke-OfficeInstaller '/i' 'install'
try {
  if (!(Test-Path $exe)) { throw "Application missing at $exe" }
  $out = Join-Path $dist 'launch.log'
  $proc = Start-Process -FilePath $exe -ArgumentList '--office-smoke --disable-gpu' -WindowStyle Hidden -PassThru -RedirectStandardOutput $out -RedirectStandardError (Join-Path $dist 'launch-error.log')
  if (!$proc.WaitForExit(60000)) { throw 'Smoke test timed out' }
  $proc.WaitForExit()
  Get-Content $out
  if ($proc.ExitCode -ne 0 -or !(Select-String -LiteralPath $out -SimpleMatch 'PACKAGED_SMOKE_OK' -Quiet)) { throw 'Installed application smoke test failed' }
} finally {
  Invoke-OfficeInstaller '/x' 'uninstall'
}
if (Test-Path $exe) { throw 'Installed executable remains after uninstall' }
