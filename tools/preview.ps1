param([switch]$NoOpen, [switch]$Settings, [switch]$SettingsWarning, [switch]$Restore, [switch]$RestoreDenied, [switch]$BrokenUninstall, [switch]$KeepConfig, [switch]$Contributors, [switch]$Widescreen)
$ErrorActionPreference = 'Stop'
if ($SettingsWarning) { $Settings = $true }
if ($Settings -and ($Restore -or $RestoreDenied)) { throw 'Choose either -Settings or -Restore.' }
if ($BrokenUninstall -and $KeepConfig) { throw 'Choose one preview scenario.' }
if (($BrokenUninstall -or $KeepConfig) -and ($Settings -or $Restore -or $RestoreDenied)) { throw 'Choose one preview scenario.' }
$repo = Split-Path $PSScriptRoot -Parent
$ui = Join-Path $repo 'usb/ui'
$manifests = @{}
Get-ChildItem (Join-Path $repo 'usb/tweaks') -Directory | ForEach-Object {
    $manifest = Join-Path $_.FullName 'manifest.conf'
    if (Test-Path -LiteralPath $manifest) {
        $manifests[$_.Name] = [System.IO.File]::ReadAllText($manifest)
    }
}
# Patch worker example, twice: the Restore demos need ordinary patch tweaks.
$patchManifest = [System.IO.File]::ReadAllText((Join-Path $repo 'development/examples/patch/manifest.conf'))
$manifests['patch-example'] = $patchManifest
$manifests['patch-example-two'] = $patchManifest.Replace('id=patch-example', 'id=patch-example-two').Replace('name=Patch Example', 'name=Second Patch Example')
$exampleManifest = Join-Path $repo 'development/examples/settings/manifest.conf'
$manifests['settings-example'] = [System.IO.File]::ReadAllText($exampleManifest)
if ($Contributors) {
    $manifests['settings-example'] += "`ncontributors=Original author: Example Author; installer integration: Another Developer`n"
    $Settings = $true
}
# Embed the real UI and manifests in a disposable, offline browser preview.
$json = ConvertTo-Json -InputObject $manifests -Compress
$json = $json.Replace('<', '\u003c')
$html = [System.IO.File]::ReadAllText((Join-Path $ui 'index-template.html'))
$css = [System.IO.File]::ReadAllText((Join-Path $ui 'style.css'))
$app = [System.IO.File]::ReadAllText((Join-Path $ui 'app.js'))
$mock = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'preview-bridge.js'))
$settingsScript = [System.IO.File]::ReadAllText((Join-Path $PSScriptRoot 'preview-navigation.js'))
$brokenUninstallDemo = if ($BrokenUninstall) { 'true' } else { 'false' }
$keepConfigDemo = if ($KeepConfig) { 'true' } else { 'false' }
$settingsDemo = if ($Settings) { 'true' } else { 'false' }
$settingsWarningDemo = if ($SettingsWarning) { 'true' } else { 'false' }
$recoveryDeniedDemo = if ($RestoreDenied) { 'true' } else { 'false' }
$recoveryDemo = if ($Restore -or $RestoreDenied) { 'true' } else { 'false' }
$widescreenCss = ''
if ($Widescreen) {
    $fontsDir = Join-Path $repo 'usb/tweaks/widescreen/assets/fonts'
    $fontSpecs = @(
        @{ File = 'Tipperary_ExtraCondensed.ttf'; Weight = 'normal'; Style = 'normal' },
        @{ File = 'Tipperary_ExtraCondensed-Bold.ttf'; Weight = 'bold'; Style = 'normal' },
        @{ File = 'Tipperary_ExtraCondensed-Italic.ttf'; Weight = 'normal'; Style = 'italic' },
        @{ File = 'Tipperary_ExtraCondensed-BoldItalic.ttf'; Weight = 'bold'; Style = 'italic' }
    )
    $fontFaces = foreach ($spec in $fontSpecs) {
        $fontPath = Join-Path $fontsDir $spec.File
        if (-not (Test-Path -LiteralPath $fontPath)) {
            throw "Widescreen font assets not found in $fontsDir"
        }
        $b64 = [Convert]::ToBase64String([System.IO.File]::ReadAllBytes($fontPath))
        "@font-face{font-family:'Tipperary ExtraCondensed';src:url('data:font/ttf;base64,$b64') format('truetype');font-weight:$($spec.Weight);font-style:$($spec.Style);}"
    }
    $widescreenCss = "<style>$($fontFaces -join '')html{width:1195px}body.widescreen{transform:scaleX(1.492537);transform-origin:0 0}</style>"
    $html = $html.Replace('<body>', '<body class="widescreen">')
}
$html = $html.Replace('<link rel="stylesheet" href="style.css">', "<style>$css</style>$widescreenCss")
$installerVersion = [System.IO.File]::ReadAllText((Join-Path $repo 'usb/VERSION')).Trim()
if ($installerVersion -notmatch '^[0-9]+[.][0-9]+[.][0-9]+$') { throw 'Invalid installer VERSION.' }
$html = $html.Replace('@INSTALLER_VERSION@', $installerVersion)
$html = $html.Replace('@ORIGIN@', 'preview').Replace('@TOKEN@', 'preview')
$html = $html.Replace('<script src="app.js"></script>', "<script>window.previewManifests=$json;window.previewSettingsDemo=$settingsDemo;window.previewSettingsWarningDemo=$settingsWarningDemo;window.previewBrokenUninstallDemo=$brokenUninstallDemo;window.previewKeepConfigDemo=$keepConfigDemo;window.previewRecoveryDemo=$recoveryDemo;window.previewRecoveryDeniedDemo=$recoveryDeniedDemo;</script><script>$settingsScript</script><script>$mock</script><script>$app</script>")
$html = $html.Replace('<title>MZD Tweaks</title>', '<title>MZD Tweaks - OFFLINE PREVIEW</title>')
$previewPath = Join-Path ([System.IO.Path]::GetTempPath()) 'cmu-tweaks-preview.html'
[System.IO.File]::WriteAllText($previewPath, $html, (New-Object System.Text.UTF8Encoding($false)))
Write-Output $previewPath
if (-not $NoOpen) { Start-Process -FilePath $previewPath }
