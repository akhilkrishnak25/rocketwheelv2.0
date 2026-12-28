param(
  [string]$ApiUrl = "https://rocketwheel-api.onrender.com"
)

$ErrorActionPreference = "Stop"

# Auto-detect JDK 21 if JAVA_HOME is not set in current session
if (-not $env:JAVA_HOME -or -not (Test-Path "$env:JAVA_HOME\bin\java.exe")) {
  $jdk = Get-ChildItem "C:\Program Files\Eclipse Adoptium" -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Select-Object -First 1
  if ($jdk) { $env:JAVA_HOME = $jdk.FullName }
}
if (-not $env:ANDROID_HOME) {
  $env:ANDROID_HOME = "$env:LOCALAPPDATA\Android\Sdk"
}
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:PATH = "$env:JAVA_HOME\bin;$env:ANDROID_HOME\cmdline-tools\latest\bin;$env:ANDROID_HOME\platform-tools;$env:PATH"

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$outDir = Join-Path $root "apks"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

$env:VITE_API_URL = $ApiUrl
Write-Host "Building RocketWheel APKs pointing to API: $ApiUrl" -ForegroundColor Cyan

$apps = @(
  @{ Name = "customer-app"; Out = "RocketWheel-Customer.apk" },
  @{ Name = "vendor-app";   Out = "RocketWheel-Vendor.apk" },
  @{ Name = "delivery-app"; Out = "RocketWheel-Delivery.apk" }
)

foreach ($a in $apps) {
  $dir = Join-Path $root "apps\$($a.Name)"
  Write-Host "`n=== [$($a.Name)] Building web bundle ===" -ForegroundColor Yellow
  npm --prefix $dir run build
  if ($LASTEXITCODE -ne 0) { throw "Web build failed for $($a.Name)" }

  Push-Location $dir
  try {
    if (-not (Test-Path "android")) {
      Write-Host "Adding Android platform..." -ForegroundColor Yellow
      npx cap add android
      if ($LASTEXITCODE -ne 0) { throw "cap add android failed for $($a.Name)" }
    }
    Write-Host "Syncing Capacitor Android..." -ForegroundColor Yellow
    npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw "cap sync android failed for $($a.Name)" }

    # Ensure sdk.dir is written in android/local.properties
    $sdkEsc = $env:ANDROID_HOME.Replace("\", "\\").Replace(":", "\:")
    Set-Content -Path "android\local.properties" -Value "sdk.dir=$sdkEsc"

    Write-Host "Compiling Debug APK with Gradle..." -ForegroundColor Yellow
    Push-Location "android"
    .\gradlew.bat assembleDebug --no-daemon
    $rc = $LASTEXITCODE
    Pop-Location
    if ($rc -ne 0) { throw "Gradle build failed for $($a.Name)" }

    $apkSrc = Join-Path $dir "android\app\build\outputs\apk\debug\app-debug.apk"
    $apkDst = Join-Path $outDir $a.Out
    Copy-Item -Force $apkSrc $apkDst
    Write-Host "BUILT: $apkDst" -ForegroundColor Green
  } finally {
    Pop-Location
  }
}

Write-Host "`nAll 3 RocketWheel APKs built successfully in: $outDir" -ForegroundColor Green
Get-ChildItem $outDir -Filter *.apk | Select-Object Name, @{Name="SizeMB";Expression={[math]::Round($_.Length/1MB,2)}}, LastWriteTime
