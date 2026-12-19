$ErrorActionPreference='Stop'
$root=Split-Path $PSScriptRoot -Parent
$destination="$root\app\app\src\main\assets\receiver"
if (-not (Test-Path -LiteralPath "$root\app\app\src\main")) {throw 'Missing Android source'}
New-Item -ItemType Directory -Force -Path $destination | Out-Null
robocopy "$root\preview" $destination *.html *.js *.css *.svg *.LICENSE.txt /R:1 /W:1 /NFL /NDL /NJH /NJS
if($LASTEXITCODE -ge 8){throw 'Asset sync failed'}
exit 0
