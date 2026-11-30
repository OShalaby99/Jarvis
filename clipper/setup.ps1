# TheViralZone Clipper - one-time Windows setup.
# Right-click this file > "Run with PowerShell" (or run:  powershell -ExecutionPolicy Bypass -File setup.ps1)
$ErrorActionPreference = "Stop"
Set-Location $PSScriptRoot
function Step($t) { Write-Host "`n==> $t" -ForegroundColor Cyan }
function RefreshPath { $env:Path = [Environment]::GetEnvironmentVariable("Path","Machine") + ";" + [Environment]::GetEnvironmentVariable("Path","User") }

Step "Checking Python 3.12"
$py = Get-Command py -ErrorAction SilentlyContinue
if (-not $py -or -not (& py -3.12 --version 2>$null)) {
    winget install -e --id Python.Python.3.12 --accept-source-agreements --accept-package-agreements
    RefreshPath
}

Step "Checking FFmpeg"
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) {
    winget install -e --id Gyan.FFmpeg --accept-source-agreements --accept-package-agreements
    RefreshPath
}
if (-not (Get-Command ffmpeg -ErrorAction SilentlyContinue)) { Write-Host "FFmpeg installed: close this window and run setup.ps1 again." -ForegroundColor Yellow; exit 1 }

Step "Creating the Python environment"
if (-not (Test-Path .venv)) { py -3.12 -m venv .venv }
& .\.venv\Scripts\python.exe -m pip install --upgrade pip --quiet
& .\.venv\Scripts\python.exe -m pip install -r requirements.txt --quiet

Step "Installing NVIDIA libraries for fast transcription on the GTX 1050"
& .\.venv\Scripts\python.exe -m pip install "nvidia-cublas-cu12" "nvidia-cudnn-cu12==9.*" --quiet

Step "Creating your settings files"
if (-not (Test-Path config.yaml)) { Copy-Item config.example.yaml config.yaml }
if (-not (Test-Path .env)) { "OPENROUTER_API_KEY=paste-your-openrouter-key-here" | Out-File -Encoding utf8 .env }
New-Item -ItemType Directory -Force secrets | Out-Null

Step "Adding a desktop shortcut"
$ws = New-Object -ComObject WScript.Shell
$lnk = $ws.CreateShortcut("$([Environment]::GetFolderPath('Desktop'))\TheViralZone Clipper.lnk")
$lnk.TargetPath = "$PSScriptRoot\start.bat"
$lnk.WorkingDirectory = $PSScriptRoot
$lnk.Save()

Step "Checking everything"
& .\.venv\Scripts\python.exe -m clipper check

Write-Host "`nDone. Next: edit config.yaml and .env, connect your accounts (README step 4), then double-click 'TheViralZone Clipper' on your desktop." -ForegroundColor Green
