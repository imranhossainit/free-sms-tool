const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = __dirname;
const port = Number(process.env.PORT || 3000);
const buckets = new Map();
let gatewayConfig = {
  url: process.env.SMS_GATEWAY_URL || '',
  username: process.env.SMS_GATEWAY_USER || '',
  password: process.env.SMS_GATEWAY_PASSWORD || ''
};
const blockedPatterns = [
  /https?:\/\//i,
  /\bwww\./i,
  /\b(?:javascript|data):/i,
  /<\/?[a-z][^>]*>/i,
  /\b(?:eval|exec|powershell|cmd\.exe|curl|wget)\s*\(/i,
  /\b(?:password|passwd|api[_ -]?key|secret|token)\s*[:=]/i
];

function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { 'content-type': type, 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' });
  res.end(type.startsWith('application/json') ? JSON.stringify(body) : body);
}

function getClientKey(req) {
  return (req.socket.remoteAddress || 'unknown').replace(/^::ffff:/, '');
}

async function sendSms(to, body) {
  const { url: gatewayUrl, username, password } = gatewayConfig;
  if (!gatewayUrl || !username || !password) throw new Error('Local Android SMS gateway is not configured.');
  const response = await fetch(`${gatewayUrl.replace(/\/$/, '')}/message`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`${username}:${password}`).toString('base64')}`,
      'content-type': 'application/json'
    },
    body: JSON.stringify({ textMessage: { text: body }, phoneNumbers: [to] }),
    signal: AbortSignal.timeout(15000)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.message || `Android gateway returned HTTP ${response.status}.`);
  return result;
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) {
    return send(res, 200, fs.readFileSync(path.join(root, 'index.html'), 'utf8'), 'text/html; charset=utf-8');
  }
  if (req.method === 'GET' && req.url === '/app.css') {
    return send(res, 200, fs.readFileSync(path.join(root, 'app.css'), 'utf8'), 'text/css; charset=utf-8');
  }
  if (req.method === 'GET' && req.url === '/api/status') {
    return send(res, 200, { configured: Boolean(gatewayConfig.url && gatewayConfig.username && gatewayConfig.password) });
  }
  if (req.method === 'POST' && req.url === '/api/configure') {
    let raw = '';
    req.on('data', chunk => { raw += chunk; if (raw.length > 4096) req.destroy(); });
    req.on('end', () => {
      let input;
      try { input = JSON.parse(raw); } catch { return send(res, 400, { error: 'Check the gateway settings and try again.' }); }
      const url = String(input.url || '').trim().replace(/\/$/, '');
      const username = String(input.username || '').trim();
      const password = String(input.password || '').trim();
      let parsed;
      try { parsed = new URL(url); } catch { return send(res, 400, { error: 'Enter the Android phone local address, for example http://192.168.1.50:8080.' }); }
      if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.port) return send(res, 400, { error: 'Gateway address must include its port, usually :8080.' });
      if (!username || !password) return send(res, 400, { error: 'Enter the username and password shown in the Android app.' });
      gatewayConfig = { url, username, password };
      return send(res, 200, { ok: true });
    });
    return;
  }
  if (req.method !== 'POST' || req.url !== '/api/send') return send(res, 404, { error: 'Not found.' });

  const key = getClientKey(req);
  const now = Date.now();
  const bucket = buckets.get(key);
  if (bucket && now - bucket.started < 60 * 60 * 1000 && bucket.count >= 5) {
    return send(res, 429, { error: 'Please wait before sending another message.' });
  }
  if (!bucket || now - bucket.started >= 60 * 60 * 1000) buckets.set(key, { started: now, count: 0 });

  let raw = '';
  req.on('data', chunk => {
    raw += chunk;
    if (raw.length > 4096) req.destroy();
  });
  req.on('end', async () => {
    let input;
    try { input = JSON.parse(raw); } catch { return send(res, 400, { error: 'Please check the form and try again.' }); }
    const to = String(input.phone || '').trim();
    const body = String(input.message || '').trim();
    if (input.website) return send(res, 400, { error: 'Message could not be verified.' });
    if (!/^\+[1-9]\d{7,14}$/.test(to)) return send(res, 400, { error: 'Enter a valid number with country code.' });
    if (body.length < 1 || body.length > 160) return send(res, 400, { error: 'Keep your message between 1 and 160 characters.' });
    if (/[\u0000-\u001f\u007f]/.test(body) || blockedPatterns.some(pattern => pattern.test(body))) {
      return send(res, 400, { error: 'Only a short plain-text message is allowed. Links and code are blocked.' });
    }
    buckets.get(key).count += 1;
    try {
      await sendSms(to, body);
      return send(res, 200, { ok: true });
    } catch (error) {
      console.error('SMS send failed:', error.message);
      const configured = gatewayConfig.url && gatewayConfig.username && gatewayConfig.password;
      return send(res, 502, { error: configured ? 'Could not reach the Android gateway. Check that its app is running and both devices are on the same Wi-Fi.' : 'Local SMS gateway is not configured. Set its URL and login in the server environment, then restart this app.' });
    }
  });
});

server.listen(port, '127.0.0.1', () => console.log(`Imran SMS is running on http://localhost:${port}`));
