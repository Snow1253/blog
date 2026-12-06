param(
  [ValidateSet('open', 'publish')]
  [string]$Action = 'open'
)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$Root = Split-Path -Parent $PSScriptRoot
Set-Location $Root

function Test-LocalHostPort {
  param([int]$Port)
  foreach ($addr in @([System.Net.IPAddress]::Loopback, [System.Net.IPAddress]::IPv6Loopback)) {
    $client = New-Object System.Net.Sockets.TcpClient($addr.AddressFamily)
    try {
      $iar = $client.BeginConnect($addr, $Port, $null, $null)
      $ok = $iar.AsyncWaitHandle.WaitOne(200, $false)
      if ($ok -and $client.Connected) {
        $client.EndConnect($iar)
        return $true
      }
    } catch {
      # try next address family
    } finally {
      $client.Dispose()
    }
  }
  return $false
}

if ($Action -eq 'open') {
  $url = 'http://localhost:4321/admin'
  if (-not (Test-LocalHostPort -Port 4321)) {
    Write-Host '[1/2] 正在启动本地博客开发服务器，请稍候...' -ForegroundColor Cyan
    $cmdArgs = '/k title SnowRain 博客本地服务（使用期间请勿关闭） && cd /d "' + $Root + '" && npm run dev'
    Start-Process -FilePath 'cmd.exe' -ArgumentList $cmdArgs -WindowStyle Minimized | Out-Null

    $ready = $false
    for ($i = 0; $i -lt 90; $i++) {
      Start-Sleep -Milliseconds 500
      if (Test-LocalHostPort -Port 4321) {
        $ready = $true
        break
      }
    }
    if (-not $ready) {
      Write-Host '本地服务器启动超时，请检查弹出窗口中的报错信息。' -ForegroundColor Red
      exit 1
    }
  } else {
    Write-Host '[1/2] 检测到本地服务已在运行，直接打开控制台...' -ForegroundColor Green
  }

  Write-Host "[2/2] 正在打开控制台：$url" -ForegroundColor Green
  Start-Process $url
  exit 0
}

if ($Action -eq 'publish') {
  Write-Host '=== SnowRain 博客一键发布到云端 ===' -ForegroundColor Cyan
  Write-Host '[1/3] 正在检查静态构建 (npm run build)...' -ForegroundColor Yellow
  $env:ASTRO_TELEMETRY_DISABLED = '1'
  & npm run build
  if ($LASTEXITCODE -ne 0) {
    Write-Host '构建失败，已中止上传。请先检查文章或配置报错。' -ForegroundColor Red
    exit 1
  }

  Write-Host '[2/3] 正在检查并打包本地修改...' -ForegroundColor Yellow
  $status = (& git status --porcelain) | Out-String
  if ($status.Trim()) {
    & git add -A
    if ($LASTEXITCODE -ne 0) { exit 1 }
    $stamp = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    & git commit -m "update: $stamp"
    if ($LASTEXITCODE -ne 0) { exit 1 }
  } else {
    Write-Host '没有新的本地修改需要提交，检查是否有待推送提交...' -ForegroundColor DarkGray
  }

  $ahead = 0
  try {
    $ahead = [int]((& git rev-list --count '@{u}..HEAD').Trim())
  } catch {
    $ahead = 1
  }

  if ($ahead -eq 0 -and -not $status.Trim()) {
    Write-Host '云端已是最新版本，无需重复上传！' -ForegroundColor Green
    exit 0
  }

  Write-Host '[3/3] 正在推送到 GitHub（Cloudflare Pages 将自动更新线上站）...' -ForegroundColor Yellow
  & git -c http.version=HTTP/1.1 push origin main
  if ($LASTEXITCODE -ne 0) {
    Write-Host '推送失败，请检查网络或代理设置后重试。' -ForegroundColor Red
    exit 1
  }

  Write-Host ''
  Write-Host '发布成功！约 1 分钟后即可访问最新网站：https://snowrain.pages.dev/' -ForegroundColor Green
  exit 0
}
