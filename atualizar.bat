@echo off
cd /d "%~dp0"
python generate_finances.py --check --open
if errorlevel 1 (
  echo.
  echo Caso nao tenha Python instalado, basta abrir o arquivo HTML direto no navegador
  echo e clicar no botao [ABRIR PASTA WURM] no topo da pagina!
  pause
)
