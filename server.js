'use strict';
// Sunwai server. Plain Node, no packages to install, no keys needed to start.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const engine = require('./src/engine');
const pages = require('./src/pages');
const optional = require('./src/optional');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 3 * 1024 * 1024;
const MAX_SESSIONS = 1000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };

// Conversations live in memory and are also written to one file, so a farmer who comes
// back after a restart still finds the photos and the case file. No database needed.
const DATA_FILE = path.join(process.env.DATA_DIR || path.join(__dirname, 'data'), 'sessions.json');
const sessions = new Map();
try {
  JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')).forEach((s) => sessions.set(s.id, s));
} catch (err) { /* first start, or nothing saved yet */ }
let saveTimer = null;
let saveFailed = false;
function save() {
  if (saveTimer || saveFailed) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
      fs.writeFileSync(`${DATA_FILE}.tmp`, JSON.stringify([...sessions.values()]));
      fs.renameSync(`${DATA_FILE}.tmp`, DATA_FILE);
    } catch (err) {
      saveFailed = true; // read-only disk: carry on in memory
      console.log(`Could not save conversations to disk (${err.code}). They are kept in memory only.`);
    }
  }, 300);
}
function openSession(id) {
  if (sessions.has(id)) return sessions.get(id);
  if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
  const s = engine.newSession(id, Date.now());
  sessions.set(id, s);
  return s;
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY) { reject(Object.assign(new Error('Too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function send(res, status, body, type = 'application/json; charset=utf-8') {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(data);
}

const IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

// Only pass on the fields the engine expects, and only well-formed photos.
function cleanInput(body) {
  if (body.type === 'photo') return IMAGE.test(body.image || '') ? { type: 'photo', image: body.image } : null;
  if (body.type === 'location') {
    const lat = Number(body.lat);
    const lng = Number(body.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
    return { type: 'location', lat, lng, demo: Boolean(body.demo) };
  }
  return { type: 'text', text: String(body.text || '').slice(0, 600), viaVoice: Boolean(body.viaVoice) };
}

const routes = {
  'GET /health': (req, res) => send(res, 200, { ok: true }),
  'GET /api/config': (req, res) => send(res, 200, { features: optional.features() }),

  // A new visitor starts fresh. A returning one (the browser remembers its id) carries on.
  'POST /api/session': async (req, res) => {
    const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
    const back = typeof body.id === 'string' && sessions.get(body.id);
    const s = back || openSession(crypto.randomUUID());
    save();
    send(res, 200, Object.assign({ id: s.id }, engine.handle(s, { type: back ? 'resume' : 'start' })));
  },

  'POST /api/message': async (req, res) => {
    const body = JSON.parse((await readBody(req)).toString('utf8') || '{}');
    const s = sessions.get(body.id);
    if (!s) return send(res, 404, { error: 'Session not found. Reload the page.' });
    const input = cleanInput(body);
    if (!input) return send(res, 400, { error: 'Bad input' });
    const result = engine.handle(s, input);
    save();
    return send(res, 200, result);
  },

  // Optional: speech-to-text through Sarvam AI. Without the key it answers "key not set".
  'POST /api/transcribe': async (req, res, url) => {
    if (!optional.hasSarvam()) return send(res, 501, { error: 'SARVAM_API_KEY: key not set' });
    const audio = await readBody(req);
    const text = await optional.transcribe(audio, req.headers['content-type'] || 'audio/webm', url.searchParams.get('lang'));
    return send(res, 200, { text });
  },

  // Optional: the same conversation on real WhatsApp, as a Twilio webhook.
  'POST /whatsapp': async (req, res) => {
    const form = Object.fromEntries(new URLSearchParams((await readBody(req)).toString('utf8')));
    const id = `wa-${crypto.createHash('sha256').update(form.From || 'unknown').digest('hex').slice(0, 24)}`;
    const isNew = !sessions.has(id);
    const s = openSession(id);
    let replies;
    try {
      const input = isNew ? { type: 'start' } : await optional.whatsappInput(form, s.lang);
      replies = engine.handle(s, input).replies;
      save();
    } catch (err) {
      replies = [{ text: err.code === 'KEY_NOT_SET' ? `Voice notes on WhatsApp need a key. ${err.message}. Please type instead.` : 'Something went wrong. Please send it again.' }];
    }
    const base = process.env.PUBLIC_URL || `http://${req.headers.host}`;
    return send(res, 200, optional.twiml(replies, base), 'text/xml; charset=utf-8');
  },
};

function document(req, res, url) {
  const [, kind, id] = url.pathname.split('/');
  const s = sessions.get(id);
  const ready = s && (kind === 'case' ? s.c.damageAt : s.c.complaintNo);
  if (!ready) return send(res, 404, 'This case file is not ready, or the demo was restarted.', 'text/plain; charset=utf-8');
  return send(res, 200, kind === 'case' ? pages.caseFile(s) : pages.letter(s), 'text/html; charset=utf-8');
}

function staticFile(req, res, url) {
  const pretty = { '/': 'home.html', '/about': 'home.html', '/demo': 'index.html' };
  const name = pretty[url.pathname] || path.basename(url.pathname);
  const file = path.join(PUBLIC_DIR, name);
  if (!TYPES[path.extname(file)] || !fs.existsSync(file)) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
  return send(res, 200, fs.readFileSync(file), TYPES[path.extname(file)]);
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    const route = routes[`${req.method} ${url.pathname}`];
    if (route) return await route(req, res, url);
    if (req.method === 'GET' && /^\/(case|letter)\//.test(url.pathname)) return document(req, res, url);
    if (req.method === 'GET') return staticFile(req, res, url);
    return send(res, 405, { error: 'Method not allowed' });
  } catch (err) {
    if (!res.headersSent) send(res, err.status || (err instanceof SyntaxError ? 400 : 500), { error: err.status ? err.message : 'Something went wrong' });
    return undefined;
  }
});

if (require.main === module) {
  server.listen(PORT, () => console.log(`Sunwai is running: http://localhost:${PORT}`));
}
module.exports = { server };
