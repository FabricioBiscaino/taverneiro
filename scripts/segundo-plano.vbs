Option Explicit
Dim shell, files, nodePath, rootPath, command, result
If WScript.Arguments.Count <> 2 Then WScript.Quit 2
Set shell = CreateObject("WScript.Shell")
Set files = CreateObject("Scripting.FileSystemObject")
nodePath = WScript.Arguments(0)
rootPath = WScript.Arguments(1)
If Not files.FileExists(nodePath) Then WScript.Quit 3
If Not files.FileExists(rootPath & "\scripts\segundo-plano.js") Then WScript.Quit 4
shell.CurrentDirectory = rootPath
command = Chr(34) & nodePath & Chr(34) & " " & Chr(34) & rootPath & "\scripts\segundo-plano.js" & Chr(34)
' Zero oculta a janela. Esperar preserva o acompanhamento pelo Agendador.
result = shell.Run(command, 0, True)
WScript.Quit result
