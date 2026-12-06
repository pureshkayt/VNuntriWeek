# backup-db.ps1 — резервная копия базы PostgreSQL NutriWeek (pg_dump, custom-format).
#
# Что делает:
#   1. Снимает дамп базы (по умолчанию nutriweek_dev из DATABASE_URL) в tools/backups/.
#   2. Хранит дампы с.retention-дней, старое удаляет.
#   3. Пишет лог-строку в stdout; nonzero exit при ошибке (пригодно для планировщика).
#
# Планировщик (от имени пользователя, у которого есть доступ к БД):
#   powershell -ExecutionPolicy Bypass -File C:\Projects\nutriweek\tools\backup-db.ps1
# или Task Scheduler / cron-аналог на сервере. См. DEPLOYMENT.md.
#
# Параметры:
#   -DatabaseUrl  строка подключения (по умолчанию из $env:DATABASE_URL или dev-значение)
#   -OutDir       каталог дампов (по умолчанию tools/backups рядом с репозиторием)
#   -RetentionDays сколько дней хранить (по умолчанию 14)

param(
  [string]$DatabaseUrl = $env:DATABASE_URL,
  [string]$OutDir = (Join-Path (Split-Path $PSScriptRoot -Parent) 'tools\backups'),
  [int]$RetentionDays = 14
)

$ErrorActionPreference = 'Stop'

if (-not $DatabaseUrl) {
  $DatabaseUrl = 'postgresql://nutriweek:nutriweek_dev_pw@127.0.0.1:5432/nutriweek_dev'
  Write-Output '[backup] DATABASE_URL не задан — использую dev-значение по умолчанию'
}

# Ищем pg_dump: PATH, затем стандартная установка PostgreSQL 17.
$pgDump = Get-Command pg_dump -ErrorAction SilentlyContinue
if (-not $pgDump) {
  $candidate = 'C:\Program Files\PostgreSQL\17\bin\pg_dump.exe'
  if (Test-Path $candidate) { $pgDump = $candidate } else {
    Write-Output '[backup] ОШИБКА: pg_dump не найден (установите PostgreSQL client tools или добавьте в PATH)'
    exit 1
  }
}

New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$outFile = Join-Path $OutDir "nutriweek-$stamp.dump"

Write-Output "[backup] дамп -> $outFile"
& $pgDump --format=custom --no-owner --file=$outFile $DatabaseUrl
if ($LASTEXITCODE -ne 0) {
  Write-Output "[backup] ОШИБКА: pg_dump завершился с кодом $LASTEXITCODE"
  exit 1
}

$sizeKb = [math]::Round((Get-Item $outFile).Length / 1KB)
Write-Output "[backup] готово: $([math]::Round($sizeKb/1024, 2)) МБ"

# Ротация: удаляем дампы старше RetentionDays.
$cutoff = (Get-Date).AddDays(-$RetentionDays)
$removed = 0
Get-ChildItem -Path $OutDir -Filter 'nutriweek-*.dump' | Where-Object { $_.LastWriteTime -lt $cutoff } | ForEach-Object {
  Remove-Item -LiteralPath $_.FullName -Force
  $removed++
}
if ($removed -gt 0) { Write-Output "[backup] удалено старых дампов: $removed (>$RetentionDays дней)" }
exit 0
