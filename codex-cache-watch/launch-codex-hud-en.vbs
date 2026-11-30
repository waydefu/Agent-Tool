Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
' node.exe falls back to PATH if not in the default location
node = "C:\Program Files\nodejs\node.exe"
If fso.FileExists(node) Then node = """" & node & """" Else node = "node.exe"
sh.Run node & " """ & dir & "\launch-codex-hud.js"" --lang=en", 0, False
