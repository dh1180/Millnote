#requires -Version 7.0
# Windows + JDK 17 + Android SDK platform 35 and build-tools 35.x.
# -Keystore signs in place using an existing PKCS#12 file, alias millnote.
# Without it the local DPAPI signing profile lives under android/private/vision.
param([string]$Sdk = "", [string]$Jdk = "", [string]$Keystore = "")
$ErrorActionPreference = "Stop"
Set-StrictMode -Version Latest

$root = $PSScriptRoot
$repo = Split-Path -Parent $root
$out = Join-Path $root "out"
$private = Join-Path $root "private\vision"
$target = Join-Path $out "Millnote-1.6.apk"
if (!$IsWindows) { throw "Run this build script on Windows." }
if ($Keystore) {
    if (!(Test-Path -LiteralPath $Keystore -PathType Leaf)) { throw "The supplied PKCS#12 file was not found." }
    $store = (Resolve-Path -LiteralPath $Keystore).ProviderPath
} else {
    $store = Join-Path $private "Millnote.p12"
}

if (!$Sdk) {
    foreach ($candidate in @($env:ANDROID_HOME, $env:ANDROID_SDK_ROOT,
        "$env:LOCALAPPDATA\Android\Sdk", "$env:USERPROFILE\AppData\Local\Android\Sdk")) {
        if ($candidate -and (Test-Path -LiteralPath "$candidate\platforms\android-35\android.jar")) {
            $Sdk = $candidate
            break
        }
    }
}
if (!$Sdk) { throw "Android SDK 35 not found. Specify -Sdk." }
$Sdk = (Resolve-Path -LiteralPath $Sdk).Path
$platform = "$Sdk\platforms\android-35\android.jar"
$tools = Get-ChildItem -LiteralPath "$Sdk\build-tools" -Directory |
    Where-Object { $_.Name -match '^35\.\d+\.\d+$' } |
    Sort-Object { [version]$_.Name } -Descending | Select-Object -First 1 -ExpandProperty FullName
if (!$tools) { throw "Install Android build-tools 35.x." }
if (!$Jdk) {
    $Jdk = if ($env:JAVA_HOME) { $env:JAVA_HOME } else { Split-Path -Parent (Split-Path -Parent (Get-Command javac.exe).Source) }
}
$bin = Join-Path (Resolve-Path -LiteralPath $Jdk).Path "bin"
$aapt = "$tools\aapt2.exe"
$align = "$tools\zipalign.exe"
$signer = "$tools\lib\apksigner.jar"
$java = "$bin\java.exe"
$keytool = "$bin\keytool.exe"
foreach ($file in @($platform,$aapt,$align,$signer,$java,$keytool,"$tools\lib\d8.jar","$bin\javac.exe","$bin\jar.exe")) {
    if (!(Test-Path -LiteralPath $file -PathType Leaf)) { throw "Missing build tool $file" }
}

function Invoke-MillnoteTool([string]$Tool, [string[]]$Parameters, [string]$Secret = "") {
    $spec = [Diagnostics.ProcessStartInfo]::new()
    $spec.FileName = $Tool
    $spec.UseShellExecute = $false
    $spec.CreateNoWindow = $true
    $spec.WorkingDirectory = $stage
    $spec.RedirectStandardOutput = $true
    $spec.RedirectStandardError = $true
    foreach ($arg in $Parameters) { $spec.ArgumentList.Add($arg) }
    [void]$spec.Environment.Remove("MILLNOTE_APP_ACCESS")
    [void]$spec.Environment.Remove("MILLNOTE_SIGN_PASS")
    if ($Secret) { $spec.Environment["MILLNOTE_SIGN_PASS"] = $Secret }
    $proc = [Diagnostics.Process]::Start($spec)
    try {
        $stdout = $proc.StandardOutput.ReadToEndAsync()
        $stderr = $proc.StandardError.ReadToEndAsync()
        $proc.WaitForExit()
        if ($proc.ExitCode -ne 0) {
            if ($Secret) { throw "Signing failed. Check the PKCS#12 file, millnote alias and password." }
            throw "$(Split-Path -Leaf $Tool) failed ($($proc.ExitCode)). $($stderr.Result) $($stdout.Result)"
        }
        if (!$Secret -and $stderr.Result) { Write-Verbose $stderr.Result }
        return $stdout.Result
    } finally { $proc.Dispose() }
}

function Get-MillnoteSigningPass {
    if ($Keystore) {
        if ($env:MILLNOTE_SIGN_PASS) { return $env:MILLNOTE_SIGN_PASS }
        $inputPass = Read-Host -Prompt "Millnote PKCS#12 password" -AsSecureString
        try {
            if (!$inputPass.Length) { throw "The signing password cannot be empty." }
            $address = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($inputPass)
            try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($address) }
            finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($address) }
        } finally { $inputPass.Dispose() }
    }
    [void][IO.Directory]::CreateDirectory($private)
    $passPath = Join-Path $private "password.dpapi"
    $scope = [Security.Cryptography.DataProtectionScope]::CurrentUser
    if (Test-Path -LiteralPath $passPath) {
        $unsealed = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($passPath), $null, $scope)
        if (!(Test-Path -LiteralPath $store)) { throw "Keystore missing. Restore android/private/vision from your secure backup." }
        return [Convert]::ToBase64String($unsealed)
    }
    if (Test-Path -LiteralPath $store) { throw "Keystore password file missing. Restore the matching password.dpapi." }
    $random = [byte[]]::new(36)
    [Security.Cryptography.RandomNumberGenerator]::Fill($random)
    $password = [Convert]::ToBase64String($random)
    $sealed = [Security.Cryptography.ProtectedData]::Protect($random, $null, $scope)
    [void](Invoke-MillnoteTool $keytool @("-genkeypair", "-keystore", $store, "-alias", "millnote",
        "-storetype", "PKCS12", "-keyalg", "RSA", "-keysize", "3072", "-validity", "10000",
        "-dname", "CN=Millnote Android", "-storepass:env", "MILLNOTE_SIGN_PASS",
        "-keypass:env", "MILLNOTE_SIGN_PASS", "-noprompt") $password)
    [IO.File]::WriteAllBytes($passPath, $sealed)
    return $password
}

Push-Location $repo
try { & "$repo\build.ps1" -BundleOnly } finally { Pop-Location }
$id = [Guid]::NewGuid().ToString("N")
$stage = Join-Path $out "work-$id"
foreach ($dir in @("assets","classes","dex")) { [void][IO.Directory]::CreateDirectory("$stage\$dir") }
try {
    # Only a replaceable, drawing-only relay pass is used here. Never supply a provider key.
    $access = $env:MILLNOTE_APP_ACCESS
    if (!$access -or $access -cnotmatch '\A[0-9a-fA-F]{64}\z') {
        throw "Set MILLNOTE_APP_ACCESS to the 64-character hexadecimal Millnote relay pass."
    }
    $generated = 'package com.millnote.vision; final class RelayAccess { static final String PASS = "' + $access + '"; }'
    [IO.File]::WriteAllText("$stage\RelayAccess.java", $generated, [Text.Encoding]::ASCII)
    Copy-Item -LiteralPath "$repo\bundle.html" -Destination "$stage\assets\index.html"
    $html = [IO.File]::ReadAllText("$stage\assets\index.html")
    if ($html -match '@@[\w.-]+@@' -or !$html.Contains("MillnoteNative") -or !$html.Contains("millnoteReceive")) {
        throw "Missing bundle assets or Android bridge."
    }
    [void](Invoke-MillnoteTool $aapt @("compile","--dir","$root\res","-o","resources.zip"))
    [void](Invoke-MillnoteTool $aapt @("link","--manifest","$root\AndroidManifest.xml","-I",$platform,
        "-A","assets","-o","unsigned.apk","resources.zip"))
    [void](Invoke-MillnoteTool "$bin\javac.exe" @("-encoding","UTF-8","-source","8","-target","8","-g:none",
        "-classpath",$platform,"-d","classes","$root\MainActivity.java","$root\Vision.java","RelayAccess.java"))
    [void](Invoke-MillnoteTool "$bin\jar.exe" @("--create","--file","program.jar","-C","classes","."))
    [void](Invoke-MillnoteTool $java @("-cp","$tools\lib\d8.jar","com.android.tools.r8.D8","--release",
        "--min-api","26","--lib",$platform,"--output","dex","program.jar"))
    $archive = [IO.Compression.ZipFile]::Open("$stage\unsigned.apk",[IO.Compression.ZipArchiveMode]::Update)
    try {
        [void][IO.Compression.ZipFileExtensions]::CreateEntryFromFile($archive,"$stage\dex\classes.dex","classes.dex")
    } finally { $archive.Dispose() }
    [void](Invoke-MillnoteTool $align @("-f","4","unsigned.apk","aligned.apk"))
    $password = Get-MillnoteSigningPass
    try {
        [void](Invoke-MillnoteTool $java @("-jar",$signer,"sign","--ks",$store,"--ks-type","PKCS12","--ks-key-alias","millnote",
            "--ks-pass","env:MILLNOTE_SIGN_PASS","--key-pass","env:MILLNOTE_SIGN_PASS",
            "--v2-signing-enabled","true","--v3-signing-enabled","true","--v4-signing-enabled","false",
            "--out","signed.apk","aligned.apk") $password)
    } finally { $password = $null }
    $validation = Invoke-MillnoteTool $java @("-jar",$signer,"verify","--verbose","--print-certs","signed.apk")
    if ($validation -notmatch 'Verified using v2 scheme[^\r\n]*true' -or
        $validation -notmatch 'Verified using v3 scheme[^\r\n]*true') { throw "Invalid APK signature." }
    [void](Invoke-MillnoteTool $align @("-c","4","signed.apk"))
    $info = Invoke-MillnoteTool $aapt @("dump","badging","signed.apk")
    if ($info -notmatch "(?m)^(min)?sdkVersion:'26'") { throw "APK requires the wrong Android version." }
    foreach ($text in @("package: name='com.millnote.vision'", "versionCode='16'", "versionName='1.6'",
        "targetSdkVersion:'35'", "launchable-activity: name='com.millnote.vision.MainActivity'",
        "uses-permission: name='android.permission.INTERNET'")) {
        if (!$info.Contains($text)) { throw "APK manifest check failed for $text" }
    }
    $archive = [IO.Compression.ZipFile]::OpenRead("$stage\signed.apk")
    try {
        foreach ($name in @("assets/index.html","AndroidManifest.xml","resources.arsc","classes.dex")) {
            if (!$archive.GetEntry($name)) { throw "Missing APK entry $name" }
        }
        foreach ($entry in $archive.Entries) {
            if ($entry.FullName -match '(^|/)private/|\.(jks|p12|dpapi|keystore)$') { throw "Private file in APK." }
        }
    } finally { $archive.Dispose() }
    Copy-Item -LiteralPath "$stage\signed.apk" -Destination $target -Force
    Write-Output "Verified APK signatures v2/v3, alignment, package, launch activity and WebView assets."
    Get-FileHash -Algorithm SHA256 -LiteralPath $target | Format-List Path,Hash
} finally {
    $resolved = (Resolve-Path -LiteralPath $stage).Path
    $expected = Join-Path (Resolve-Path -LiteralPath $out).Path "work-$id"
    if ($resolved -eq $expected) { Remove-Item -LiteralPath $resolved -Recurse -Force }
}
