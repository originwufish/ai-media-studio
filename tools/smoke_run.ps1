# 烟雾测试启动器 v2：Start-Process + 输出重定向到 wrapper 的 stdout
$py = "C:\Users\28572\AppData\Local\Python\pythoncore-3.14-64\python.exe"
$script = "D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\tools\smoke_video.py"
$outFile = "D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\tools\smoke_out.txt"
$errFile = "D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\tools\smoke_err.txt"
Remove-Item $outFile, $errFile -ErrorAction SilentlyContinue

$p = Start-Process -FilePath $py -ArgumentList "`"$script`"" -RedirectStandardOutput $outFile -RedirectStandardError $errFile -PassThru -NoNewWindow
"pid: $($p.Id)"

$deadline = (Get-Date).AddMinutes(16)
while ((Get-Date) -lt $deadline) {
    Start-Sleep -Seconds 20
    if (-not $p.HasExited -and (Test-Path $outFile)) {
        $c = Get-Content $outFile -Raw -ErrorAction SilentlyContinue
        if ($c -match "done in") { break }
    }
    if ($p.HasExited) { break }
}
"===== exit code: $($p.ExitCode) ====="
"===== out ====="
if (Test-Path $outFile) { Get-Content $outFile -ErrorAction SilentlyContinue }
"===== err ====="
if (Test-Path $errFile) { Get-Content $errFile -ErrorAction SilentlyContinue }
"===== output files ====="
Get-ChildItem "D:\01-开发服务\2026-11\githun项目精选\ai-media-studio\backend\output\smoke_*.mp4" -ErrorAction SilentlyContinue | Select-Object Name, Length, LastWriteTime
