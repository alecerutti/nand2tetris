# Rebuilds ..\HDL-Viewer.exe from HdlViewer.cs. Only needed after changing the launcher:
# the exe is already in the repository.
# Uses the C# compiler that ships with Windows (.NET Framework 4), nothing to install.
# Usage:  .\build.ps1
$ErrorActionPreference = 'Stop'

$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'csc.exe (.NET Framework 4) not found.' }

$ico = Join-Path $PSScriptRoot 'hdl-viewer.ico'
if (-not (Test-Path $ico)) { & (Join-Path $PSScriptRoot 'make-icon.ps1') }

$out = Join-Path $PSScriptRoot '..\HDL-Viewer.exe'
& $csc /nologo /target:winexe /optimize+ /codepage:65001 /platform:anycpu `
    "/out:$out" "/win32icon:$ico" "/win32manifest:$(Join-Path $PSScriptRoot 'app.manifest')" `
    "/resource:$ico,HdlViewer.ico" `
    /r:System.Windows.Forms.dll /r:System.Drawing.dll `
    (Join-Path $PSScriptRoot 'HdlViewer.cs')
if ($LASTEXITCODE -ne 0) { throw "Build failed (exit code $LASTEXITCODE)" }
Write-Host "Built: $((Resolve-Path $out).Path)"
