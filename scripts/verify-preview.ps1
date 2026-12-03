# Запуск production-сборки и проверка приложения в реальном браузере (Chrome).
#
# Использование:
#   pwsh -NoProfile -File scripts/verify-preview.ps1 -Node <путь к node.exe> -Url http://127.0.0.1:4173/
#
# Скрипт поднимает `vite preview`, ждёт открытия порта, запускает scripts/verify-app.mjs
# (DevTools Protocol: загрузка Pyodide/NumPy/SciPy, моделирование, контрольные точки,
# перезагрузка вложенного URL, IndexedDB) и гарантированно останавливает preview.

param(
    [Parameter(Mandatory = $true)][string]$Node,
    [string]$Port = '4173',
    [string]$Url = 'http://127.0.0.1:4173/',
    [int]$StartupSeconds = 90
)

$ErrorActionPreference = 'Stop'
Set-Location (Split-Path -Parent $PSScriptRoot)

$outLog = Join-Path ([System.IO.Path]::GetTempPath()) 'sem-preview.out.log'
$errLog = Join-Path ([System.IO.Path]::GetTempPath()) 'sem-preview.err.log'

Write-Output "Запуск vite preview на порту $Port ..."
$preview = Start-Process -FilePath $Node `
    -ArgumentList 'node_modules/vite/bin/vite.js', 'preview', '--port', $Port, '--strictPort' `
    -PassThru -RedirectStandardOutput $outLog -RedirectStandardError $errLog

try {
    $ready = $false
    $deadline = (Get-Date).AddSeconds($StartupSeconds)
    while ((Get-Date) -lt $deadline) {
        try {
            $client = New-Object System.Net.Sockets.TcpClient
            $client.Connect('127.0.0.1', [int]$Port)
            $client.Close()
            $ready = $true
            break
        }
        catch {
            Start-Sleep -Milliseconds 500
        }
    }
    if (-not $ready) {
        Write-Output 'PREVIEW_FAILED: порт не открылся'
        if (Test-Path $errLog) { Get-Content $errLog }
        exit 2
    }

    Write-Output "Порт открыт. Проверка приложения: $Url"
    & $Node 'scripts/verify-app.mjs' --url $Url --timeout 420000
    $verifyExit = $LASTEXITCODE
    Write-Output "VERIFY_EXIT=$verifyExit"
    exit $verifyExit
}
finally {
    if ($preview -and -not $preview.HasExited) {
        Stop-Process -Id $preview.Id -Force -ErrorAction SilentlyContinue
        Write-Output 'vite preview остановлен.'
    }
}
