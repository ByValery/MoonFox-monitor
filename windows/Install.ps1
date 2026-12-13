param([switch]$Service,[switch]$AutoStart,[switch]$Remove)
$ErrorActionPreference='Stop'
$source=Split-Path $PSScriptRoot -Parent
$target=if($Service){Join-Path $env:ProgramFiles 'MoonFox Monitor'}else{Join-Path $env:LOCALAPPDATA 'MoonFox Monitor'}
$exe=Join-Path $target 'MoonFox.exe'
$startup=Join-Path ([Environment]::GetFolderPath('Startup')) 'MoonFox Monitor.lnk'
$desktop=Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) 'MoonFox Monitor.lnk'
$serviceName='MoonFoxMonitor'
if($Service -and !([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole('Administrator')){
    throw 'Service installation requires Administrator'
}
if($Remove){
    if($Service -and (Get-Service $serviceName -ErrorAction SilentlyContinue)){
        Stop-Service $serviceName
        sc.exe delete $serviceName
    }
    foreach($path in @($startup,$desktop)){
        if(Test-Path -LiteralPath $path){Remove-Item -LiteralPath $path}
    }
    Write-Output "Registration removed. Files retained in $target"
    return
}
if(!(Test-Path -LiteralPath (Join-Path $source 'runtime\python\python.exe'))){
    throw 'Windows service and tray require runtime\python\python.exe. For system Python use RUN.cmd.'
}
if(Get-Service $serviceName -ErrorAction SilentlyContinue){throw 'Remove the existing service registration before reinstalling'}
if($source -eq $target){throw 'Run the installer from a separate source folder'}
New-Item -ItemType Directory -Force -Path $target | Out-Null
foreach($file in @('js','css','assets','runtime','moonfox_server.py','index.html','RUN.cmd')){
    Copy-Item -LiteralPath (Join-Path $source $file) -Destination $target -Recurse -Force
}
$data=Join-Path $target 'data'
New-Item -ItemType Directory -Force -Path $data | Out-Null
& "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:winexe /codepage:65001 /reference:System.ServiceProcess.dll /out:$exe (Join-Path $PSScriptRoot 'MoonFox.cs')
if($LASTEXITCODE){throw 'Build failed'}
if($Service){
    icacls.exe $data /inheritance:r /grant:r '*S-1-5-19:(OI)(CI)M' '*S-1-5-32-544:(OI)(CI)F' '*S-1-5-18:(OI)(CI)F' | Out-Null
    if($LASTEXITCODE){throw 'Data permissions failed'}
    $portFile=Join-Path $data 'local-port.txt'
    if(!(Test-Path -LiteralPath $portFile)){New-Item -ItemType File -Path $portFile | Out-Null}
    icacls.exe $portFile /grant '*S-1-5-32-545:R' | Out-Null
    New-Service -Name $serviceName -BinaryPathName ('"'+$exe+'"') -StartupType Automatic -Credential ([pscredential]::new('NT AUTHORITY\LocalService',[securestring]::new())) | Out-Null
    sc.exe failure $serviceName reset= 86400 actions= restart/60000/restart/60000/restart/60000
    Start-Service $serviceName
}
$shell=New-Object -ComObject WScript.Shell
$link=$shell.CreateShortcut($desktop)
$link.TargetPath=$exe
$link.WorkingDirectory=$target
if($Service){$link.Arguments='--client'}else{$link.Arguments=''}
$link.Save()
if($AutoStart){Copy-Item -LiteralPath $desktop -Destination $startup -Force}
Write-Output "Installed in $target. Start using the desktop shortcut."
