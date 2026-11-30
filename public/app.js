'use strict';
// Sunwai chat screen: speak in, voice and text back.
// Voice works with no keys through the browser's own speech tools.

const $ = (id) => document.getElementById(id);
const chat = $('chat');
const VOICE_LANG = { en: 'en-IN', hi: 'hi-IN', mr: 'mr-IN' };
const DEMO_PIN = { lat: 26.9124, lng: 75.7873 }; // Jaipur

let sessionId = null;
let lang = null;
let useSarvam = false;
let muted = false;
let unlocked = false; // browsers only allow speech after the first tap
const waiting = [];

// The fixed labels on the screen follow the chosen language.
const UI = {
  en: { sub: 'Crop damage helper · not a government service', tap: 'Tap the mic and speak', listening: 'Listening… tap the mic to stop', again: 'Play again', call: 'Call', heard: 'I heard', saved: 'Saved' },
  hi: { sub: 'फसल नुकसान में मदद · सरकारी सेवा नहीं', tap: 'माइक दबाकर बोलिए', listening: 'सुन रही हूँ… रोकने के लिए माइक दबाइए', again: 'फिर से सुनिए', call: 'कॉल कीजिए', heard: 'मैंने सुना', saved: 'सेव हो गई' },
  mr: { sub: 'पीक नुकसानीत मदत · सरकारी सेवा नाही', tap: 'माइक दाबून बोला', listening: 'ऐकते आहे… थांबवायला माइक दाबा', again: 'पुन्हा ऐका', call: 'कॉल करा', heard: 'मी ऐकलं', saved: 'सेव्ह झाला' },
};
const ui = () => UI[lang] || UI.en;

// ---------- Sunwai's voice ----------
// The name is Hindi (सुनवाई). An English voice reads "Sunwai" as "sun-way", so spell it by sound.
const sayName = (text, code) => text.replace(/Sunwai/g, code.startsWith('en') ? 'Soonvaayee' : 'सुनवाई');
function pickVoice(code) {
  const voices = window.speechSynthesis ? speechSynthesis.getVoices() : [];
  return voices.find((v) => v.lang.replace('_', '-') === code)
    || voices.find((v) => v.lang.startsWith(code.slice(0, 2)))
    || (code === 'mr-IN' ? voices.find((v) => v.lang.startsWith('hi')) : null); // Marathi reads well in a Hindi voice
}
function speak(text, code) {
  if (muted || !text || !window.speechSynthesis) return;
  if (!unlocked) { waiting.push([text, code]); return; }
  const u = new SpeechSynthesisUtterance(sayName(text, code));
  const voice = pickVoice(code);
  u.lang = voice ? voice.lang : code;
  if (voice) u.voice = voice;
  u.rate = 0.95;
  speechSynthesis.speak(u);
}
function hush() { if (window.speechSynthesis) speechSynthesis.cancel(); }
document.addEventListener('pointerdown', () => {
  if (unlocked) return;
  unlocked = true;
  waiting.splice(0).forEach(([text, code]) => speak(text, code));
}, { once: true });

// ---------- Chat bubbles ----------
function el(tag, cls, text) {
  const node = document.createElement(tag);
  if (cls) node.className = cls;
  if (text) node.textContent = text;
  return node;
}
// Every bubble carries its time, as in any chat app: the proof is in the timestamps.
const clock = () => new Date().toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
function addBubble(node, mark) {
  if (!node.classList.contains('note')) {
    // Bottom line of the bubble: play button on the left (if any), time on the right.
    const meta = el('div', 'meta');
    const play = node.querySelector('.replay');
    if (play) meta.appendChild(play);
    meta.appendChild(el('span', 'time', `${mark ? `✓ ${mark} · ` : ''}${clock()}`));
    node.appendChild(meta);
  }
  chat.appendChild(node);
  chat.scrollTop = chat.scrollHeight;
  return node;
}
const note = (text) => addBubble(el('div', 'msg note', text));

function addMine({ text, viaVoice, image }) {
  const b = el('div', 'msg me');
  if (viaVoice) b.appendChild(el('span', 'voice', ui().heard)); // the farmer's own bubble is the "I heard" check
  if (image) {
    const img = el('img');
    img.src = image;
    img.alt = 'Photo you sent';
    b.appendChild(img);
  } else {
    b.appendChild(document.createTextNode(text));
  }
  addBubble(b, image ? ui().saved : '');
}

function addReply(r) {
  if (r.kind === 'heard') return; // already shown in the farmer's bubble; WhatsApp still sends it as text
  const b = el('div', `msg bot ${r.kind || ''}`.trim(), r.text);
  // Links sit inside the message they belong to, as plain tappable links.
  (r.links || []).forEach((l) => {
    const a = el('a', 'inline', l.text);
    a.href = l.url;
    a.target = '_blank';
    a.rel = 'noopener';
    b.appendChild(a);
  });
  const spoken = r.speak !== undefined ? r.speak : r.text;
  const code = VOICE_LANG[r.voice || lang] || 'en-IN';
  const row = el('div', 'row');
  if (r.tel) {
    const a = el('a', 'action', `${ui().call} ${r.tel}`);
    a.href = `tel:${r.tel}`;
    row.appendChild(a);
  }
  if (spoken && r.kind !== 'heard') {
    const again = el('button', 'replay', '▶'); // a small play button, like a voice note
    again.type = 'button';
    again.title = ui().again;
    again.setAttribute('aria-label', ui().again);
    again.onclick = () => { hush(); speak(spoken, code); };
    row.appendChild(again);
    speak(spoken, code);
  }
  if (row.children.length) b.appendChild(row);
  addBubble(b);
}

function showChips(chips) {
  const box = $('chips');
  box.textContent = '';
  box.classList.toggle('big', !lang); // the language choice is the first tap: make it easy to hit
  chips.forEach((c) => {
    const btn = el('button', c.sample ? 'chip sample' : 'chip', c.sample ? `“${c.label}”` : c.label);
    btn.type = 'button';
    btn.onclick = () => {
      if (c.action === 'samplePhoto') sendPhoto(samplePhoto());
      else if (c.action === 'demoLocation') sendLocation(DEMO_PIN, true);
      else sendText(c.send, Boolean(c.sample));
    };
    box.appendChild(btn);
  });
}

function showState(state) {
  lang = state.lang;
  $('sub').textContent = ui().sub;
  if (!mic.classList.contains('listening')) textBox.placeholder = ui().tap;
}

// ---------- Talking to the server ----------
async function post(path, body) {
  const res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Something went wrong');
  return data;
}
async function exchange(input) {
  hush();
  try {
    const data = await post('/api/message', Object.assign({ id: sessionId }, input));
    showState(data.state);
    if (data.state.fresh) chat.textContent = ''; // reset: start with a clean screen
    data.replies.forEach(addReply);
    showChips(data.chips);
  } catch (err) {
    note(err.message);
  }
}
function sendText(text, viaVoice) {
  if (!text.trim()) return;
  addMine({ text, viaVoice });
  exchange({ type: 'text', text, viaVoice });
}
function sendPhoto(image) {
  addMine({ image });
  exchange({ type: 'photo', image });
}
function sendLocation(pin, demo) {
  addMine({ text: `Location: ${pin.lat.toFixed(4)}, ${pin.lng.toFixed(4)}${demo ? ' (demo)' : ''}` });
  exchange({ type: 'location', lat: pin.lat, lng: pin.lng, demo });
}

// ---------- Photos and location ----------
function shrink(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, 900 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL('image/jpeg', 0.7));
    };
    img.onerror = () => reject(new Error('That file is not a photo.'));
    img.src = URL.createObjectURL(file);
  });
}
// A drawn stand-in for a field photo, so the flow can be tried without a camera.
function samplePhoto() {
  const canvas = document.createElement('canvas');
  canvas.width = 480;
  canvas.height = 320;
  const g = canvas.getContext('2d');
  g.fillStyle = '#8fa3ad'; g.fillRect(0, 0, 480, 130);
  g.fillStyle = '#b79a4a'; g.fillRect(0, 130, 480, 190);
  g.strokeStyle = '#7a6424'; g.lineWidth = 3;
  for (let i = 0; i < 70; i += 1) {
    const x = (i * 67) % 480;
    const y = 150 + ((i * 41) % 160);
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + 26, y + 6 - (i % 3) * 5); g.stroke();
  }
  g.fillStyle = '#f4f7f8';
  for (let i = 0; i < 40; i += 1) { g.beginPath(); g.arc((i * 97) % 480, 140 + ((i * 53) % 170), 4, 0, 7); g.fill(); }
  g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(0, 290, 480, 30);
  g.fillStyle = '#fff'; g.font = '15px sans-serif'; g.fillText('Sample photo: flattened wheat after hail', 10, 310);
  return canvas.toDataURL('image/jpeg', 0.7);
}
$('photoBtn').onclick = () => $('photoInput').click();
$('photoInput').onchange = async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try { sendPhoto(await shrink(file)); } catch (err) { note(err.message); }
};
$('locationBtn').onclick = () => {
  if (!navigator.geolocation) { note('This browser cannot share location. Tap "Use demo location" when Sunwai asks.'); return; }
  navigator.geolocation.getCurrentPosition(
    (pos) => sendLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude }, false),
    () => note('Location was not shared. Tap "Use demo location" when Sunwai asks.'),
    { timeout: 10000 },
  );
};

// ---------- The mic ----------
const mic = $('mic');
const textBox = $('text');
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognition = null;
let recorder = null;

function setListening(on) {
  mic.classList.toggle('listening', on);
  textBox.placeholder = on ? ui().listening : ui().tap;
}

// No key: the browser's own speech recognition (Chrome, Edge, Safari).
function listenInBrowser() {
  if (recognition) { recognition.stop(); return; }
  if (!Recognition) { note('Voice input needs Chrome, Edge or Safari. You can tap a sample voice note, or type.'); return; }
  recognition = new Recognition();
  recognition.lang = VOICE_LANG[lang] || 'en-IN';
  recognition.interimResults = true;
  let finalText = '';
  recognition.onresult = (e) => {
    const all = Array.from(e.results);
    finalText = all.filter((r) => r.isFinal).map((r) => r[0].transcript).join(' ');
    textBox.value = all.map((r) => r[0].transcript).join(' ');
  };
  recognition.onerror = (e) => {
    if (e.error === 'not-allowed') note('The microphone is blocked. Allow it in the browser, or tap a sample voice note.');
    else if (e.error === 'network') note('Speech recognition could not reach its service. Tap a sample voice note, or type.');
  };
  recognition.onend = () => {
    const heard = (finalText || textBox.value).trim();
    recognition = null;
    textBox.value = '';
    setListening(false);
    if (heard) sendText(heard, true);
    else exchange({ type: 'text', text: '', viaVoice: true }); // silence: Sunwai asks again, never guesses
  };
  setListening(true);
  recognition.start();
}

// With SARVAM_API_KEY set on the server: record the voice note and send it for transcription.
async function listenWithSarvam() {
  if (recorder) { recorder.stop(); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (err) {
    note('The microphone is blocked. Allow it in the browser, or tap a sample voice note.');
    return;
  }
  const chunks = [];
  recorder = new MediaRecorder(stream);
  recorder.ondataavailable = (e) => chunks.push(e.data);
  recorder.onstop = async () => {
    const type = recorder.mimeType || 'audio/webm';
    recorder = null;
    stream.getTracks().forEach((t) => t.stop());
    setListening(false);
    mic.classList.add('busy');
    try {
      const res = await fetch(`/api/transcribe${lang ? `?lang=${lang}` : ''}`, { method: 'POST', headers: { 'Content-Type': type }, body: new Blob(chunks, { type }) });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not transcribe');
      if (data.text) sendText(data.text, true);
      else exchange({ type: 'text', text: '', viaVoice: true });
    } catch (err) {
      note(err.message);
    }
    mic.classList.remove('busy');
  };
  setListening(true);
  recorder.start();
}

mic.onclick = () => {
  hush();
  if (useSarvam && window.MediaRecorder) listenWithSarvam();
  else listenInBrowser();
};
$('composer').onsubmit = (e) => {
  e.preventDefault();
  const text = textBox.value;
  textBox.value = '';
  sendText(text, false);
};

// ---------- Header buttons and the guide ----------
$('mute').onclick = () => {
  muted = !muted;
  $('mute').setAttribute('aria-pressed', String(muted));
  if (muted) hush();
};
$('openGuide').onclick = () => $('guide').classList.add('open');
$('closeGuide').onclick = () => $('guide').classList.remove('open');

async function showFeatures() {
  const list = $('features');
  try {
    const { features } = await (await fetch('/api/config')).json();
    useSarvam = features.some((f) => f.id === 'sarvam' && f.set);
    list.textContent = '';
    features.forEach((f) => {
      const li = el('li', '', f.name);
      li.appendChild(document.createElement('br'));
      li.appendChild(el('span', `tag ${f.set ? 'on' : 'off'}`, f.set ? (f.id === 'core' ? 'On · no key needed' : 'On') : `Key not set · ${f.needs}`));
      list.appendChild(li);
    });
  } catch (err) {
    list.textContent = 'Could not load the feature list.';
  }
}

async function start() {
  showFeatures();
  if (window.speechSynthesis) speechSynthesis.getVoices(); // ask early; voices load in the background
  try {
    let saved = null;
    try { saved = localStorage.getItem('sunwai-id'); } catch (err) { /* private window */ }
    const data = await post('/api/session', saved ? { id: saved } : {});
    sessionId = data.id;
    try { localStorage.setItem('sunwai-id', sessionId); } catch (err) { /* private window */ }
    showState(data.state);
    data.replies.forEach(addReply);
    showChips(data.chips);
  } catch (err) {
    note('Could not reach Sunwai. Is the server running?');
  }
}
start();
