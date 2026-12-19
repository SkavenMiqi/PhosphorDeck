$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
if (-not (Test-Path -LiteralPath "$root\desktop")) { throw 'Desktop source is missing' }
foreach ($folder in @("$root\.cache\npm", "$root\.cache\electron", "$root\.cache\tmp")) {
    New-Item -ItemType Directory -Force -Path $folder | Out-Null
}
$env:npm_config_cache = "$root\.cache\npm"
$env:ELECTRON_CACHE = "$root\.cache\electron"
$env:TEMP = "$root\.cache\tmp"
$env:TMP = $env:TEMP
if (-not (Test-Path -LiteralPath "$root\desktop\node_modules\electron\dist\electron.exe")) {
    $env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
    & npm.cmd --prefix "$root\desktop" install --registry=https://registry.npmmirror.com --no-audit --no-fund
    if ($LASTEXITCODE -ne 0) { throw 'Desktop dependency installation failed' }
}
Start-Process -FilePath "$root\desktop\node_modules\electron\dist\electron.exe" -ArgumentList @("`"$root\desktop`"") -WorkingDirectory "$root\desktop"
