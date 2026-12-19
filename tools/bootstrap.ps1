$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path -LiteralPath $root)) { throw 'Project root is missing' }
$tools = Join-Path $root '.tools'
$cache = Join-Path $root '.cache'
foreach ($path in @($tools, $cache, "$cache\tmp", "$tools\android")) {
    New-Item -ItemType Directory -Force -Path $path | Out-Null
}
$env:TEMP = "$cache\tmp"
$env:TMP = $env:TEMP
$env:GRADLE_USER_HOME = "$cache\gradle"
$env:ANDROID_USER_HOME = "$tools\android"
$env:ANDROID_HOME = "$tools\android-sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME

function Download($url, $target) {
    if (Test-Path -LiteralPath "$target.complete") { return }
    & curl.exe --fail --location --retry 6 --retry-all-errors --continue-at - --proxy http://127.0.0.1:7890 --output "$target" "$url"
    if ($LASTEXITCODE -ne 0) { throw "Download failed: $url" }
    New-Item -ItemType File -Force -Path "$target.complete" | Out-Null
}
Download 'https://api.adoptium.net/v3/binary/latest/21/ga/windows/x64/jdk/hotspot/normal/eclipse' "$tools\jdk21.zip"
if (-not (Test-Path -LiteralPath "$tools\jdk")) {
    Expand-Archive -LiteralPath "$tools\jdk21.zip" -DestinationPath "$tools\jdk"
}
$jdkFolders = @(Get-ChildItem -LiteralPath "$tools\jdk" -Directory)
$env:JAVA_HOME = $jdkFolders[0].FullName
$env:PATH = "$env:JAVA_HOME\bin;$env:PATH"
Download 'https://dl.google.com/android/repository/commandlinetools-win-13114758_latest.zip' "$tools\android-cli.zip"
if (-not (Test-Path -LiteralPath "$env:ANDROID_HOME\cmdline-tools\latest\bin\sdkmanager.bat")) {
    Expand-Archive -LiteralPath "$tools\android-cli.zip" -DestinationPath "$tools\android-unpack" -Force
    New-Item -ItemType Directory -Force -Path "$env:ANDROID_HOME\cmdline-tools" | Out-Null
    Move-Item -LiteralPath "$tools\android-unpack\cmdline-tools" -Destination "$env:ANDROID_HOME\cmdline-tools\latest"
}
$sdkmanager = "$env:ANDROID_HOME\cmdline-tools\latest\bin\sdkmanager.bat"
# Accept Android SDK component licenses for this local development toolchain.
(1..100 | ForEach-Object { 'y' }) | & $sdkmanager "--sdk_root=$env:ANDROID_HOME" --proxy=http --proxy_host=127.0.0.1 --proxy_port=7890 --licenses
if ($LASTEXITCODE -ne 0) { throw 'SDK licenses failed' }
& $sdkmanager "--sdk_root=$env:ANDROID_HOME" --proxy=http --proxy_host=127.0.0.1 --proxy_port=7890 'platform-tools' 'platforms;android-37.0' 'build-tools;37.0.0'
if ($LASTEXITCODE -ne 0) { throw 'SDK installation failed' }
& "$env:JAVA_HOME\bin\keytool.exe" -genkeypair -keystore "$tools\android\debug.keystore" -storepass android -alias androiddebugkey -keypass android -dname 'CN=Android Debug,O=Android,C=US' -keyalg RSA -validity 10000
if ($LASTEXITCODE -ne 0 -and -not (Test-Path -LiteralPath "$tools\android\debug.keystore")) { throw 'Debug key generation failed' }
