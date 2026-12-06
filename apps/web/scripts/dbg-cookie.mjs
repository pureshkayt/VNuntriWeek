const email = `dbg.${Date.now()}@example.com`;
const csrfRes = await fetch('http://127.0.0.1:3001/api/v1/auth/csrf');
console.log('csrf set-cookie:', csrfRes.getSetCookie());
const reg = await fetch('http://127.0.0.1:3001/api/v1/auth/register', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-csrf-token': (await csrfRes.json()).csrfToken },
  body: JSON.stringify({ email, password: 'DbgPass2026!', displayName: 'Dbg', timezone: 'Europe/Moscow', consentAccepted: true, consentVersion: '2026-12' }),
});
console.log('register status', reg.status);
console.log('register set-cookie:', reg.getSetCookie());
const cookies = reg.getSetCookie().map(c => c.split(';')[0]).join('; ');
console.log('sending cookie header:', cookies);
const sess = await fetch('http://127.0.0.1:3001/api/v1/auth/session', { headers: { cookie: cookies } });
console.log('session status', sess.status, (await sess.text()).slice(0, 300));
