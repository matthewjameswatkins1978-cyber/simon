# Build both entry points from the same clean source tree, outside the checkout.
param([string]$Destination = (Join-Path $PSScriptRoot '..\..'))
$ErrorActionPreference = 'Stop'
$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$Destination = (Resolve-Path $Destination).Path
$folder = Join-Path $Destination 'POST-Current'
$archive = Join-Path $Destination 'POST-Current.zip'
if ((Test-Path $folder) -or (Test-Path $archive)) {throw 'Choose a fresh output directory to preserve the previous build.'}
Push-Location $root
try {
    $tree = git rev-parse 'HEAD^{tree}'
    if ($LASTEXITCODE -or !$tree -or (git status --porcelain -- post)) {throw 'Commit POST source changes before packaging.'}
    dotnet publish post/desktop/POST.csproj -c Release -o $folder
    if ($LASTEXITCODE) {throw 'Desktop build failed'}
    node post/build-offline.mjs (Join-Path $folder 'POST-Web.html')
    if ($LASTEXITCODE) {throw 'Offline build failed'}
    Copy-Item post/desktop/README.txt,post/desktop/Visualiser.cmd $folder
    Copy-Item post/GROOVEBOX.md (Join-Path $folder 'GROOVEBOX.md')
    Copy-Item post/AGENT.md,post/SPEC-REVIEW.md,post/STUDIO.md,post/Tidal-Glass.json,post/STUDIO-CHECKS.md $folder
    Copy-Item THIRD_PARTY_NOTICES.md $folder
    $sdk=([xml](Get-Content post/desktop/POST.csproj -Raw)).Project.ItemGroup.PackageReference.Version
    $cache=if($env:NUGET_PACKAGES){$env:NUGET_PACKAGES}else{Join-Path $HOME '.nuget/packages'}
    foreach($item in 'LICENSE.txt','NOTICE.txt'){
        Copy-Item "$cache/microsoft.web.webview2/$sdk/$item" (Join-Path $folder "WebView2-$item")
    }
    Copy-Item LICENSE (Join-Path $folder 'LICENSE.txt')
    $files = Get-ChildItem $folder -File -Recurse | Sort-Object FullName | ForEach-Object {
        [ordered]@{name=[IO.Path]::GetRelativePath($folder,$_.FullName);sha256=(Get-FileHash $_.FullName -Algorithm SHA256).Hash}
    }
    [ordered]@{version=([xml](Get-Content post/desktop/POST.csproj -Raw)).Project.PropertyGroup.Version
        sourceTree=$tree;windows='POST.exe';offline='POST-Web.html';files=$files} |
        ConvertTo-Json -Depth 4 | Set-Content (Join-Path $folder 'build.json') -Encoding utf8
    Compress-Archive -Path $folder -DestinationPath $archive
    Write-Output $archive
} finally {Pop-Location}
