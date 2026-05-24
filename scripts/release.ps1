# 一键发布：数据库迁移 → 清理缓存 → 构建 → 启动 OCR + Next + Nginx → 冒烟测试
# 用法: powershell -ExecutionPolicy Bypass -File scripts\release.ps1
# 或:   npm run release

param(
    [switch]$SkipBuild,
    [switch]$SkipStart,
    [switch]$SkipSmoke,
    [switch]$NoCacheClean
)

$ErrorActionPreference = "Stop"
$ProjectRoot = Split-Path -Parent $PSScriptRoot
Set-Location $ProjectRoot

function Write-Step($msg) {
    Write-Host ""
    Write-Host "==> $msg" -ForegroundColor Cyan
}

function Stop-Port($port) {
    Get-NetTCPConnection -LocalPort $port -ErrorAction SilentlyContinue |
        Select-Object -ExpandProperty OwningProcess -Unique |
        ForEach-Object {
            if ($_ -and $_ -ne 0) {
                Stop-Process -Id $_ -Force -ErrorAction SilentlyContinue
                Write-Host "    已释放端口 $port (PID $_)"
            }
        }
}

Write-Step "1/6 数据库迁移"
node scripts/migrate.mjs
if ($LASTEXITCODE -ne 0) { throw "数据库迁移失败" }

if (-not $NoCacheClean) {
    Write-Step "2/6 清理构建缓存"
    if (Test-Path ".next") { Remove-Item -Recurse -Force ".next" }
    if (Test-Path "node_modules\.cache") { Remove-Item -Recurse -Force "node_modules\.cache" }
} else {
    Write-Step "2/6 跳过清理缓存"
}

if (-not $SkipBuild) {
    Write-Step "3/6 生产构建 npm run build"
    npm run build
    if ($LASTEXITCODE -ne 0) { throw "npm run build 失败" }
} else {
    Write-Step "3/6 跳过构建"
}

if (-not $SkipStart) {
    Write-Step "4/6 释放旧端口并启动服务"
    Stop-Port 8000
    Stop-Port 3000

    Start-Process cmd.exe -ArgumentList '/k', "cd /d `"$ProjectRoot`" && title Paddle-OCR && npm run ocr:serve"
    Start-Sleep -Seconds 2
    Start-Process cmd.exe -ArgumentList '/k', "cd /d `"$ProjectRoot`" && title Voiceila-Web && npx next start -H 0.0.0.0 -p 3000"

    if (Test-Path "C:\nginx\nginx.exe") {
        Set-Location "C:\nginx"
        & .\nginx.exe -s reload 2>$null
        if ($LASTEXITCODE -ne 0) { Start-Process "C:\nginx\nginx.exe" }
        Set-Location $ProjectRoot
        Write-Host "    Nginx 已启动/重载"
    } else {
        Write-Host "    未找到 C:\nginx\nginx.exe，跳过 Nginx" -ForegroundColor Yellow
    }
} else {
    Write-Step "4/6 跳过启动（假定服务已在运行）"
}

if (-not $SkipSmoke) {
    Write-Step "5/6 等待服务就绪并冒烟测试"
    Start-Sleep -Seconds 8
    node scripts/smoke-test.mjs
    if ($LASTEXITCODE -ne 0) { throw "冒烟测试未通过" }
} else {
    Write-Step "5/6 跳过冒烟测试"
}

Write-Step "6/6 完成"
Write-Host ""
Write-Host "========================================" -ForegroundColor Green
Write-Host " 发布完成" -ForegroundColor Green
Write-Host " 进销存: http://127.0.0.1:3000" -ForegroundColor Green
Write-Host " 超管:   http://127.0.0.1:3000/admin/login" -ForegroundColor Green
Write-Host " OCR:    http://127.0.0.1:8000/health" -ForegroundColor Green
Write-Host "========================================" -ForegroundColor Green
