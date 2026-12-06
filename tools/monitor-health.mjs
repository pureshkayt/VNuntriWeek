#!/usr/bin/env node
/**
 * monitor-health.mjs — мониторинг здоровья NutriWeek API.
 *
 * Проверяет /api/v1/health/ready (включая проверку БД; degraded → 503).
 * Режимы:
 *   --once            один проход (для cron / Task Scheduler / healthchecks.io)
 *   --interval <сек>  цикл проверки (по умолчанию 60)
 *   --url <url>       адрес health-endpoint (по умолчанию http://127.0.0.1:3001/api/v1/health/ready)
 *   --failures <n>    сколько подряд падений считать инцидентом (по умолчанию 3)
 *
 * Алерты (опционально, только если настроены — ничего не выдумывается):
 *   TELEGRAM_BOT_TOKEN + TELEGRAM_ALERT_CHAT_ID → sendMessage с текстом инцидента.
 *   MONITOR_WEBHOOK_URL → POST {text, url, at} (совместим с простыми приёмниками).
 * Без настроенных алертов инструмент просто пишет в stdout и выходит с кодом 1
 * при инциденте — этого достаточно для любого внешнего супервизора.
 */

const args = process.argv.slice(2);
let once = false;
let intervalSec = 60;
let url = 'http://127.0.0.1:3001/api/v1/health/ready';
let failThreshold = 3;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--once') once = true;
  else if (args[i] === '--interval' && args[i + 1]) intervalSec = Math.max(10, parseInt(args[++i], 10) || 60);
  else if (args[i] === '--url' && args[i + 1]) url = args[++i];
  else if (args[i] === '--failures' && args[i + 1]) failThreshold = Math.max(1, parseInt(args[++i], 10) || 3);
}

const tgToken = process.env.TELEGRAM_BOT_TOKEN;
const tgChat = process.env.TELEGRAM_ALERT_CHAT_ID;
const webhook = process.env.MONITOR_WEBHOOK_URL;

let consecutiveFailures = 0;
let incidentReported = false;

async function checkOnce() {
  const t0 = Date.now();
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    const body = await res.json().catch(() => ({}));
    const ok = res.status === 200;
    if (ok) {
      if (consecutiveFailures > 0) console.log(`[monitor] восстановлен после ${consecutiveFailures} падений`);
      consecutiveFailures = 0;
      incidentReported = false;
      console.log(`[monitor] OK ${res.status} за ${Date.now() - t0}мс (${body.status ?? '?'}, db: ${body.checks?.database ?? body.database ?? '?'})`);
      return true;
    }
    throw new Error(`HTTP ${res.status}: ${JSON.stringify(body).slice(0, 120)}`);
  } catch (err) {
    consecutiveFailures += 1;
    console.log(`[monitor] ПРОВАЛ ${consecutiveFailures}/${failThreshold}: ${String(err.message ?? err).slice(0, 160)}`);
    if (consecutiveFailures >= failThreshold && !incidentReported) {
      const text = `NutriWeek: инцидент — ${url} падает подряд ${consecutiveFailures} раз(ов). Последняя ошибка: ${String(err.message ?? err).slice(0, 200)}`;
      await alert(text);
      incidentReported = true;
    }
    return false;
  }
}

async function alert(text) {
  let sent = false;
  if (tgToken && tgChat) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chat_id: tgChat, text }),
        signal: AbortSignal.timeout(8000),
      });
      sent = res.ok;
    } catch { /* ниже отчитаемся честно */ }
  }
  if (webhook) {
    try {
      const res = await fetch(webhook, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text, url, at: new Date().toISOString() }),
        signal: AbortSignal.timeout(8000),
      });
      sent = sent || res.ok;
    } catch { /* ошибка webhook не критична — отчитаемся ниже */ }
  }
  console.log(`[monitor] АЛЕРТ: ${text}`);
  console.log(`[monitor] каналы алертов: ${tgToken && tgChat ? 'telegram=настроен ' : 'telegram=не настроен '}${webhook ? 'webhook=настроен' : 'webhook=не настроен'}${sent ? ' (доставлен)' : ' (только stdout)'}`);
}

if (once) {
  const ok = await checkOnce();
  process.exit(ok ? 0 : 1);
}

console.log(`[monitor] старт: ${url}, интервал ${intervalSec}с, порог ${failThreshold} падений`);
for (;;) {
  await checkOnce();
  await new Promise((r) => setTimeout(r, intervalSec * 1000));
}
