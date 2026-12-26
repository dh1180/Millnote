param([switch]$BundleOnly, [switch]$Test, [string]$Sdk = "")
$ErrorActionPreference="Stop"
Set-Location $PSScriptRoot
function Read-Source([string]$name){return [IO.File]::ReadAllText((Join-Path $PSScriptRoot $name),[Text.Encoding]::UTF8)}
$html=Read-Source "index.html"
foreach($n in "drawing.png","block.png"){
    $html=$html.Replace("@@$n@@",[Convert]::ToBase64String([IO.File]::ReadAllBytes((Join-Path $PSScriptRoot $n))))
}
foreach($src in 'process.js','process.css','shaft.svg','styles.css','batch.css','mobile.css','batch.js','import.js','dwg.js','import.css','pricing.js','extract.js','zoom.js','app.js','diagram.svg'){
    $html=$html.Replace("@@$src@@",(Read-Source $src))
}
if($html -match '@@[a-zA-Z0-9_.-]+@@'){throw 'Unresolved bundle placeholder'}
[IO.File]::WriteAllText((Join-Path $PSScriptRoot 'bundle.html'),$html,[Text.Encoding]::UTF8)
if($BundleOnly){return}
# The test profile uses a nonfunctional pass and mocks analysis locally.
$access=if($Test){'0' * 64}else{$env:MILLNOTE_APP_ACCESS}
if(!$access -or $access -notmatch '\A[0-9a-fA-F]{64}\z'){
    throw 'Set MILLNOTE_APP_ACCESS to the 64-character hexadecimal Millnote relay pass.'
}
if(-not $Sdk){
    $Sdk=Join-Path $env:USERPROFILE ".nuget\packages\microsoft.web.webview2\1.0.2903.40"
    if(!(Test-Path "$Sdk\lib\net462\Microsoft.Web.WebView2.Core.dll") -and !(Test-Path "$Sdk\lib\net45\Microsoft.Web.WebView2.Core.dll")){
        $Sdk="C:\Program Files\Microsoft Visual Studio\18\Community\Common7\IDE\CommonExtensions\Microsoft\ModelBuilder"
    }
}
$core=$Sdk
if(Test-Path "$Sdk\lib\net462\Microsoft.Web.WebView2.Core.dll"){$core=Join-Path $Sdk 'lib\net462'}
if(Test-Path "$Sdk\lib\net45\Microsoft.Web.WebView2.Core.dll"){$core=Join-Path $Sdk 'lib\net45'}
$out=if($Test){"preview"}else{"Millnote"}
[void](New-Item -ItemType Directory -Force -Path $out)
Copy-Item "$core\Microsoft.Web.WebView2.Core.dll","$core\Microsoft.Web.WebView2.WinForms.dll","$Sdk\runtimes\win-x64\native\WebView2Loader.dll" -Destination $out -Force
$meta=Get-ChildItem 'C:\Program Files (x86)\Windows Kits\10\UnionMetadata\10.*\Windows.winmd' | Sort-Object FullName -Descending | Select-Object -First 1
$rt=Get-ChildItem "$env:SystemRoot\Microsoft.NET\assembly\GAC_MSIL\System.Runtime.WindowsRuntime\*\System.Runtime.WindowsRuntime.dll" | Select-Object -First 1
$refs=@('/r:System.dll','/r:System.Core.dll','/r:System.Security.dll','/r:System.Drawing.dll','/r:System.Windows.Forms.dll','/r:System.Runtime.dll','/r:System.Net.Http.dll','/r:System.Web.Extensions.dll',"/r:$($rt.FullName)","/r:$($meta.FullName)","/r:$out\Microsoft.Web.WebView2.Core.dll","/r:$out\Microsoft.Web.WebView2.WinForms.dll")
if($Test){$refs+=@('/define:TEST','/resource:smoke.js,test.js')}
if(Test-Path 'mark.ico'){$refs+='/win32icon:mark.ico'}
$accessFile=[IO.Path]::GetTempFileName()
try{
    [IO.File]::WriteAllText($accessFile,$access,[Text.Encoding]::ASCII)
    $refs+="/resource:$accessFile,app-access"
    & "$env:SystemRoot\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /codepage:65001 /target:winexe /platform:x64 /optimize+ "/out:$out\Millnote.exe" /resource:bundle.html,app.html @refs Millnote.cs Router.cs RouterProbe.cs Ocr.cs PdfImport.cs
    if($LASTEXITCODE -ne 0){throw 'Build error'}
}finally{
    Remove-Item -LiteralPath $accessFile -Force -ErrorAction SilentlyContinue
}
if($Test){
    [void](New-Item -ItemType Directory -Force "$out\test-data")
    # Exercise the paid v1.3 preference in the isolated smoke-test profile.
    Set-Content -LiteralPath "$out\test-data\model-choice.txt" -Value 'google/gemini-4-neon' -Encoding Ascii
    Copy-Item drawing.png "$out\test-data\ref.png"
    Copy-Item ocrtest\test0.png "$out\test-data\demo.png"
    if(Test-Path "$out\test-data\result.txt"){Remove-Item -LiteralPath "$out\test-data\result.txt"}
    $r=Start-Process -FilePath "$out\Millnote.exe" -WindowStyle Hidden -PassThru
    if(-not $r.WaitForExit(150000)){throw 'Timeout'}
    $result=Get-Content "$out\test-data\result.txt" -Encoding UTF8
    $result
    if($result.Count -lt 63 -or $result[-1] -ne 'PASS no pricing invalid' -or ($result | Where-Object {$_ -notmatch "^PASS " -and $_.Trim()})){throw 'Integration tests failed'}
}
