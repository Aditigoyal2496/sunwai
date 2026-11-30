'use strict';
// Optional features. Each one needs a secret key. The app starts and the whole
// core flow works with none of them set; the screen then shows "key not set".

const env = (name) => (process.env[name] || '').trim();
const hasSarvam = () => Boolean(env('SARVAM_API_KEY'));
const hasTwilio = () => Boolean(env('TWILIO_ACCOUNT_SID') && env('TWILIO_AUTH_TOKEN'));

function features() {
  return [
    { id: 'core', name: 'Core flow: voice in the browser, rule-based understanding, case file', needs: 'No key', set: true },
    { id: 'sarvam', name: 'Sarvam AI speech-to-text: stronger Hindi and Marathi, works in any browser', needs: 'SARVAM_API_KEY', set: hasSarvam() },
    { id: 'twilio', name: 'WhatsApp photos and voice notes through Twilio (text works without a key)', needs: 'TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN', set: hasTwilio() },
  ];
}

class KeyNotSet extends Error {
  constructor(name) { super(`${name}: key not set`); this.code = 'KEY_NOT_SET'; }
}

// Speech to text with Sarvam AI. audio is a Buffer; lang is en, hi, mr or null.
async function transcribe(audio, mime, lang) {
  if (!hasSarvam()) throw new KeyNotSet('SARVAM_API_KEY');
  const form = new FormData();
  const ext = (mime.split('/')[1] || 'webm').split(';')[0];
  form.append('file', new Blob([audio], { type: mime.split(';')[0] }), `voice.${ext}`);
  form.append('model', env('SARVAM_STT_MODEL') || 'saarika:v2.5');
  form.append('language_code', lang ? `${lang}-IN` : 'unknown');
  const res = await fetch('https://api.sarvam.ai/speech-to-text', {
    method: 'POST', headers: { 'api-subscription-key': env('SARVAM_API_KEY') }, body: form,
  });
  if (!res.ok) throw new Error(`Sarvam speech-to-text failed (${res.status})`);
  const data = await res.json();
  return String(data.transcript || '').trim();
}

// Twilio keeps WhatsApp media behind the account's login.
async function fetchTwilioMedia(url) {
  if (!hasTwilio()) throw new KeyNotSet('TWILIO_AUTH_TOKEN');
  const auth = Buffer.from(`${env('TWILIO_ACCOUNT_SID')}:${env('TWILIO_AUTH_TOKEN')}`).toString('base64');
  const res = await fetch(url, { headers: { Authorization: `Basic ${auth}` } });
  if (!res.ok) throw new Error(`Twilio media download failed (${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}

// Turn one incoming Twilio WhatsApp message into an input for the engine.
async function whatsappInput(form, lang) {
  if (form.Latitude && form.Longitude) return { type: 'location', lat: form.Latitude, lng: form.Longitude };
  const mime = form.MediaContentType0 || '';
  if (Number(form.NumMedia) > 0 && mime.startsWith('image/')) {
    const data = hasTwilio() ? `data:${mime};base64,${(await fetchTwilioMedia(form.MediaUrl0)).toString('base64')}` : null;
    return { type: 'photo', image: data };
  }
  if (Number(form.NumMedia) > 0 && mime.startsWith('audio/')) {
    const text = await transcribe(await fetchTwilioMedia(form.MediaUrl0), mime, lang);
    return { type: 'text', text, viaVoice: true };
  }
  return { type: 'text', text: form.Body || '' };
}

const xml = (v) => String(v).replace(/[&<>]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));

// The engine's replies as a Twilio reply document, one WhatsApp message per reply.
function twiml(replies, baseUrl) {
  const messages = replies.map((r) => {
    const links = (r.links || []).map((l) => `\n${l.text}: ${l.url.startsWith('/') ? baseUrl : ''}${l.url}`).join('');
    return `<Message>${xml(r.text + links)}</Message>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${messages.join('')}</Response>`;
}

module.exports = { features, transcribe, whatsappInput, twiml, hasSarvam, KeyNotSet };
