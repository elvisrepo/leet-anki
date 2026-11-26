param(
  [Parameter(Mandatory)][string] $Version,
  [ValidateSet('check', 'write', 'read')][string] $Mode = 'check'
)

$ErrorActionPreference = 'Stop'
$installer = (Resolve-Path ".windows-build/installers/$Version/LeetAnki-Setup-$Version-x64.exe").Path
$profile = Join-Path $env:RUNNER_TEMP 'LeetAnki Windows Smoke'
$env:LEETANKI_DESKTOP_PROFILE = $profile
$dir = Join-Path $env:LOCALAPPDATA 'Programs/leet-anki'
$setup = Start-Process -FilePath $installer -ArgumentList @('/S', ('/D=' + $dir)) -PassThru
if (!$setup.WaitForExit(300000)) { $setup.Kill(); throw 'Windows installer timed out.' }
if ($setup.ExitCode -ne 0) { throw "Windows installer exited $($setup.ExitCode)." }

$exe = Join-Path $dir 'LeetAnki.exe'
$arg = if ($Mode -eq 'check') { '--installed-smoke' } else { "--installed-smoke=$Mode" }
$desktop = Start-Process -FilePath $exe -ArgumentList @($arg, '--disable-gpu') -PassThru
$log = Join-Path $profile 'workspace-data/desktop.log'
$pgLog = Join-Path $profile 'workspace-data/postgresql.log'
try {
  if (!$desktop.WaitForExit(240000)) { $desktop.Kill(); throw 'Installed LeetAnki did not exit.' }
  if ($desktop.ExitCode -ne 0) { throw "Installed LeetAnki exited $($desktop.ExitCode)." }
  if (!(Select-String -LiteralPath $log -SimpleMatch ("LEETANKI_WINDOWS_SMOKE_OK " + $Version) -Quiet)) {
    throw "Installed LeetAnki did not verify version $Version."
  }
} finally {
  if (Test-Path $log) { Get-Content $log -Tail 50 }
  if (Test-Path $pgLog) { Get-Content $pgLog -Tail 30 }
}
