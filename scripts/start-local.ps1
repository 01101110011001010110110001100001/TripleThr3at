# Run StickSmart locally with the database on Windows: API on :8000, app on :8080.
#
#   powershell -ExecutionPolicy Bypass -File scripts\start-local.ps1     (Ctrl-C stops both)
#
# First time only: scripts\setup-db.ps1 (or run the SQL files in MySQL Workbench,
# see backend/README.md). If the API or MySQL is down, the app still works — it
# shows "Database unavailable" and saves progress in the browser instead.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

if (-not (Test-Path .env)) {
    Write-Host "No .env yet. Copy backend\.env.example to .env, set DB_PASSWORD, and set up the database first." -ForegroundColor Red
    exit 1
}

foreach ($port in 8000, 8080) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) {
        Write-Host "Port $port is already in use. Close whatever is running there and try again." -ForegroundColor Red
        exit 1
    }
}

$py = 'backend\.venv\Scripts\python.exe'
if (-not (Test-Path $py)) {
    Write-Host '• Creating backend\.venv…'
    py -m venv backend\.venv
}
Write-Host '• Checking Python packages…'
& $py -m pip install -q --disable-pip-version-check -r backend\requirements.txt

Write-Host '• Starting API on http://127.0.0.1:8000 …'
$api = Start-Process -PassThru -NoNewWindow $py -ArgumentList '-m', 'uvicorn', 'backend.main:app', '--host', '127.0.0.1', '--port', '8000', '--log-level', 'warning'
Write-Host '• Starting app on http://localhost:8080 …'
$app = Start-Process -PassThru -NoNewWindow $py -ArgumentList 'scripts\serve_frontend.py', '8080'

try {
    $ok = $false
    for ($i = 0; $i -lt 20 -and -not $ok; $i++) {
        try {
            $ok = (Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 http://127.0.0.1:8000/health).StatusCode -eq 200
        } catch { Start-Sleep -Milliseconds 500 }
    }
    if ($ok) { Write-Host 'API and database OK.' -ForegroundColor Green }
    else {
        Write-Host 'The API is not healthy. The app still works, but nothing is saved to MySQL.' -ForegroundColor Yellow
        Write-Host 'Check MySQL is running and the database is set up (scripts\setup-db.ps1).' -ForegroundColor Yellow
    }
    Write-Host 'Open http://localhost:8080   (Ctrl-C to stop)' -ForegroundColor Green
    Start-Process 'http://localhost:8080'
    Wait-Process -Id $api.Id
}
finally {
    foreach ($p in $api, $app) { if ($p -and -not $p.HasExited) { Stop-Process -Id $p.Id -Force -ErrorAction SilentlyContinue } }
    Write-Host 'Stopped.'
}
