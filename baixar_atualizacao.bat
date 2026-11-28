@echo off
setlocal
cd /d "%~dp0"

echo ===================================================================
echo WURM FINANCIAL TERMINAL - ATUALIZADOR OFICIAL (SOMENTE DOWNLOAD)
echo Repositorio: https://github.com/Jotasiete7/wurm-financial-terminal
echo Privacidade: Apenas baixa a ultima versao publica do GitHub.
echo              Seus dados locais (config/anotacoes) sao preservados.
echo ===================================================================
echo.

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ErrorActionPreference = 'Stop';" ^
  "$url = 'https://github.com/Jotasiete7/wurm-financial-terminal/archive/refs/heads/main.zip';" ^
  "$tmpZip = Join-Path $env:TEMP 'wft_latest_update.zip';" ^
  "$tmpDir = Join-Path $env:TEMP 'wft_latest_extract';" ^
  "Write-Host 'Baixando ultima versao do GitHub...';" ^
  "Invoke-WebRequest -Uri $url -OutFile $tmpZip -UseBasicParsing;" ^
  "if (Test-Path $tmpDir) { Remove-Item -Recurse -Force $tmpDir };" ^
  "Expand-Archive -Path $tmpZip -DestinationPath $tmpDir -Force;" ^
  "$src = Join-Path $tmpDir 'wurm-financial-terminal-main';" ^
  "if (-not (Test-Path $src)) { $src = $tmpDir };" ^
  "Copy-Item -Path (Join-Path $src '*') -Destination (Get-Location) -Recurse -Force;" ^
  "Remove-Item -Force $tmpZip -ErrorAction SilentlyContinue;" ^
  "Remove-Item -Recurse -Force $tmpDir -ErrorAction SilentlyContinue;" ^
  "Write-Host 'Arquivos atualizados com sucesso!' -ForegroundColor Green;"

if errorlevel 1 (
  echo.
  echo [AVISO] Nao foi possivel baixar automaticamente (verifique sua internet).
  echo Voce tambem pode baixar manualmente em:
  echo https://github.com/Jotasiete7/wurm-financial-terminal
  pause
  exit /b 1
)

if exist "config.json" (
  where python >nul 2>nul
  if not errorlevel 1 (
    echo.
    echo Atualizando seu relatorio local com Python...
    python generate_finances.py --no-pack --open
    exit /b 0
  )
)

if exist "Wurm_Financial_Terminal.html" (
  echo.
  echo Abrindo Wurm_Financial_Terminal.html atualizado...
  start "" "Wurm_Financial_Terminal.html"
)
echo.
pause
