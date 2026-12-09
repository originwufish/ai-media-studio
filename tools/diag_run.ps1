$backendLog = "D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\tools\backend.log"
$outFile = "D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\tools\diag.out"
$errFile = "D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\tools\diag.err"
Remove-Item $outFile, $errFile -ErrorAction SilentlyContinue
& "C:\Users\28572\AppData\Local\Python\pythoncore-3.14-64\python.exe" "D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\tools\diag_video.py" *> $outFile
"exit: $LASTEXITCODE"
"===== diag out ====="
Get-Content $outFile -ErrorAction SilentlyContinue
"===== diag err ====="
Get-Content $errFile -ErrorAction SilentlyContinue
"===== backend log tail ====="
Get-Content $backendLog -Tail 60 -ErrorAction SilentlyContinue
"===== backend stderr tail ====="
Get-Content "$backendLog.err" -Tail 60 -ErrorAction SilentlyContinue
"===== output files ====="
Get-ChildItem "D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\backend\output\vid_*" | Sort-Object LastWriteTime -Descending | Select-Object -First 3 Name, Length, LastWriteTime | Format-Table -AutoSize
