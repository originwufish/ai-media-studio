# 一键把前端发布到 GitHub Pages（gh-pages 分支）
#
# 用法（在仓库根目录）：
#   .\deploy-pages.ps1                                  # 纯静态演示（apiBase 为空）
#   .\deploy-pages.ps1 -ApiBase https://abc.example.com # 指向公网后端
#
# 可选参数：
#   -Token    GitHub Personal Access Token（默认读环境变量 GITHUB_TOKEN）
#   -NodeDir  指定 node 所在目录（默认用 PATH 里的 node）
#   -Repo     仓库全名（默认 originwufish/ai-media-studio）
#
# 只做三件事：构建到 frontend/dist-pages → 写 runtime-config.js → 强推 gh-pages。
# 本地 frontend/dist 不受影响（AMS_OUTDIR 把两个产物目录分开了）。

[CmdletBinding()]
param(
  [string]$ApiBase = "",
  [string]$Token   = $env:GITHUB_TOKEN,
  [string]$NodeDir = "",
  [string]$Repo    = "originwufish/ai-media-studio"
)

$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$fe   = Join-Path $root "frontend"
$git  = "C:\Program Files\Git\cmd\git.exe"
if (-not (Test-Path $git)) { $git = "git" }

if (-not $Token) { throw "缺少 Token：请传 -Token 或设置环境变量 GITHUB_TOKEN" }

# ── 0. 导出静态配置（Workflow 清单 + 节点映射，无后端时设置页也要能显示）──
$pyCandidates = @(
  "C:\Users\28572\AppData\Local\Python\pythoncore-3.14-64\python.exe",
  (Join-Path $root ".venv\Scripts\python.exe"),
  "python"
)
$py = $pyCandidates | Where-Object { $_ -eq "python" -or (Test-Path $_) } | Select-Object -First 1
try {
  & $py (Join-Path $root "scripts\gen-static-settings.py")
  if ($LASTEXITCODE -ne 0) { Write-Warning "静态配置导出失败（exit $LASTEXITCODE），Pages 设置页可能缺 workflow 清单" }
} catch { Write-Warning "静态配置导出跳过：$_" }

# ── 1. 构建 ────────────────────────────────────────────────
Push-Location $fe
try {
  $env:VITE_BASE  = "/ai-media-studio/"
  $env:AMS_PAGES  = "1"
  $env:AMS_OUTDIR = "dist-pages"
  if ($NodeDir) {
    $node = Join-Path $NodeDir "node.exe"
    $npm  = Join-Path $NodeDir "node_modules\npm\bin\npm-cli.js"
    & $node $npm run build
  } else {
    npm run build
  }
  if ($LASTEXITCODE -ne 0) { throw "构建失败（exit $LASTEXITCODE）" }
} finally {
  Remove-Item Env:VITE_BASE, Env:AMS_PAGES, Env:AMS_OUTDIR -ErrorAction SilentlyContinue
  Pop-Location
}

# ── 2. 写运行时配置 ────────────────────────────────────────
$api = $ApiBase.TrimEnd("/")
$cfg = @"
window.__AMS__ = {
  apiBase: "$api",
  assetBase: "/ai-media-studio/static/",
  mediaBase: "$(if ($api) { "$api/output/" } else { "/ai-media-studio/static/" })",
  hideSettings: false,
  staticDemo: $(if ($api) { "false" } else { "true" })
};
"@
Set-Content -Path (Join-Path $fe "dist-pages\runtime-config.js") -Value $cfg -Encoding UTF8
Write-Host "runtime-config.js -> apiBase='$api'"

# ── 3. 推到 gh-pages ──────────────────────────────────────
$stage = Join-Path $env:TEMP "ams-pages"
if (Test-Path $stage) { Remove-Item $stage -Recurse -Force }
New-Item -ItemType Directory -Path $stage | Out-Null
Copy-Item (Join-Path $fe "dist-pages\*") $stage -Recurse -Force
# Pages 不跑 Jekyll：避免下划线开头的文件被忽略
New-Item -ItemType File -Path (Join-Path $stage ".nojekyll") -Force | Out-Null

Push-Location $stage
try {
  & $git init -q
  & $git checkout -q -b gh-pages
  & $git add -A
  & $git -c user.name=originwufish -c user.email=97501790+originwufish@users.noreply.github.com commit -q -m "deploy: pages $(Get-Date -Format 'yyyy-MM-dd HH:mm')"
  # schannel 与本机代理会让 push 握手失败，这里显式绕开
  & $git -c http.proxy= -c credential.helper= -c http.sslBackend=openssl -c http.version=HTTP/1.1 `
     push -f "https://x-access-token:$Token@github.com/$Repo.git" gh-pages
  if ($LASTEXITCODE -ne 0) { throw "推送失败（exit $LASTEXITCODE）" }
} finally {
  Pop-Location
}

Write-Host "已发布：https://originwufish.github.io/ai-media-studio/ （Pages 构建通常需要 30~60 秒）"
