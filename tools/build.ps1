param([string[]]$Tasks = @(':app:assembleDebug'), [string]$TestFilter = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path -LiteralPath "$root\.tools\jdk")) { throw 'Run tools/bootstrap.ps1 first' }
$jdkFolders = @(Get-ChildItem -LiteralPath "$root\.tools\jdk" -Directory)
$env:JAVA_HOME = $jdkFolders[0].FullName
$env:TEMP = "$root\.cache\tmp"
$env:TMP = $env:TEMP
$env:GRADLE_USER_HOME = "$root\.cache\gradle"
$env:ANDROID_USER_HOME = "$root\.tools\android"
$env:ANDROID_HOME = "$root\.tools\android-sdk"
$env:ANDROID_SDK_ROOT = $env:ANDROID_HOME
$env:GRADLE_OPTS = "-Djava.io.tmpdir=$env:TEMP -Duser.home=$root\.tools"
$env:JAVA_TOOL_OPTIONS = "-Djava.io.tmpdir=$env:TEMP -Duser.home=$root\.tools"
$bridge = Start-Process python -ArgumentList @("`"$root\tools\maven_proxy.py`"") -PassThru -WindowStyle Hidden -RedirectStandardError "$root\.cache\bridge-error.log" -RedirectStandardOutput "$root\.cache\bridge.log"
Start-Sleep -Seconds 2
if ($bridge.HasExited) { throw 'Maven bridge could not start; see .cache/bridge-error.log' }
try {
    $testArgs = @()
    if ($TestFilter) { $testArgs = @('--tests', $TestFilter) }
    & "$root\app\gradlew.bat" -p "$root\app" -I "$root\tools\maven-bridge.init.gradle" --no-daemon --console=plain --no-configuration-cache '-Ppixelplayer.enableAbiSplits=false' @Tasks @testArgs
} finally {
    if (-not $bridge.HasExited) { Stop-Process -Id $bridge.Id }
}
if ($LASTEXITCODE -ne 0) { throw 'Gradle build failed' }
