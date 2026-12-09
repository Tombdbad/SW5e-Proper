# Builds SW5eDevKit.exe (with the C# compiler that ships with Windows) and puts a "SW5e Dev Kit" shortcut on the desktop.
# Safe to run again (after a pull, or if the shortcut was deleted). Usage: npm run devkit:install
#   or: powershell -ExecutionPolicy Bypass -File devkit\launcher\install.ps1
$ErrorActionPreference = 'Stop'
$here = $PSScriptRoot
$root = Split-Path -Parent (Split-Path -Parent $here)
$csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) { $csc = Join-Path $env:WINDIR 'Microsoft.NET\Framework\v4.0.30319\csc.exe' }
if (-not (Test-Path $csc)) { throw 'The C# compiler of .NET Framework 4 was not found.' }

# The icon: the game's 192 px PNG wrapped in an .ico (Windows reads PNG inside ICO)
$png = [IO.File]::ReadAllBytes((Join-Path $root 'client\public\icon-192.png'))
$ico = Join-Path $here 'SW5eDevKit.ico'
$ms = New-Object IO.MemoryStream
$w = New-Object IO.BinaryWriter($ms)
$w.Write([UInt16]0); $w.Write([UInt16]1); $w.Write([UInt16]1)          # header: reserved, type icon, one image
$w.Write([Byte]192); $w.Write([Byte]192); $w.Write([Byte]0); $w.Write([Byte]0) # 192 x 192, no palette
$w.Write([UInt16]1); $w.Write([UInt16]32); $w.Write([UInt32]$png.Length); $w.Write([UInt32]22)
$w.Write($png); $w.Flush()
[IO.File]::WriteAllBytes($ico, $ms.ToArray())

$exe = Join-Path $here 'SW5eDevKit.exe'
$running = Get-Process SW5eDevKit -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $exe }
if ($running) { throw 'The Dev Kit launcher is running; close the Dev Kit window first.' }
& $csc /nologo /target:winexe /optimize+ "/out:$exe" "/win32icon:$ico" /r:System.Windows.Forms.dll (Join-Path $here 'SW5eDevKit.cs')
if ($LASTEXITCODE -ne 0) { throw "The compiler failed ($LASTEXITCODE)" }

$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop 'SW5e Dev Kit.lnk'
$shell = New-Object -ComObject WScript.Shell
$s = $shell.CreateShortcut($lnk)
$s.TargetPath = $exe
$s.WorkingDirectory = $root
$s.IconLocation = "$exe,0"
$s.Description = 'SW5e Dev Kit: the workbench for the SW5e game (systems, assets, to-dos, Claude)'
$s.Save()
Write-Host "Built $exe"
Write-Host "Shortcut: $lnk"
