# Build the C++ server (and optionally the static frontend) on Windows with VS 2022 Build Tools + vcpkg.
# Works from a normal PowerShell: the "Visual Studio 17 2022" generator finds MSVC by itself, so VsDevCmd
# (which overrides VCPKG_ROOT with the copy bundled in VS) is not needed.
#   .\scripts\build-server.ps1                     # frontend (npm) + server + tests
#   .\scripts\build-server.ps1 -SkipWeb            # out\ already built (e.g. shipped in the package)
#   .\scripts\build-server.ps1 -SkipWeb -Portable  # also produce dist\hotpot-bbq-windows-portable.zip
param(
  [string]$VcpkgRoot = $(if ($env:VCPKG_ROOT -and (Test-Path "$env:VCPKG_ROOT\vcpkg.exe")) { $env:VCPKG_ROOT } else { "C:\vcpkg" }),
  [switch]$SkipWeb,
  [switch]$SkipTests,
  [switch]$Portable
)
# "Continue": native tools write warnings to stderr, which "Stop" would turn into a fatal error when output is
# redirected (e.g. *> build.log). Failures are caught through exit codes (Check) and -ErrorAction Stop on cmdlets.
$ErrorActionPreference = "Continue"
$root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $root

function Check($what) { if ($LASTEXITCODE -ne 0) { throw "$what failed (exit code $LASTEXITCODE)" } }

# CMake: PATH first, else the copy that ships with Visual Studio.
$vswhere = "${env:ProgramFiles(x86)}\Microsoft Visual Studio\Installer\vswhere.exe"
$vs = if (Test-Path $vswhere) { & $vswhere -latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath } else { $null }
$cmake = (Get-Command cmake -ErrorAction SilentlyContinue).Source
if (-not $cmake -and $vs) { $cmake = Join-Path $vs "Common7\IDE\CommonExtensions\Microsoft\CMake\CMake\bin\cmake.exe" }
if (-not $cmake -or -not (Test-Path $cmake)) { throw "CMake not found: install Visual Studio 2022 Build Tools (C++ workload) or CMake" }
$ctest = Join-Path (Split-Path $cmake) "ctest.exe"
$toolchain = Join-Path $VcpkgRoot "scripts\buildsystems\vcpkg.cmake"
if (-not (Test-Path $toolchain)) { throw "vcpkg not found at $VcpkgRoot (git clone https://github.com/microsoft/vcpkg C:\vcpkg; C:\vcpkg\bootstrap-vcpkg.bat -disableMetrics)" }
Write-Host "cmake:  $cmake"
Write-Host "vcpkg:  $VcpkgRoot"

if (-not $SkipWeb) {
  npm.cmd ci --no-audit --no-fund; Check "npm ci"
  npm.cmd run build; Check "npm run build"
}
if (-not (Test-Path "out\index.html")) { throw "out\index.html missing: build the frontend first (npm run build) or use the package that ships out\" }

& $cmake -S server -B server\build -G "Visual Studio 17 2022" -A x64 `
  "-DCMAKE_TOOLCHAIN_FILE=$toolchain" "-DVCPKG_MANIFEST_DIR=$root" -DVCPKG_TARGET_TRIPLET=x64-windows
Check "cmake configure"
& $cmake --build server\build --config Release --parallel
Check "cmake build"
if (-not $SkipTests) {
  & $ctest --test-dir server\build -C Release --output-on-failure
  Check "ctest"
}

$bin = Join-Path $root "server\build\Release"
Write-Host ""
Write-Host "Built: $bin\hotpot-server.exe"
Write-Host "       $bin\hotpot-cli.exe"

if ($Portable) {
  $stage = Join-Path $root "dist\hotpot-bbq-windows"
  if (Test-Path $stage) { Remove-Item -Recurse -Force $stage }
  New-Item -ItemType Directory -Force $stage | Out-Null
  Copy-Item "$bin\hotpot-server.exe", "$bin\hotpot-cli.exe" $stage -ErrorAction Stop
  Get-ChildItem $bin -Filter *.dll | Copy-Item -Destination $stage -ErrorAction Stop
  # App-local VC++ runtime so the folder runs without installing the redistributable.
  if ($vs) {
    $crt = Get-ChildItem (Join-Path $vs "VC\Redist\MSVC") -Directory -ErrorAction SilentlyContinue |
      ForEach-Object { Join-Path $_.FullName "x64\Microsoft.VC143.CRT" } | Where-Object { Test-Path $_ } | Select-Object -Last 1
    if ($crt) { Copy-Item "$crt\msvcp140*.dll", "$crt\vcruntime140*.dll" $stage }
  }
  Copy-Item -Recurse "out" (Join-Path $stage "out") -ErrorAction Stop
  Copy-Item ".env.example" $stage -ErrorAction Stop
  Copy-Item "scripts\windows\README-WINDOWS.txt" $stage -ErrorAction Stop
  New-Item -ItemType Directory -Force "dist" | Out-Null
  $zip = Join-Path $root "dist\hotpot-bbq-windows-portable.zip"
  if (Test-Path $zip) { Remove-Item -Force $zip }
  # Entries are written with "/" separators: PowerShell 5.1 (Compress-Archive, ZipFile) uses "\", which breaks unzip on macOS/Linux.
  Add-Type -AssemblyName System.IO.Compression, System.IO.Compression.FileSystem
  $za = [IO.Compression.ZipFile]::Open($zip, [IO.Compression.ZipArchiveMode]::Create)
  try {
    Get-ChildItem $stage -Recurse -File | ForEach-Object {
      $name = $_.FullName.Substring($stage.Length + 1).Replace("\", "/")
      [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($za, $_.FullName, $name, [IO.Compression.CompressionLevel]::Optimal)
    }
  } finally { $za.Dispose() }
  $hash = (Get-FileHash $zip -Algorithm SHA256).Hash.ToLower()
  [IO.File]::WriteAllText("$zip.sha256", "$hash  hotpot-bbq-windows-portable.zip`n")
  Write-Host "Portable: $zip ($([math]::Round((Get-Item $zip).Length / 1MB, 1)) MB)"
}
