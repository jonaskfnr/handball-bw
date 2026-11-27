# Legt Verknüpfungen „Handball BW“ auf dem Desktop und im Startmenü an.
#   .\install-shortcuts.ps1             → Desktop + Startmenü
#   .\install-shortcuts.ps1 -Autostart  → zusätzlich: Server bei jeder Windows-Anmeldung unsichtbar starten
# Entfernen: die Verknüpfungen löschen (Autostart: Win+R → shell:startup → „Handball BW Server“).
param([switch]$Autostart)
$dir = Split-Path -Parent $MyInvocation.MyCommand.Path
$shell = New-Object -ComObject WScript.Shell

function New-Link($file, $arguments, $description) {
  $lnk = $shell.CreateShortcut($file)
  $lnk.TargetPath = "$env:SystemRoot\System32\wscript.exe"
  $lnk.Arguments = $arguments
  $lnk.WorkingDirectory = $dir
  $lnk.IconLocation = "$dir\handball.ico,0"
  $lnk.Description = $description
  $lnk.Save()
  Write-Output "Angelegt: $file"
}

$vbs = "`"$dir\HandballBW.vbs`""
New-Link (Join-Path ([Environment]::GetFolderPath('Desktop')) 'Handball BW.lnk') $vbs 'Ergebnisse und Statistiken'
New-Link (Join-Path ([Environment]::GetFolderPath('Programs')) 'Handball BW.lnk') $vbs 'Ergebnisse und Statistiken'
if ($Autostart) {
  New-Link (Join-Path ([Environment]::GetFolderPath('Startup')) 'Handball BW Server.lnk') "$vbs /server" 'Startet den Handball-BW-Server im Hintergrund'
}
