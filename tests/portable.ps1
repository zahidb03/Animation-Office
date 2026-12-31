param([ValidateSet('dist','release','preview','v04')][string]$BuildFolder='dist')
$ErrorActionPreference = 'Stop'
$dist = (Resolve-Path "$PSScriptRoot\..\$BuildFolder").Path
$target = Join-Path $dist ("test portable " + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $target | Out-Null
tar.exe -xf "$dist\Animation-Office-Portable-x64.zip" -C $target
if ($LASTEXITCODE) { throw 'Could not extract archive' }
$out = Join-Path $dist 'portable-launch.log'
$p = Start-Process -FilePath "$target\Animation Office.exe" -WorkingDirectory $target -ArgumentList '--office-smoke --disable-gpu' -PassThru -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError "$dist\portable-error.log"
$null = $p.Handle
if (!$p.WaitForExit(180000)) { throw 'Portable app timeout' }
$p.WaitForExit()
Get-Content $out
if ($p.ExitCode -ne 0 -or !(Select-String -LiteralPath $out -SimpleMatch 'PACKAGED_SMOKE_OK' -Quiet)) { throw 'Portable smoke failed' }
