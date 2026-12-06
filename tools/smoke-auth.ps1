$ErrorActionPreference = 'Stop'
$base = 'http://127.0.0.1:3001/api/v1'

function Show($label, $status, $body) {
  $text = if ($null -eq $body) { '' } else { ($body | Out-String).Trim() }
  if ($text.Length -gt 400) { $text = $text.Substring(0, 400) + ' ...' }
  Write-Host ("{0,-32} {1}  {2}" -f $label, $status, $text)
}

function Req($method, $url, $body, $session, $headers) {
  $params = @{ Uri = $url; Method = $method; UseBasicParsing = $true }
  if ($session) { $params['WebSession'] = $session }
  if ($headers) { $params['Headers'] = $headers }
  if ($body) {
    $bytes = [System.Text.Encoding]::UTF8.GetBytes($body)
    $params['Body'] = $bytes
    $params['ContentType'] = 'application/json; charset=utf-8'
  }
  try {
    $response = Invoke-WebRequest @params
    return [pscustomobject]@{ Status = [int]$response.StatusCode; Body = $response.Content; Headers = $response.Headers }
  } catch {
    $status = 0
    if ($_.Exception.Response) { $status = [int]$_.Exception.Response.StatusCode }
    $body = if ($_.ErrorDetails -and $_.ErrorDetails.Message) { $_.ErrorDetails.Message } else { $_.Exception.Message }
    return [pscustomobject]@{ Status = $status; Body = $body; Headers = $null }
  }
}

# 1) health / readiness / swagger
$a = Req 'GET' "$base/health" $null $null $null;            Show 'GET /health' $a.Status $a.Body
$b = Req 'GET' "$base/health/ready" $null $null $null;      Show 'GET /health/ready' $b.Status $b.Body
$c = Req 'GET' 'http://127.0.0.1:3001/docs' $null $null $null; Show 'GET /docs' $c.Status ("html length=" + $c.Body.Length)
$d = Req 'GET' 'http://127.0.0.1:3001/docs-json' $null $null $null
$doc = $d.Body | ConvertFrom-Json
Show 'GET /docs-json' $d.Status ("paths=" + (($doc.paths.PSObject.Properties | Measure-Object).Count))

# 2) CSRF-токен
$s = New-Object Microsoft.PowerShell.Commands.WebRequestSession
$csrfReq = Req 'GET' "$base/auth/csrf" $null $s $null
$csrf = ($csrfReq.Body | ConvertFrom-Json).csrfToken
Show 'GET /auth/csrf' $csrfReq.Status ("token length=" + $csrf.Length)

# 3) валидация на публичном маршруте
$weak = @{ email = 'bad'; password = 'x'; displayName = 'A'; consentAccepted = $true } | ConvertTo-Json
$v = Req 'POST' "$base/auth/register" $weak $s $null
Show 'POST /auth/register (bad)' $v.Status $v.Body

# 4) регистрация
$email = "smoke-$(Get-Random -Maximum 99999999)@example.com"
$regBody = @{ email = $email; password = 'StrongPass-2026'; displayName = 'Smoke Test'; timezone = 'Europe/Moscow'; consentAccepted = $true } | ConvertTo-Json
$reg = Req 'POST' "$base/auth/register" $regBody $s @{ 'x-csrf-token' = $csrf }
Show 'POST /auth/register' $reg.Status $reg.Body
if ($reg.Status -ne 201) { exit 1 }

# Актуальный CSRF-cookie после выдачи сессии: берём значение из CookieContainer.
$csrfNow = $csrf
$jar = $s.Cookies.GetCookies([Uri]$base) | Where-Object { $_.Name -eq 'nw_csrf' }
if ($jar) { $csrfNow = ($jar | Select-Object -Last 1).Value }
Show 'csrf after register' 'ok' ("length=" + $csrfNow.Length + " changed=" + ($csrfNow -ne $csrf))
$headers = @{ 'x-csrf-token' = $csrfNow }

# 5) защищённые маршруты
$ses = Req 'GET' "$base/auth/session" $null $s $null;   Show 'GET /auth/session' $ses.Status $ses.Body
$ls = Req 'GET' "$base/auth/sessions" $null $s $null;   Show 'GET /auth/sessions' $ls.Status $ls.Body

# 6) доступ без сессии
$anon = Req 'GET' "$base/auth/sessions" $null $null $null; Show 'GET /auth/sessions (anon)' $anon.Status $anon.Body

# 7) CSRF обязателен
$noCsrf = Req 'POST' "$base/auth/logout" $null $s $null; Show 'POST /auth/logout (no csrf)' $noCsrf.Status $noCsrf.Body

# 8) смена пароля
$cpBody = @{ currentPassword = 'StrongPass-2026'; newPassword = 'StrongPass-2027' } | ConvertTo-Json
$cp = Req 'POST' "$base/auth/password/change" $cpBody $s $headers
Show 'POST /auth/password/change' $cp.Status $cp.Body

# 9) сброс пароля без SMTP
$reset = Req 'POST' "$base/auth/password/reset" (@{ email = $email } | ConvertTo-Json) $s $headers
Show 'POST /auth/password/reset' $reset.Status $reset.Body

# 10) выход
$lo = Req 'POST' "$base/auth/logout" $null $s $headers
Show 'POST /auth/logout' $lo.Status $lo.Body
$after = Req 'GET' "$base/auth/session" $null $s $null
Show 'GET /auth/session (after)' $after.Status $after.Body

Write-Host 'SMOKE DONE'
