'use strict';
// Rule-based understanding of what the farmer said. No AI key needed.
// Handles Hindi and Marathi in Devanagari or Roman letters, mixed with English.

const H = 3600000;
const DAY = 24 * H;
const IST = 5.5 * H;

// Lowercase, turn Devanagari digits into 0-9, drop punctuation and spelling variants.
function norm(text) {
  return String(text || '')
    .normalize('NFD')
    .toLowerCase()
    .replace(/[०-९]/g, (d) => '०१२३४५६७८९'.indexOf(d))
    .replace(/ँ/g, 'ं')
    .replace(/़/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
}
const tokens = (text) => norm(text).split(' ').filter(Boolean);

// A term may be a phrase, and may use * to match any word ending ("ओल*" matches ओले, ओलों).
function terms(list) {
  return list.map((t) => new RegExp(' ' + t.split('*').map(norm).join('[^ ]*') + ' '));
}
const has = (text, list) => {
  const padded = ' ' + norm(text) + ' ';
  return list.some((r) => r.test(padded));
};
const wordSet = (list) => new Set(list.map(norm));

const NUM = {};
[
  ['zero shunya शून्य', 0], ['one ek एक', 1], ['two do don दो दोन', 2], ['three teen tin तीन', 3],
  ['four char chaar चार', 4], ['five paanch panch pach पाँच पाच', 5],
  ['six chhe chhah che saha छह छे छः सहा', 6], ['seven saat sat सात', 7],
  ['eight aath aat आठ', 8], ['nine nau nav नौ नऊ', 9], ['ten das daha दस दहा', 10],
].forEach(([words, n]) => words.split(' ').forEach((w) => { NUM[norm(w)] = n; }));

function numOf(token) {
  if (/^\d+$/.test(token)) return parseInt(token, 10);
  return token in NUM ? NUM[token] : null;
}

// The longest run of spoken or written digits: "4 5 7, 2 1 9" or "चार पाँच सात" -> "457".
function digits(text) {
  let best = '';
  let cur = '';
  for (const t of tokens(text)) {
    const d = /^\d+$/.test(t) ? t : (t in NUM && NUM[t] < 10 ? String(NUM[t]) : null);
    if (d !== null) { cur += d; continue; }
    if (cur.length > best.length) best = cur;
    cur = '';
  }
  if (cur.length > best.length) best = cur;
  return best || null;
}

const YES = terms(['yes', 'yeah', 'yep', 'right', 'correct', 'ok', 'okay', 'haan', 'han', 'ha', 'haa', 'ji',
  'sahi', 'theek', 'thik', 'bilkul', 'ho', 'hoy', 'barobar', 'हाँ', 'हा', 'जी', 'सही', 'ठीक', 'बिलकुल',
  'बिल्कुल', 'हो', 'होय', 'बरोबर']);
const NO = terms(['no', 'nope', 'not', 'wrong', 'incorrect', 'nahi', 'nahin', 'nai', 'galat', 'nako', 'chuk',
  'नहीं', 'नही', 'गलत', 'नाही', 'नको', 'चूक', 'चुकीच*']);

function yesNo(text) {
  if (has(text, NO)) return 'no';
  if (has(text, YES)) return 'yes';
  return null;
}

const LANG_NAMES = {
  hi: terms(['hindi', 'हिंदी', 'हिन्दी']),
  mr: terms(['marathi', 'मराठी']),
  en: terms(['english', 'angrezi', 'inglish', 'इंग्लिश', 'अंग्रेजी', 'इंग्रजी']),
};
function languageName(text) {
  return Object.keys(LANG_NAMES).find((l) => has(text, LANG_NAMES[l])) || null;
}

const MR_WORDS = terms(['आहे', 'झाल*', 'माझ*', 'काल', 'गारपि*', 'गारपी*', 'पाऊस', 'majha', 'majhe', 'majhi',
  'aahe', 'zala', 'zali', 'kaal', 'garpit*']);
const HI_WORDS = terms(['mera', 'meri', 'mere', 'hai', 'kal', 'ole', 'fasal', 'gaya', 'gayi', 'nahi', 'raat']);
// Used when the farmer skips the language question and just starts talking.
function guessLanguage(text) {
  if (has(text, MR_WORDS)) return 'mr';
  if (/[ऀ-ॿ]/.test(text) || has(text, HI_WORDS)) return 'hi';
  return 'en';
}

// What a farmer can claim individually under PMFBY, by reporting within 72 hours:
//  - local damage to a standing crop: hailstorm, landslide, inundation, cloudburst, fire caused by lightning
//  - a cut crop lying spread to dry (up to 14 days after harvest): cyclone, unseasonal rain, hailstorm
//  - wild animal attack: an add-on from Kharif 2026, only in states that have opted in
// Not claimable this way: plain rain on a standing crop, other fires, pests, drought (measured area-wide).
const CUT_CROP = terms(['kati*', 'kaat*', 'cut', 'harvest*', 'कटी*', 'कटाई', 'काट*', 'कापणी', 'कापलेल*', 'काढणी']);
const RAIN = terms(['barish', 'baarish', 'rain*', 'paus', 'pavsa*', 'बारिश', 'बरसात', 'पाऊस', 'पावसा*']);
const CYCLONE = terms(['cyclone*', 'storm*', 'toofan', 'tufan', 'chakravat', 'vadal', 'तूफान', 'चक्रवात', 'चक्रीवादळ', 'वादळ*']);
const FIRE = terms(['fire', 'aag', 'आग']);
const LIGHTNING = terms(['lightning', 'bijli', 'bijlee', 'veej', 'vij', 'बिजली', 'वीज']);
const DAMAGE = [
  ['hail', terms(['hail*', 'ole', 'olon', 'ola', 'olavrishti', 'garpit*', 'garpeet', 'gara', 'ओल*', 'गारपि*', 'गारपी*', 'गारा'])],
  ['landslide', terms(['landslide*', 'bhuskhalan', 'भूस्खलन', 'दरड'])],
  ['cloudburst', terms(['cloudburst', 'cloud burst', 'badal phat*', 'dhagfuti', 'बादल फट*', 'ढगफुटी'])],
  ['animal', terms(['wild animal*', 'nilgai', 'neelgai', 'neel gai', 'boar*', 'suar', 'elephant*', 'hathi', 'monkey*', 'bandar',
    'deer', 'hiran', 'jungli janwar*', 'नीलगाय', 'सूअर', 'हाथी', 'बंदर*', 'हिरण', 'जंगली जानवर*', 'रानडुक्कर*', 'डुक्कर*',
    'हत्ती', 'माकड*', 'वानर*', 'हरीण', 'वन्य प्राण*', 'जंगली प्राण*'])],
  ['flood', terms(['flood*', 'baadh', 'badh', 'jalbharav', 'waterlog*', 'inundat*', 'doob*', 'pani bhar*',
    'बाढ़', 'पानी भर*', 'डूब*', 'पूर', 'पाणी साच*', 'पाणी भर*', 'बुड*'])],
];
function damageType(text) {
  const found = DAMAGE.find(([, list]) => has(text, list));
  if (found && found[0] !== 'flood') return found[0];
  if (has(text, CUT_CROP) && (has(text, RAIN) || has(text, CYCLONE))) return 'postharvest';
  if (found) return found[0];
  if (has(text, FIRE) && has(text, LIGHTNING)) return 'fire';
  return null; // rain alone, another fire, pests: not something to guess into a claim
}

const PARTS = [
  { key: 'morning', hour: 5, rx: terms(['subah', 'savere', 'morning', 'sakali', 'सुबह', 'सवेरे', 'सकाळ*']) },
  { key: 'afternoon', hour: 12, rx: terms(['dopahar', 'dupari', 'afternoon', 'दोपहर', 'दुपार*']) },
  { key: 'evening', hour: 16, rx: terms(['shaam', 'sham', 'evening', 'sandhyakal*', 'शाम', 'संध्याकाळ*']) },
  { key: 'night', hour: 18, rx: terms(['raat', 'ratri', 'ratre', 'night', 'tonight', 'रात*']) },
];
const NOW_WORDS = terms(['abhi', 'just now', 'right now', 'atta', 'अभी', 'आत्ता', 'आत्ताच']);
const DAY_BEFORE = terms(['parso', 'parson', 'parva', 'day before yesterday', 'परसों', 'परवा']);
const YESTERDAY = terms(['kal', 'kaal', 'yesterday', 'last night', 'last evening', 'कल', 'काल']);
const TODAY = terms(['aaj', 'aj', 'today', 'आज']);
const HOUR_UNITS = wordSet(['ghante', 'ghanta', 'ghanton', 'hour', 'hours', 'taas', 'tasanpurvi', 'घंटे', 'घंटा', 'घंटों', 'तास', 'तासांपूर्वी']);
const DAY_UNITS = wordSet(['din', 'day', 'days', 'divas', 'divasanpurvi', 'दिन', 'दिवस', 'दिवसांपूर्वी']);

const dayStart = (now) => Math.floor((now + IST) / DAY) * DAY - IST; // midnight in India

function dayAt(offset, part, now) {
  let at = dayStart(now) - offset * DAY + (part ? part.hour * H : 0);
  let dayOffset = offset;
  if (at > now) { at -= DAY; dayOffset += 1; } // "tonight" said in the morning means last night
  return { at, kind: 'day', dayOffset, part: part ? part.key : null };
}

// When the damage happened. A vague time becomes the EARLIEST likely time,
// so the hours left are never overstated.
function damageTime(text, now) {
  const toks = tokens(text);
  const part = PARTS.find((p) => has(text, p.rx)) || null;
  for (let i = 1; i < toks.length; i += 1) {
    const n = numOf(toks[i - 1]);
    if (n === null) continue;
    if (HOUR_UNITS.has(toks[i])) return { at: now - n * H, kind: 'hoursAgo', n };
    if (DAY_UNITS.has(toks[i])) return dayAt(n, part, now);
  }
  if (has(text, DAY_BEFORE)) return dayAt(2, part, now);
  if (has(text, YESTERDAY)) return dayAt(1, part, now);
  if (has(text, TODAY)) return dayAt(0, part, now);
  if (part) return dayAt(0, part, now);
  if (has(text, NOW_WORDS)) return { at: now, kind: 'now' };
  return null;
}

// Name, crop and district from one spoken sentence. Sunwai cannot look a policy up,
// so these come from the farmer: "मैं अदिति हूं और धौलपुर में रहती हूं" -> name and district.
const CROPS = ['गेहूं', 'धान', 'चावल', 'सोयाबीन', 'कपास', 'बाजरा', 'सरसों', 'चना', 'मक्का', 'गन्ना', 'प्याज', 'मूंग', 'ज्वार',
  'अरहर', 'तूर', 'मूंगफली', 'गहू', 'भात', 'कापूस', 'ऊस', 'कांदा', 'ज्वारी', 'हरभरा', 'wheat', 'rice', 'paddy', 'soybean',
  'cotton', 'mustard', 'gram', 'maize', 'sugarcane', 'onion', 'millet', 'bajra', 'groundnut'];
const NAME_RX = [/मेरा नाम\s+(\S+)/, /माझं नाव\s+(\S+)/, /माझे नाव\s+(\S+)/, /my name is\s+(\S+)/i, /\bi am\s+(\S+)/i,
  /\bi'm\s+(\S+)/i, /मैं\s+(\S+)\s+(?:हूं|हूँ|हू)(?:\s|$|[,।.])/, /मी\s+(\S+)\s+आहे/];
const DISTRICT_RX = [/(?:जिला|ज़िला|जिल्हा)\s+(\S+)\s+(?:है|आहे)/, /district is\s+(\S+)/i,
  /([^\s,।]+)\s+(?:जिला|जिले|ज़िला|ज़िले|जिल्हा|जिल्ह्यात|district)/i, /(?:जिला|ज़िला|जिल्हा|district)\s+(?!है|आहे|is\b)([^\s,।.]+)\s*(?:[,।.]|$)/i,
  /(\S+)\s+(?:में|मध्ये)\s+(?:रहत|राहत)/,
  /(\S+)\s+(?:से|का|की)\s+(?:हूं|हूँ)/, /(?:live in|from)\s+([A-Za-z]+)/i];
const NOT_A_NAME = wordSet(['किसान', 'farmer', 'a', 'शेतकरी', 'यहां', 'here']);
// Words that show a sentence is more than a bare list of name, crop, district.
const LIST_FILLER = wordSet(['is', 'are', 'was', 'my', 'the', 'a', 'an', 'and', 'of', 'in', 'on', 'at', 'i', 'we', 'crop', 'crops', 'field',
  'name', 'district', 'grow', 'from', 'got', 'has', 'have', 'half', 'all', 'whole', 'some', 'damaged', 'destroyed', 'ruined', 'hail',
  'rain', 'flood', 'last', 'night', 'today', 'yesterday', 'की', 'का', 'के', 'है', 'हैं', 'था', 'थी', 'फसल', 'खेत', 'में', 'मेरा', 'मेरी',
  'और', 'जिला', 'नाम', 'हो', 'गई', 'गया', 'खराब', 'आधा', 'पूरा', 'कल', 'आज', 'रात', 'ओले', 'आहे', 'पीक', 'माझं', 'माझे', 'आणि', 'शेत',
  'जिल्हा', 'नाव', 'झालं', 'झाला', 'अर्धं', 'काल']);
function details(text) {
  const raw = String(text || '');
  const clean = (v) => v.replace(/[,.।!?]+$/g, '');
  const firstMatch = (list) => { for (const rx of list) { const m = raw.match(rx); if (m) return clean(m[1]); } return null; };
  const out = {};
  const name = firstMatch(NAME_RX);
  if (name && !NOT_A_NAME.has(norm(name))) out.name = name;
  const district = firstMatch(DISTRICT_RX);
  if (district && district !== name) out.district = district;
  const toks = tokens(raw);
  const crop = CROPS.find((c) => toks.includes(norm(c)));
  if (crop) out.crop = crop;
  // A plain list, with or without commas: "Ramesh Patil, wheat, Nashik".
  // What comes before the crop is the name, what comes after is the district.
  if (crop && !out.name && !out.district) {
    const words = raw.split(/[\s,।.!?]+/).filter(Boolean);
    const at = words.findIndex((w) => norm(w) === norm(crop));
    const before = words.slice(0, at);
    const after = words.slice(at + 1);
    const plain = (list) => list.length >= 1 && list.length <= 3 && !yesNo(list.join(' '))
      && list.every((w) => !LIST_FILLER.has(norm(w)) && numOf(norm(w)) === null);
    if (at > 0 && plain(before) && plain(after)) { out.name = before.join(' '); out.district = after.join(' '); }
  }
  return out;
}

// "मेरी फोटो दिखाओ", "where is my file": a thing saved, plus asking for it back.
const SAVED = terms(['photo*', 'file', 'record', 'proof', 'फोटो', 'फाइल', 'रिकॉर्ड', 'सबूत', 'पुरावा']);
const WANT = terms(['show', 'give', 'see', 'where', 'my', 'send', 'मेरी', 'मेरा', 'मेरे', 'दिखा*', 'चाहिए', 'कहां', 'वापस', 'देखन*',
  'माझ*', 'दाखव*', 'पाहिजे', 'हव*', 'कुठे', 'परत', 'dikha*', 'chahiye', 'kahan', 'meri', 'mera']);
const wantsFile = (text) => has(text, SAVED) && has(text, WANT);

const simple = (list) => { const rx = terms(list); return (text) => has(text, rx); };

module.exports = {
  norm, tokens, digits, details, yesNo, wantsFile,
  mentionsRain: (text) => has(text, RAIN),
  // Real-life replies that are not an answer to the question, but must not hit a dead end.
  mentionsBank: simple(['bank*', 'loan', 'kcc', 'karz', 'karj', 'credit card', 'बैंक*', 'लोन', 'केसीसी', 'कर्ज*', 'ऋण', 'क्रेडिट कार्ड', 'बँक*']),
  callFailed: simple(['nahi laga', 'nahi lag raha', 'not connect*', 'busy', 'no answer', 'did not connect', 'didn t connect', 'cut off',
    'नहीं लगा', 'नहीं लग रहा', 'नहीं लगता', 'व्यस्त', 'बिजी', 'नहीं उठा*', 'कट गया', 'लागला नाही', 'लागत नाही', 'उचलला नाही']),
  noNumberGiven: simple(['no number', 'didn t give', 'did not give', 'not given', 'नंबर नहीं दिया', 'नंबर नहीं मिला', 'नंबर नहीं बताया',
    'नंबर दिला नाही', 'क्रमांक दिला नाही', 'नंबर मिळाला नाही', 'number nahi diya', 'number nahi mila']),
  asksWhenPaid: simple(['when will', 'how long', 'how many days', 'kab mil*', 'kab aayega', 'kitne din', 'कब मिल*', 'कब आएगा', 'कब तक', 'कितने दिन',
    'कधी मिळ*', 'किती दिवस', 'कधी येणार']),
  mentionsPhoto: simple(['photo*', 'फोटो']),
  mentionsCutCrop: (text) => has(text, CUT_CROP), languageName, guessLanguage, damageType, damageTime,
  isReset: simple(['reset', 'restart', 'रीसेट', 'फिर से शुरू', 'पुन्हा सुरू']),
  isStatus: simple(['status', 'स्टेटस', 'स्थिति', 'स्थिती']),
  isDone: simple(['done', 'bas', 'enough', 'finished', 'ho gaya', 'zala', 'zale', 'बस', 'हो गया', 'झाल*']),
  isUnsure: simple(['not sure', 'don t know', 'dont know', 'no idea', 'pata nahi', 'pata nahin', 'maloom nahi', 'malum nahi',
    'mahit nahi', 'पता नहीं', 'मालूम नहीं', 'माहीत नाही', 'माहित नाही']),
  isSkip: simple(['skip', 'later', 'baad me*', 'nantar', 'बाद में', 'नंतर']),
  saysPaid: simple(['paid', 'received', 'paisa mil*', 'paise mil*', 'पैसा मिल*', 'पैसे मिल*', 'पैसे मिळ*']),
  saysDecided: simple(['decided', 'approved', 'rejected', 'manzoor', 'मंजूर', 'फैसला', 'निर्णय', 'खारिज', 'नाकार*']),
  saysSurveyor: simple(['survey*', 'सर्वे*', 'सर्व्हे*']),
  saysStuck: simple(['escalate', 'complaint', 'shikayat', 'takrar', 'nobody', 'no one', 'शिकायत', 'तक्रार', 'कोणीच']),
  H, DAY,
};
