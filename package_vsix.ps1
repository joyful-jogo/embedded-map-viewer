#requires -version 5.1
<#
    Embedded Map Viewer - zero-Node VSIX packager
    ------------------------------------------------
    This script does not call npm, npx, vsce or TypeScript. It:
      1. reads package.json as UTF-8 with .NET (PowerShell 5.1 safe),
      2. generates resources/icon.png with System.Drawing,
      3. stages only publishable files,
      4. writes a standards-compliant VSIX (Content_Types.xml +
         extension.vsixmanifest + extension/ tree),
      5. optionally installs it with "code --install-extension".

    Usage:
      powershell -NoProfile -ExecutionPolicy Bypass -File .\package_vsix.ps1
      powershell -NoProfile -ExecutionPolicy Bypass -File .\package_vsix.ps1 -Install
      powershell -NoProfile -ExecutionPolicy Bypass -File .\package_vsix.ps1 -ForceIcon

    The file is intentionally ASCII-only so Windows PowerShell 5.1 never
    guesses a legacy code page.
#>

[CmdletBinding()]
param(
    [switch]$Install,
    [switch]$ForceIcon,
    [string]$OutputPath = ""
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

$Root = [System.IO.Path]::GetFullPath($PSScriptRoot)
$PackageJsonPath = Join-Path $Root "package.json"
$IconPath = Join-Path $Root "resources\icon.png"
$DistDir = Join-Path $Root "dist"
$StageDir = Join-Path $DistDir "vsix-stage"
$VsixName = "embedded-map-viewer.vsix"

function Write-Step([string]$Message) {
    Write-Host ("[package] " + $Message) -ForegroundColor Cyan
}

function Write-Note([string]$Message) {
    Write-Host ("          " + $Message) -ForegroundColor DarkGray
}

function Assert-PathInsideRoot([string]$PathToCheck) {
    $full = [System.IO.Path]::GetFullPath($PathToCheck)
    $rootWithSep = $Root.TrimEnd('\', '/') + [System.IO.Path]::DirectorySeparatorChar
    if (-not $full.StartsWith($rootWithSep, [System.StringComparison]::OrdinalIgnoreCase)) {
        throw ("Refusing to modify a path outside the project: " + $full)
    }
    return $full
}

function ConvertTo-XmlText([string]$Value) {
    if ($null -eq $Value) { return "" }
    return [System.Security.SecurityElement]::Escape($Value)
}

function Save-Utf8NoBom([string]$Path, [string]$Content) {
    $encoding = New-Object System.Text.UTF8Encoding($false)
    [System.IO.File]::WriteAllText($Path, $Content, $encoding)
}

function New-EmbeddedMapIcon {
    param([string]$Path)

    Add-Type -AssemblyName System.Drawing
    $size = 128
    $bitmap = New-Object System.Drawing.Bitmap($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $graphics.Clear([System.Drawing.Color]::FromArgb(26, 26, 25))

    $round = New-Object System.Drawing.Drawing2D.GraphicsPath
    $radius = 22
    $d = $radius * 2
    $round.AddArc(0, 0, $d, $d, 180, 90)
    $round.AddArc($size - $d, 0, $d, $d, 270, 90)
    $round.AddArc($size - $d, $size - $d, $d, $d, 0, 90)
    $round.AddArc(0, $size - $d, $d, $d, 90, 90)
    $round.CloseFigure()
    $background = New-Object System.Drawing.Drawing2D.LinearGradientBrush(
        (New-Object System.Drawing.Point(0, 0)),
        (New-Object System.Drawing.Point($size, $size)),
        [System.Drawing.Color]::FromArgb(32, 48, 70),
        [System.Drawing.Color]::FromArgb(18, 22, 28)
    )
    $graphics.FillPath($background, $round)

    $chipPen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(76, 148, 235), 4)
    $graphics.DrawPath($chipPen, $round)

    $bars = @(
        @{ X = 26; Y = 32; W = 76; H = 10; C = [System.Drawing.Color]::FromArgb(42, 120, 214) },
        @{ X = 26; Y = 48; W = 58; H = 10; C = [System.Drawing.Color]::FromArgb(27, 175, 122) },
        @{ X = 26; Y = 64; W = 68; H = 10; C = [System.Drawing.Color]::FromArgb(237, 161, 0) },
        @{ X = 26; Y = 80; W = 44; H = 10; C = [System.Drawing.Color]::FromArgb(98, 80, 214) }
    )
    foreach ($bar in $bars) {
        $brush = New-Object System.Drawing.SolidBrush($bar.C)
        $rect = New-Object System.Drawing.Rectangle($bar.X, $bar.Y, $bar.W, $bar.H)
        $graphics.FillRectangle($brush, $rect)
        $brush.Dispose()
    }

    $font = New-Object System.Drawing.Font("Segoe UI", 22, [System.Drawing.FontStyle]::Bold, [System.Drawing.GraphicsUnit]::Pixel)
    $textBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(241, 241, 236))
    $graphics.DrawString("EMV", $font, $textBrush, 26, 94)
    $textBrush.Dispose()
    $font.Dispose()

    $penDispose = $chipPen
    $penDispose.Dispose()
    $background.Dispose()
    $round.Dispose()
    $graphics.Dispose()

    $iconDir = [System.IO.Path]::GetDirectoryName($Path)
    if (-not (Test-Path -LiteralPath $iconDir)) {
        New-Item -ItemType Directory -Force -Path $iconDir | Out-Null
    }
    $bitmap.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    $bitmap.Dispose()
}

function Get-IgnorePatterns {
    $ignorePath = Join-Path $Root ".vscodeignore"
    $patterns = New-Object System.Collections.Generic.List[string]
    foreach ($line in @(
        ".git/**", ".vscode/**", "test/**", "node_modules/**", "dist/**",
        "*.vsix", "*.tmp", "package_vsix.ps1", "media/_preview*",
        "docs/preview/**", ".gitignore"
    )) {
        $patterns.Add($line)
    }
    if (Test-Path -LiteralPath $ignorePath) {
        foreach ($line in [System.IO.File]::ReadAllLines($ignorePath, [System.Text.Encoding]::UTF8)) {
            $trimmed = $line.Trim()
            if ($trimmed.Length -eq 0) { continue }
            if ($trimmed.StartsWith("#")) { continue }
            if (-not $patterns.Contains($trimmed)) { $patterns.Add($trimmed) }
        }
    }
    return $patterns
}

function Test-Excluded([string]$RelativePath, $Patterns) {
    $rel = $RelativePath.Replace('\', '/')
    $name = [System.IO.Path]::GetFileName($rel)
    foreach ($raw in $Patterns) {
        $pattern = $raw.Trim()
        if (-not $pattern) { continue }
        $negated = $pattern.StartsWith("!")
        if ($negated) { $pattern = $pattern.Substring(1) }
        $pattern = $pattern.TrimStart('/')
        $matched = $false
        if ($pattern.EndsWith("/**")) {
            $prefix = $pattern.Substring(0, $pattern.Length - 3).TrimEnd('/')
            $matched = ($rel -eq $prefix) -or $rel.StartsWith($prefix + "/", [System.StringComparison]::OrdinalIgnoreCase)
        } elseif ($pattern.Contains("/")) {
            $matched = ($rel -like $pattern)
        } else {
            $matched = ($rel -like $pattern) -or ($name -like $pattern)
        }
        if ($matched) {
            if ($negated) { continue }
            return $true
        }
    }
    return $false
}

function Copy-PublishTree {
    param(
        [string]$SourceRoot,
        [string]$DestinationRoot,
        $Patterns
    )

    $sourceRootFull = [System.IO.Path]::GetFullPath($SourceRoot)
    Get-ChildItem -LiteralPath $sourceRootFull -Force -Recurse | ForEach-Object {
        $relative = $_.FullName.Substring($sourceRootFull.Length).TrimStart('\', '/')
        if (Test-Excluded $relative $Patterns) { return }
        $target = Join-Path $DestinationRoot $relative
        if ($_.PSIsContainer) {
            if (-not (Test-Path -LiteralPath $target)) {
                New-Item -ItemType Directory -Force -Path $target | Out-Null
            }
        } else {
            $targetDir = [System.IO.Path]::GetDirectoryName($target)
            if (-not (Test-Path -LiteralPath $targetDir)) {
                New-Item -ItemType Directory -Force -Path $targetDir | Out-Null
            }
            Copy-Item -LiteralPath $_.FullName -Destination $target -Force
        }
    }
}

function New-ZipFromDirectory {
    param(
        [string]$SourceDirectory,
        [string]$ZipPath
    )

    Add-Type -AssemblyName System.IO.Compression
    Add-Type -AssemblyName System.IO.Compression.FileSystem
    $sourceFull = [System.IO.Path]::GetFullPath($SourceDirectory)
    if (Test-Path -LiteralPath $ZipPath) {
        Remove-Item -LiteralPath $ZipPath -Force
    }
    $stream = [System.IO.File]::Open($ZipPath, [System.IO.FileMode]::CreateNew, [System.IO.FileAccess]::Write)
    try {
        $archive = New-Object System.IO.Compression.ZipArchive($stream, [System.IO.Compression.ZipArchiveMode]::Create, $false)
        try {
            $files = Get-ChildItem -LiteralPath $sourceFull -Force -Recurse -File | Sort-Object FullName
            foreach ($file in $files) {
                $relative = $file.FullName.Substring($sourceFull.Length).TrimStart('\', '/').Replace('\', '/')
                $entry = $archive.CreateEntry($relative, [System.IO.Compression.CompressionLevel]::Optimal)
                $entry.LastWriteTime = $file.LastWriteTime
                $entryStream = $entry.Open()
                try {
                    $inputStream = [System.IO.File]::OpenRead($file.FullName)
                    try {
                        $inputStream.CopyTo($entryStream)
                    } finally {
                        $inputStream.Dispose()
                    }
                } finally {
                    $entryStream.Dispose()
                }
            }
        } finally {
            $archive.Dispose()
        }
    } finally {
        $stream.Dispose()
    }
}

# ---------------------------------------------------------------------------
# Read manifest as UTF-8 without Get-Content (PS 5.1 GBK hazard)
# ---------------------------------------------------------------------------
if (-not (Test-Path -LiteralPath $PackageJsonPath)) {
    throw "package.json was not found at $PackageJsonPath"
}
$packageText = [System.IO.File]::ReadAllText($PackageJsonPath, [System.Text.Encoding]::UTF8)
$package = $packageText | ConvertFrom-Json

foreach ($required in @("name", "displayName", "version", "publisher", "engines", "main")) {
    if (@($package.PSObject.Properties.Name) -notcontains $required) {
        throw ("package.json is missing required field: " + $required)
    }
}
if (-not $package.engines.vscode) {
    throw "package.json engines.vscode is required."
}

$publisher = [string]$package.publisher
$name = [string]$package.name
$version = [string]$package.version
$displayName = [string]$package.displayName
$description = [string]$package.description
$engine = [string]$package.engines.vscode
$repository = ""
if ($package.repository -and $package.repository.url) { $repository = [string]$package.repository.url }
$tags = @()
if ($package.keywords) { $tags = @($package.keywords) }
$categories = @()
if ($package.categories) { $categories = @($package.categories) }

Write-Step ("Embedded Map Viewer packager: " + $displayName + " " + $version)
Write-Note ("publisher: " + $publisher + " / engine: " + $engine)

# ---------------------------------------------------------------------------
# Icon
# ---------------------------------------------------------------------------
if ($ForceIcon -or -not (Test-Path -LiteralPath $IconPath)) {
    Write-Step "Generating 128x128 resources/icon.png with System.Drawing"
    New-EmbeddedMapIcon -Path $IconPath
} else {
    Write-Step "Using existing resources/icon.png"
}

# ---------------------------------------------------------------------------
# Stage
# ---------------------------------------------------------------------------
$StageDir = Assert-PathInsideRoot $StageDir
if (Test-Path -LiteralPath $StageDir) {
    Write-Step "Cleaning previous staging directory"
    Remove-Item -LiteralPath $StageDir -Recurse -Force
}
New-Item -ItemType Directory -Force -Path $StageDir | Out-Null
$extensionDir = Join-Path $StageDir "extension"
New-Item -ItemType Directory -Force -Path $extensionDir | Out-Null

$ignore = Get-IgnorePatterns
Write-Step "Copying publishable files"
Copy-PublishTree -SourceRoot $Root -DestinationRoot $extensionDir -Patterns $ignore

# Security/quality: never ship a stale nested VSIX or editor preview.
foreach ($forbidden in @("_preview.html", "package_vsix.ps1")) {
    Get-ChildItem -LiteralPath $extensionDir -Recurse -Force -File -Filter $forbidden -ErrorAction SilentlyContinue | ForEach-Object {
        Remove-Item -LiteralPath $_.FullName -Force
    }
}

if (-not (Test-Path -LiteralPath (Join-Path $extensionDir "extension.js"))) {
    throw "Staging failed: extension/extension.js is missing."
}
if (-not (Test-Path -LiteralPath (Join-Path $extensionDir "media\index.html"))) {
    throw "Staging failed: extension/media/index.html is missing."
}

# ---------------------------------------------------------------------------
# VSIX XML
# ---------------------------------------------------------------------------
Write-Step "Writing [Content_Types].xml and extension.vsixmanifest"
$contentTypes = @'
<?xml version="1.0" encoding="utf-8"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="vsixmanifest" ContentType="text/xml" />
  <Default Extension="json" ContentType="application/json" />
  <Default Extension="js" ContentType="application/javascript" />
  <Default Extension="css" ContentType="text/css" />
  <Default Extension="html" ContentType="text/html" />
  <Default Extension="md" ContentType="text/markdown" />
  <Default Extension="txt" ContentType="text/plain" />
  <Default Extension="xml" ContentType="text/xml" />
  <Default Extension="png" ContentType="image/png" />
  <Default Extension="svg" ContentType="image/svg+xml" />
  <Default Extension="map" ContentType="text/plain" />
  <Default Extension="ld" ContentType="text/plain" />
  <Default Extension="sct" ContentType="text/plain" />
  <Default Extension="log" ContentType="text/plain" />
  <Default Extension="vscodeignore" ContentType="text/plain" />
  <Override PartName="/extension.vsixmanifest" ContentType="text/xml" />
  <Override PartName="/extension/LICENSE" ContentType="text/plain" />
</Types>
'@
Save-Utf8NoBom (Join-Path $StageDir "[Content_Types].xml") $contentTypes

$tagText = ($tags -join " ")
$categoryText = ($categories -join ",")
$manifest = @"
<?xml version="1.0" encoding="utf-8"?>
<PackageManifest Version="2.0.0" xmlns="http://schemas.microsoft.com/developer/vsx-schema/2011" xmlns:d="http://schemas.microsoft.com/developer/vsx-schema-design/2011">
  <Metadata>
    <Identity Language="en-US" Id="$(ConvertTo-XmlText $name)" Version="$(ConvertTo-XmlText $version)" Publisher="$(ConvertTo-XmlText $publisher)" />
    <DisplayName>$(ConvertTo-XmlText $displayName)</DisplayName>
    <Description xml:space="preserve">$(ConvertTo-XmlText $description)</Description>
    <Tags>$(ConvertTo-XmlText $tagText)</Tags>
    <Categories>$(ConvertTo-XmlText $categoryText)</Categories>
    <GalleryFlags>Public</GalleryFlags>
    <Properties>
      <Property Id="Microsoft.VisualStudio.Code.Engine" Value="$(ConvertTo-XmlText $engine)" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionDependencies" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionPack" Value="" />
      <Property Id="Microsoft.VisualStudio.Code.ExtensionKind" Value="workspace" />
      <Property Id="Microsoft.VisualStudio.Code.LocalizedLanguages" Value="" />
    </Properties>
    <License>extension/LICENSE</License>
    <Icon>extension/resources/icon.png</Icon>
    <Repository Type="git">$(ConvertTo-XmlText $repository)</Repository>
  </Metadata>
  <Installation>
    <InstallationTarget Id="Microsoft.VisualStudio.Code" />
  </Installation>
  <Dependencies />
  <Assets>
    <Asset Type="Microsoft.VisualStudio.Code.Manifest" Path="extension/package.json" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/README.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.Changelog" Path="extension/CHANGELOG.md" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Content.License" Path="extension/LICENSE" Addressable="true" />
    <Asset Type="Microsoft.VisualStudio.Services.Icons.Default" Path="extension/resources/icon.png" Addressable="true" />
  </Assets>
</PackageManifest>
"@
Save-Utf8NoBom (Join-Path $StageDir "extension.vsixmanifest") $manifest

# ---------------------------------------------------------------------------
# Zip
# ---------------------------------------------------------------------------
$vsixPath = if ($OutputPath) {
    [System.IO.Path]::GetFullPath($OutputPath)
} else {
    Join-Path $DistDir $VsixName
}
$vsixParent = [System.IO.Path]::GetDirectoryName($vsixPath)
if (-not (Test-Path -LiteralPath $vsixParent)) {
    New-Item -ItemType Directory -Force -Path $vsixParent | Out-Null
}
Write-Step ("Creating " + $vsixPath)
New-ZipFromDirectory -SourceDirectory $StageDir -ZipPath $vsixPath

$info = Get-Item -LiteralPath $vsixPath
Write-Step ("VSIX ready: " + $info.FullName + " (" + [Math]::Round($info.Length / 1024, 1) + " KiB)")

# Basic integrity check.
Add-Type -AssemblyName System.IO.Compression.FileSystem
$archive = [System.IO.Compression.ZipFile]::OpenRead($vsixPath)
try {
    $names = @($archive.Entries | ForEach-Object { $_.FullName })
    foreach ($required in @("[Content_Types].xml", "extension.vsixmanifest", "extension/package.json", "extension/extension.js", "extension/media/index.html", "extension/resources/icon.png")) {
        if (-not ($names -contains $required)) {
            throw ("VSIX integrity check failed: missing " + $required)
        }
    }
    Write-Note ("entries: " + $names.Count)
} finally {
    $archive.Dispose()
}

if ($Install) {
    Write-Step "Installing with code --install-extension"
    $code = Get-Command code -ErrorAction SilentlyContinue
    if (-not $code) {
        $userCode = Join-Path $env:LOCALAPPDATA "Programs\Microsoft VS Code\bin\code.cmd"
        if (Test-Path -LiteralPath $userCode) {
            $code = Get-Item -LiteralPath $userCode
        }
    }
    if (-not $code) {
        Write-Warning "The 'code' CLI was not found. Install the VSIX manually from the Extensions view."
        exit 2
    }
    & $code.Source --install-extension $vsixPath --force
    if ($LASTEXITCODE -ne 0) {
        throw ("code --install-extension failed with exit code " + $LASTEXITCODE)
    }
    Write-Step "Installed. Reload VS Code, then run 'Embedded Map Viewer: Open Built-in Demo'."
}

Write-Step "Done."
