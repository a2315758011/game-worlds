$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$partsDir = Join-Path $root 'kaykit-mage-parts'
$parts = Get-ChildItem -Path $partsDir -Filter 'part-*.bin' | Sort-Object Name
if ($parts.Count -ne 6) { throw "Expected 6 Mage parts; found $($parts.Count)" }
$output = Join-Path $root 'kaykit-mage.glb'
$stream = [System.IO.File]::Open($output, [System.IO.FileMode]::Create, [System.IO.FileAccess]::Write, [System.IO.FileShare]::None)
try {
  foreach ($part in $parts) {
    $bytes = [System.IO.File]::ReadAllBytes($part.FullName)
    $stream.Write($bytes, 0, $bytes.Length)
  }
} finally { $stream.Dispose() }
$hash = (Get-FileHash -Path $output -Algorithm SHA256).Hash.ToLowerInvariant()
$expected = 'cf898585da33fab50c724d31605fb931eb2912e6d2280092141e98ca81ad507d'
if ($hash -ne $expected) { throw "Mage GLB SHA-256 mismatch: $hash" }
Write-Output "Rebuilt $output ($((Get-Item $output).Length) bytes), SHA-256 verified."
