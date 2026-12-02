# One-time (and safe-to-rerun) MySQL setup for local StickSmart on Windows.
#
#   powershell -ExecutionPolicy Bypass -File scripts\setup-db.ps1
#
# Needs mysql.exe on PATH (e.g. C:\Program Files\MySQL\MySQL Server 8.0\bin).
# Reads .env in the repo root. It NEVER drops an existing database: the schema
# script runs only if hockey_training_assistant does not exist yet; the drill
# seed and session tables are safe to rerun.
$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')
$dbName = 'hockey_training_assistant'

if (-not (Get-Command mysql -ErrorAction SilentlyContinue)) {
    Write-Host "mysql.exe not found. Add MySQL's bin folder to PATH, or run the SQL files in MySQL Workbench (backend/README.md)." -ForegroundColor Red
    exit 1
}
if (-not (Test-Path .env)) {
    (Get-Content backend\.env.example) -replace '^DB_PASSWORD=YOUR_PASSWORD_HERE$', 'DB_PASSWORD=' | Set-Content .env
    Write-Host '• Created .env from backend\.env.example (empty MySQL password). Edit DB_PASSWORD in .env if your MySQL root has one.'
}

$cfg = @{ DB_HOST = 'localhost'; DB_PORT = '3306'; DB_USER = 'root'; DB_PASSWORD = '' }
foreach ($line in Get-Content .env) {
    if ($line -match '^\s*([A-Z_]+)=(.*)$') { $cfg[$Matches[1]] = $Matches[2].Trim() }
}
if ($cfg.DB_PASSWORD -eq 'YOUR_PASSWORD_HERE') {
    Write-Host '.env still has DB_PASSWORD=YOUR_PASSWORD_HERE. Set your MySQL password (or leave it empty: DB_PASSWORD=).' -ForegroundColor Red
    exit 1
}
$env:MYSQL_PWD = $cfg.DB_PASSWORD
$m = @('-h', $cfg.DB_HOST, '-P', $cfg.DB_PORT, '-u', $cfg.DB_USER)

function Invoke-Sql([string]$sql, [string]$db = '') {
    $mysqlArgs = $m + @('-N')
    if ($db) { $mysqlArgs += $db }
    $out = & mysql @mysqlArgs -e $sql
    if ($LASTEXITCODE -ne 0) { throw "MySQL failed: $sql" }
    return $out
}

try { Invoke-Sql 'SELECT 1' | Out-Null }
catch {
    Write-Host "Could not connect to MySQL at $($cfg.DB_HOST):$($cfg.DB_PORT) as $($cfg.DB_USER). Is it running? Is DB_PASSWORD right?" -ForegroundColor Red
    exit 1
}

$exists = Invoke-Sql "SELECT COUNT(*) FROM information_schema.schemata WHERE schema_name='$dbName'"
if ("$exists".Trim() -eq '0') {
    Write-Host "• Creating database $dbName…"
    Invoke-Sql 'source TT3database/TT3database.sql' | Out-Null
} else {
    Write-Host "• Database $dbName already exists — keeping its data."
}
Write-Host '• Seeding drill catalog (existing drills are skipped)…'
Invoke-Sql 'source TT3database/drill_catalog.sql' $dbName | Out-Null
Write-Host '• Adding backend session tables…'
Invoke-Sql 'source backend/session_migration.sql' | Out-Null

$drills = "$(Invoke-Sql 'SELECT COUNT(*) FROM drills' $dbName)".Trim()
if ($drills -eq '4') { Write-Host 'Database ready (4 drills).' -ForegroundColor Green }
else { Write-Host "Expected 4 drills, found $drills." -ForegroundColor Red; exit 1 }
