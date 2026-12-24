$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$base = (Get-Location).Path
$version = (Get-Content -LiteralPath 'package.json' -Raw -Encoding UTF8 | ConvertFrom-Json).version
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Unexpected release version' }
$shared = @('LICENSE','LICENSE-Excalidraw','LICENSE-Sloppy','LICENSE-Excalidraw-Math','LICENSE-Perfect-Freehand','LICENSE-Laser-Pointer','README.md','LICENSE-Drawnix','THIRD-PARTY-NOTICES.txt','serve.mjs','rooms.mjs','pens.mjs','accounts.mjs','启动森屿白板.cmd','开启平板访问.cmd','docs','dist')
$source = @('pens.d.mts','accounts.d.mts','src','packages','public','tests','scripts','index.html','package.json','package-lock.json','vite.config.ts','playwright.config.ts','playwright.built.config.ts','tsconfig.json','tsconfig.base.json','.gitignore','.gitattributes','.github','Dockerfile','.dockerignore','compose.yaml','deploy','SECURITY.md','CONTRIBUTING.md')
foreach ($kind in @('Windows','Source')) {
  $items = $shared
  if ($kind -eq 'Source') { $items += $source; if(Test-Path -LiteralPath 'rooms.d.mts'){ $items += 'rooms.d.mts' } }
  $target = Join-Path $base "MoriBoard-$version-$kind.zip"
  $staging = $target + '.partial'
  $archive = [System.IO.Compression.ZipFile]::Open($staging, [System.IO.Compression.ZipArchiveMode]::Create, [System.Text.Encoding]::UTF8)
  try {
    foreach ($item in $items) {
      $files = if (Test-Path -LiteralPath $item -PathType Container) {
        Get-ChildItem -LiteralPath $item -Recurse -File
      } else { Get-Item -LiteralPath $item -Force }
      foreach ($file in $files) {
        $name = $file.FullName.Substring($base.Length + 1).Replace('\','/')
        [System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive, $file.FullName, $name) | Out-Null
      }
    }
  } finally { $archive.Dispose() }
  $check = [System.IO.Compression.ZipFile]::OpenRead($staging)
  try {
    foreach ($required in @('LICENSE','dist/index.html','serve.mjs','pens.mjs','accounts.mjs','启动森屿白板.cmd','docs/验收清单.md','docs/手绘渲染与验证.md','docs/界面组件与操作.md','dist/fonts/Xiaolai/LICENSE.txt','dist/fonts/Excalifont/LICENSE.txt','dist/fonts/ComicShanns/LICENSE.txt','LICENSE-Excalidraw','LICENSE-Sloppy','LICENSE-Excalidraw-Math','LICENSE-Perfect-Freehand')) {
      if (!$check.GetEntry($required)) { throw "Missing $required" }
    }
  } finally { $check.Dispose() }
  Move-Item -LiteralPath $staging -Destination $target -Force
  Get-Item -LiteralPath $target | Select-Object Name,Length
}
