@echo off
chcp 65001 > nul
cd /d "%~dp0"
echo ========================================================
echo   Iniciando Sistema de Matrícula Accesible UTP
echo ========================================================
echo.
echo Abriendo en el navegador: http://localhost:3000 ...
echo.

start "" "http://localhost:3000"

where node >nul 2>nul
if %errorlevel% equ 0 (
    node server.js
) else (
    where python >nul 2>nul
    if %errorlevel% equ 0 (
        python -m http.server 3000
    ) else (
        echo [ERROR] No se encontro Node.js ni Python para levantar el servidor local.
        pause
    )
)
