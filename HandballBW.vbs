' Handball BW starten: Server (falls noetig) unsichtbar starten, dann die App
' als eigenes Chrome-Fenster oeffnen. Der Server laeuft im Hintergrund weiter,
' aktualisiert die Daten automatisch und ist im Heimnetz fuers Handy erreichbar.
Option Explicit
Const PROFILE = "Profile 1"   ' Chrome-Profil "Jonas"
Dim sh, fso, dir, url, i, chrome
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://localhost:4400"

If Not ServerUp() Then
  sh.CurrentDirectory = dir
  sh.Run "node serve.mjs --lan", 0, False
  For i = 1 To 80
    WScript.Sleep 100
    If ServerUp() Then Exit For
  Next
  If Not ServerUp() Then
    MsgBox "Der Handball-BW-Server startet nicht. Ist Node.js installiert?", 16, "Handball BW"
    WScript.Quit 1
  End If
End If

' Nur Server starten (fuer den Autostart), kein Fenster
If WScript.Arguments.Count > 0 Then
  If LCase(WScript.Arguments(0)) = "/server" Then WScript.Quit 0
End If

chrome = FindChrome()
If chrome = "" Then
  sh.Run url, 1, False
Else
  sh.Run """" & chrome & """ --profile-directory=""" & PROFILE & """ --app=" & url, 1, False
End If

Function ServerUp()
  Dim http
  On Error Resume Next
  Set http = CreateObject("MSXML2.ServerXMLHTTP")
  http.setTimeouts 500, 500, 500, 500
  http.open "GET", url & "/api/status", False
  http.send
  ServerUp = (Err.Number = 0 And http.status = 200)
  On Error GoTo 0
End Function

Function FindChrome()
  Dim p
  FindChrome = ""
  On Error Resume Next
  p = sh.RegRead("HKLM\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe\")
  If p = "" Then p = sh.RegRead("HKCU\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\chrome.exe\")
  On Error GoTo 0
  If p <> "" Then
    If fso.FileExists(p) Then FindChrome = p : Exit Function
  End If
  For Each p In Array( _
      sh.ExpandEnvironmentStrings("%ProgramFiles%\Google\Chrome\Application\chrome.exe"), _
      sh.ExpandEnvironmentStrings("%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"), _
      sh.ExpandEnvironmentStrings("%LocalAppData%\Google\Chrome\Application\chrome.exe"))
    If fso.FileExists(p) Then FindChrome = p : Exit Function
  Next
End Function
