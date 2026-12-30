param([string]$Version = '0.1.5')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $root 'dist'
$name = "bili-web-enhancer-$Version"
$stage = Join-Path $dist $name
$zip = Join-Path $dist "$name.zip"

$manifest = Get-Content -LiteralPath (Join-Path $root 'manifest.json') -Raw -Encoding UTF8 | ConvertFrom-Json
if ($manifest.version -ne $Version) {
  throw "manifest version $($manifest.version) does not match requested $Version"
}
if (Test-Path -LiteralPath $stage) {
  Remove-Item -LiteralPath $stage -Recurse -Force
}
if (Test-Path -LiteralPath $zip) {
  Remove-Item -LiteralPath $zip -Force
}
New-Item -ItemType Directory -Path $stage -Force | Out-Null

$roots = @(
  'manifest.json', 'options.html', 'options.css', 'popup.html', 'popup.css',
  'README.md', 'LICENSE', 'PRIVACY.md', 'NOTICE.md', 'src', 'icons', 'docs'
)
foreach ($item in $roots) {
  Copy-Item -LiteralPath (Join-Path $root $item) -Destination $stage -Recurse -Force
}

Add-Type -AssemblyName System.IO.Compression
$stream = [IO.File]::Open($zip, [IO.FileMode]::Create)
$archive = New-Object IO.Compression.ZipArchive($stream, [IO.Compression.ZipArchiveMode]::Create)
try {
  foreach ($file in Get-ChildItem -LiteralPath $stage -File -Recurse | Sort-Object FullName) {
    # Compress-Archive on Windows can write backslashes; extension packages need forward-slash entry names.
    $relative = $file.FullName.Substring($stage.Length + 1).Replace('\', '/')
    $entry = $archive.CreateEntry($relative, [IO.Compression.CompressionLevel]::Optimal)
    $input = $file.OpenRead()
    $output = $entry.Open()
    try { $input.CopyTo($output) } finally { $output.Dispose(); $input.Dispose() }
  }
} finally {
  $archive.Dispose()
  $stream.Dispose()
}
$hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash
Set-Content -LiteralPath "$zip.sha256" -Value "$hash  $name.zip" -Encoding ascii

Write-Output "staged: $stage"
Write-Output "zip:    $zip"
Write-Output "sha256: $hash"
