@echo off
cd /d "%~dp0"
chcp 65001 >nul
echo 仅在可信局域网使用。此模式通过 HTTP 提供白板，网络内能访问服务的人可创建房间，持有房间链接的人可编辑。
echo 请勿在公共 Wi-Fi 下运行。关闭此窗口停止服务。
node serve.mjs --tablet --open
if errorlevel 1 pause
