Set fso = CreateObject("Scripting.FileSystemObject")
Set sh = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
nodeExe = "node"
If fso.FileExists(dir & "\runtime\node.exe") Then
  nodeExe = """" & dir & "\runtime\node.exe"""
End If
On Error Resume Next
sh.Run nodeExe & " tools\serve.mjs", 0, False
If Err.Number <> 0 Then
  msg = "TavernCas could not start: node runtime not found." & vbCrLf & vbCrLf
  msg = msg & "This build should include runtime\node.exe next to this file." & vbCrLf
  msg = msg & "Log: " & dir & "\logs\serve.log"
  MsgBox msg, 16, "TavernCas"
End If
