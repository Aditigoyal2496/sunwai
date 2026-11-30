'use strict';
const test = require('node:test');
const assert = require('node:assert');
const nlu = require('../src/nlu');
const engine = require('../src/engine');
const pages = require('../src/pages');

const NOW = Date.UTC(2026, 10, 27, 4, 30); // 27 Nov 2026, 10:00 am in India
const HOUR = 3600000;
const PHOTO = { type: 'photo', image: 'data:image/jpeg;base64,AAAA' };
const PIN = { type: 'location', lat: 26.9, lng: 75.8 };

const urls = (result) => result.replies.flatMap((r) => (r.links || []).map((l) => l.url));
function chat(lines, start = NOW) {
  const s = engine.newSession('t1', start);
  let last = engine.handle(s, { type: 'start' }, start);
  for (const line of lines) {
    const input = typeof line === 'string' ? { type: 'text', text: line, viaVoice: true } : line;
    last = engine.handle(s, input, start);
  }
  return { s, last, text: last.replies.map((r) => r.text).join(' | ') };
}
// Everything up to the insurance question, in English, and the proof that follows it.
const START = ['English', 'Hail flattened half my wheat last night', 'yes'];
const PROOF = [PHOTO, PHOTO, PIN];
// Policy number, then who the farmer is, each confirmed by read-back.
const POLICY = ['457219', 'yes', 'My name is Ramesh, wheat, Jaipur district', 'yes', 'about half the field'];
const script = (out) => out.replies.find((r) => r.kind === 'script');

test('spoken digits in three languages', () => {
  assert.equal(nlu.digits('My policy number is 4 5 7, 2 1 9'), '457219');
  assert.equal(nlu.digits('मेरा नंबर चार पाँच सात दो एक नौ है'), '457219');
  assert.equal(nlu.digits('माझा नंबर ४५७ २१९ आहे'), '457219');
  assert.equal(nlu.digits('hello there'), null);
});

test('vague damage time becomes the earliest likely time', () => {
  assert.equal((NOW - nlu.damageTime('kal raat ole gire', NOW).at) / HOUR, 16); // 6 pm yesterday
  assert.equal((NOW - nlu.damageTime('काल रात्री गारपीट झाली', NOW).at) / HOUR, 16);
  assert.equal((NOW - nlu.damageTime('it hailed last night', NOW).at) / HOUR, 16);
  assert.equal((NOW - nlu.damageTime('परसों बाढ़ आई', NOW).at) / HOUR, 58); // midnight, two days ago
  assert.equal((NOW - nlu.damageTime('3 ghante pehle', NOW).at) / HOUR, 3);
  assert.equal(nlu.damageTime('ole gire', NOW), null);
});

test('damage types', () => {
  assert.equal(nlu.damageType('कल रात ओलों से फसल गिर गई'), 'hail');
  assert.equal(nlu.damageType('khet mein pani bhar gaya'), 'flood');
  assert.equal(nlu.damageType('कटी हुई फसल पर बारिश हो गई'), 'postharvest');
  assert.equal(nlu.damageType('sab theek hai'), null);
  assert.equal(nlu.damageType('बादल फटने से खेत बह गया'), 'cloudburst');
  assert.equal(nlu.damageType('नीलगाय ने फसल खा ली'), 'animal');
  assert.equal(nlu.damageType('बिजली गिरने से खेत में आग लग गई'), 'fire');
  assert.equal(nlu.damageType('cyclone hit my cut paddy'), 'postharvest');
  // Not claimable by one farmer, so never turned into a claim:
  assert.equal(nlu.damageType('khet mein aag lag gayi'), null);
  assert.equal(nlu.damageType('bahut barish hui'), null);
  assert.equal(nlu.damageType('चूहे खा गए'), null);
});

test('full flow in Hindi: damage, insurance, policy, proof, call script and case file', () => {
  const { s, last, text } = chat(['Hindi', 'कल रात ओलों से मेरी आधी गेहूं की फसल गिर गई', 'हाँ']);
  assert.match(text, /क्या आपने फसल बीमा कराया है/);
  assert.equal(last.state.hoursLeft, null); // no deadline until we know there is insurance
  const run = (l) => engine.handle(s, typeof l === 'string' ? { type: 'text', text: l } : l, NOW);
  assert.match(run('हाँ').replies[0].text, /पॉलिसी नंबर बोलिए.*56 घंटे बचे/);
  assert.match(run('मेरा पॉलिसी नंबर 4 5 7 2 1 9 है').replies[0].text, /पॉलिसी नंबर 457 219। क्या यह सही है/);
  assert.match(run('हाँ').replies[0].text, /नाम, फसल और जिला/);
  assert.match(run('मेरा नाम रमेश है, गेहूं, जयपुर जिला').replies[0].text, /रमेश जी, गेहूं, जयपुर। सब सही है/);
  assert.match(run('हाँ').replies[0].text, /कितने खेत में नुकसान हुआ/);
  assert.match(run('करीब आधा खेत').replies[0].text, /2 या 3 फोटो भेज दीजिए/);
  run(PHOTO); run(PHOTO);
  const call = run(PIN);
  assert.match(call.replies.map((r) => r.text).join(' '), /बीमा की रसीद, बैंक पासबुक, और खेत का खसरा नंबर/);
  assert.equal(script(call).tel, '14447');
  assert.match(script(call).text, /मेरा नाम रमेश है.*नुकसान वाला हिस्सा: करीब आधा खेत।/);
  run('मेरा शिकायत नंबर 3 0 2 1 8 8 4 5 है');
  const end = run('हाँ');
  assert.equal(s.c.complaintNo, '30218845');
  assert.ok(urls(end).includes('/case/t1'));
  assert.ok(end.replies.every((r) => r.text), 'no reply is a bare link');
  assert.equal(end.state.hoursLeft, null);
  const html = pages.caseFile(s);
  assert.match(html, /302 188 45/);
  assert.match(html, /Within 72 hours<\/dt><dd>hail: <span class="ok">Yes/);
  assert.match(pages.letter(s, NOW), /शिकायत नंबर 302 188 45/);
});

test('"my crop is destroyed" as the first message starts from the damage', () => {
  const { s, text } = chat(['कल रात ओलों से मेरी फसल गिर गई, अब क्या करूं']);
  assert.equal(s.lang, 'hi');
  assert.match(text, /कल रात ओले से फसल को नुकसान हुआ/);
  assert.match(chat(['Marathi', 'काल रात्री गारपिटीने माझं सोयाबीन पडलं']).text, /काल रात्री गारपिटीमुळे पिकाचं नुकसान झालं/);
});

test('not sure about insurance: asks about a crop loan, then saves proof while they look', () => {
  assert.match(chat([...START, 'not sure']).text, /crop loan or a Kisan Credit Card.*56 hours left/);
  assert.match(chat([...START, 'पता नहीं']).text, /Kisan Credit Card/);
  const loan = chat([...START, 'not sure', 'yes']);
  assert.match(loan.text, /may be insured.*send 2 or 3 photos/);
  const waiting = chat([...START, 'not sure', 'yes', ...PROOF]);
  assert.equal(waiting.s.step, 'policy');
  assert.match(chat([...START, 'not sure', 'yes', ...PROOF, 'later']).text, /proof is saved/);
  const found = chat([...START, 'not sure', 'yes', PHOTO, 'I found it, 457219', 'yes', POLICY[2], 'yes', POLICY[4]]);
  assert.equal(found.s.step, 'photos'); // back to the proof after the number
});

test('no insurance: still saves a damage record, with no deadline', () => {
  const mid = chat([...START, 'no']);
  assert.match(mid.text, /still save a record.*send 2 or 3 photos/);
  const { s, last, text } = chat([...START, 'no', ...PROOF]);
  assert.match(text, /no claim to file/);
  assert.ok(urls(last).includes('/case/t1'));
  assert.equal(last.state.hoursLeft, null);
  assert.match(pages.caseFile(s), /Crop damage record/);
  const found = engine.handle(s, { type: 'text', text: 'I found it, 457219' }, NOW);
  assert.match(found.replies[0].text, /Policy number 457 219\. Is this right/);
  assert.equal(found.state.hoursLeft, 56);
});

test('who the farmer is: taken from their own words, asking only for what is missing', () => {
  assert.deepEqual(nlu.details('मैं अदिति हूं और मैं धौलपुर में रहती हूं'), { name: 'अदिति', district: 'धौलपुर' });
  assert.deepEqual(nlu.details('My name is Kavita, cotton, Wardha district'), { name: 'Kavita', district: 'Wardha', crop: 'cotton' });
  // Offering details instead of "yes" to the policy read-back is accepted, not rejected.
  const { s, text } = chat(['Hindi', 'कल रात ओले पड़े', 'हाँ', 'हाँ', '4 5 7 2 1 9', 'मैं अदिति हूं और मैं धौलपुर में रहती हूं']);
  assert.match(text, /कौन सी फसल थी/);
  const run = (t) => engine.handle(s, { type: 'text', text: t }, NOW).replies.map((r) => r.text).join(' | ');
  assert.match(run('सरसों'), /अदिति जी, सरसों, धौलपुर। सब सही है/);
  assert.match(run('नहीं, जिला भरतपुर है'), /अदिति जी, सरसों, भरतपुर/);
  assert.match(run('हाँ'), /कितने खेत में नुकसान हुआ/);
  assert.match(pages.caseFile(s), /<dd>अदिति<\/dd>.*As stated by the farmer/s);
  // If the all-in-one question fails, Sunwai asks one fact at a time.
  const slow = chat([...START, 'yes', '998877', 'yes', 'umm okay sure', 'Kavita', 'cotton', 'Wardha']);
  assert.match(slow.text, /Kavita, cotton, Wardha\. Is that right/);
});

test('re-asks only the missing or wrong part', () => {
  assert.match(chat(['English', 'hail destroyed my wheat']).text, /When did it happen/);
  assert.match(chat(['English', 'hail hit my wheat last night', 'no, the day before yesterday']).text,
    /hail the day before yesterday damaged your crop/);
});

test('unclear input is never guessed, and the question is repeated only the second time', () => {
  const once = chat(['English', 'umm']);
  assert.equal(once.last.replies.length, 2); // "I heard" and the apology, nothing else
  assert.match(once.text, /couldn't hear that properly/);
  assert.equal(once.s.c.incidents.length, 0);
  assert.match(chat(['English', 'umm', 'what']).text, /tap a button.*what happened to your crop/);
  assert.match(chat(['English', 'tell me the nearest bank to me']).text, /only help with crop damage/);
});

test('switches language on request and restarts on reset', () => {
  const sw = chat(['Hindi', 'Marathi mein bolo']);
  assert.equal(sw.s.lang, 'mr');
  assert.match(sw.text, /पिकाला काय झालं/);
  const re = chat([...START, 'yes', '457219', 'reset']);
  assert.equal(re.s.step, 'language');
  assert.equal(re.s.policy, null);
});

test('past the deadline it says so and still helps report', () => {
  const { s, text } = chat(['English', 'hail 4 days ago', 'yes', 'yes']);
  assert.match(text, /72 hours have passed/);
  [...POLICY, PHOTO, PHOTO, PIN, '30218845', 'yes'].forEach((l) => (
    engine.handle(s, typeof l === 'string' ? { type: 'text', text: l } : l, NOW)));
  assert.match(pages.caseFile(s), /Within 72 hours<\/dt><dd>hail: <span class="late">No/);
});

test('follow-up: status, surveyor visit, and a complaint letter when stuck', () => {
  const { s } = chat([...START, 'yes', ...POLICY, ...PROOF, '30218845', 'yes']);
  const say = (text) => engine.handle(s, { type: 'text', text }, NOW + 240 * HOUR).replies.map((r) => r.text).join(' | ');
  assert.match(say('status'), /reported\. Complaint number 302 188 45/);
  assert.match(say('the surveyor came today'), /surveyor visited/);
  assert.match(say('nobody has come yet'), /grievance committee/);
});

test('the hours left are said once, not on every message', () => {
  const { s, text } = chat(['English', 'hail last night', 'yes', 'yes']);
  assert.match(text, /56 hours left/);
  const photo = engine.handle(s, PHOTO, NOW);
  assert.doesNotMatch(photo.replies.map((r) => r.text).join(' '), /hours left/);
  assert.equal(photo.state.hoursLeft, 56); // still shown in the header
  const later = engine.handle(s, PHOTO, NOW + HOUR);
  assert.match(later.replies.map((r) => r.text).join(' '), /55 hours left/);
});

test('damage this claim does not cover: names what is covered, then says so plainly', () => {
  const first = chat(['Hindi', 'रात में चूहे खा गए']);
  assert.match(first.text, /ओले, खेत में पानी भरने.*इनमें से क्या हुआ था/);
  assert.match(chat(['Hindi', 'रात में चूहे खा गए', 'इनमें से कुछ नहीं, चूहे खा गए']).text, /खुद नहीं कर सकते.*14447 पर पूछिए/);
  assert.match(chat(['English', 'nilgai ate my crop last night', 'yes']).text, /only in some states/);
  assert.match(chat(['Hindi', 'रात में चूहे खा गए', 'ओले गिरे थे']).text, /ओले से फसल को नुकसान/);
});

test('two kinds of damage are combined, each with its own 72 hours', () => {
  const { s, text } = chat(['Hindi', '3 दिन पहले पानी भर गया था', 'हां और थोड़ा सा ओले भी पड़ गए कल रात को']);
  assert.match(text, /3 दिन पहले पानी भरने से, और कल रात ओले से फसल को नुकसान हुआ/);
  const run = (l) => engine.handle(s, typeof l === 'string' ? { type: 'text', text: l } : l, NOW);
  run('हाँ');
  const insured = run('हाँ');
  assert.equal(insured.state.hoursLeft, 56); // the hail can still be reported in time
  assert.match(insured.replies[0].text, /56 घंटे बचे हैं। पुराने नुकसान के 72 घंटे निकल चुके हैं/);
  ['457219', 'हाँ', 'मेरा नाम रमेश है, गेहूं, जयपुर जिला', 'हाँ', 'पूरा खेत', PHOTO, PHOTO].forEach(run);
  assert.match(script(run(PIN)).text, /गेहूं की फसल को 24 नवंबर को पानी भरने से और 26 नवंबर को ओले से नुकसान हुआ है/);
  ['30218845', 'हाँ'].forEach(run);
  assert.match(pages.caseFile(s), /flooding: <span class="late">No<\/span><br>hail: <span class="ok">Yes/);
});

test('"no, it was flooding" corrects the cause instead of adding a second one', () => {
  const { s } = chat(['English', 'hail last night', 'no, the field flooded']);
  assert.deepEqual(s.c.incidents.map((i) => i.type), ['flood']);
});

test('district at the end of a sentence is heard, and "yes" is never taken as a fact', () => {
  const d = nlu.details('मेरा नाम सीता देवी है, गेहूं की फसल है, जिला भरतपुर');
  assert.deepEqual([d.name, d.crop, d.district], ['सीता', 'गेहूं', 'भरतपुर']);
  assert.equal(nlu.details('भरतपुर जिला है').district, 'भरतपुर');
  const { s } = chat(['Hindi', 'कल रात ओले पड़े', 'हाँ', 'हाँ', '457219', 'हाँ', 'मेरा नाम सीता है, गेहूं', 'हाँ']);
  assert.equal(s.person.district, undefined);
});

test('a farmer who comes back gets the file again, and can ask for the photos by voice', () => {
  const { s } = chat(['Hindi', 'कल रात ओले पड़े', 'हाँ', 'हाँ']);
  const back = engine.handle(s, { type: 'resume' }, NOW + 2 * nlu.H);
  assert.match(back.replies[0].text, /स्वागत/);
  assert.ok(urls(back).includes(`/case/${s.id}`));
  const ask = engine.handle(s, { type: 'text', text: 'मेरी फोटो दिखाओ' }, NOW + 2 * nlu.H);
  assert.ok(urls(ask).includes(`/case/${s.id}`));
  assert.equal(nlu.wantsFile('फोटो भेज दी'), false);
});

test('after the case file, Sunwai points to the official app and website', () => {
  const { s } = chat(['Hindi', 'कल रात ओले पड़े', 'हाँ', 'हाँ', '457219', 'हाँ', 'मेरा नाम सीता है, गेहूं, जिला भरतपुर', 'हाँ', 'आधा खेत']);
  engine.handle(s, { type: 'photo', image: 'x' }, NOW); engine.handle(s, { type: 'photo', image: 'x' }, NOW);
  engine.handle(s, { type: 'location', lat: 27, lng: 77 }, NOW);
  engine.handle(s, { type: 'text', text: '30218845' }, NOW);
  const end = engine.handle(s, { type: 'text', text: 'हाँ' }, NOW);
  const links = urls(end);
  assert.ok(links.some((l) => l.includes('pmfby.gov.in')) && links.some((l) => l.includes('play.google.com')));
});

test('"it also rained today" asks one question and never overwrites or repeats the hail report', () => {
  const rain = chat(['Hindi', 'कल रात ओले पड़े', 'आज थोड़ी बारिश भी हो गई']);
  assert.equal(rain.s.c.incidents.length, 1);
  assert.equal(rain.s.c.incidents[0].when.dayOffset, 1); // still last night, not today
  assert.match(rain.text, /क्या बारिश से खेत में पानी भर गया/);
  assert.doesNotMatch(rain.text, /मैंने ठीक समझा/); // the read-back is not said again
  // "No, it did not flood": the hail report stands and the conversation moves on.
  const no = chat(['Hindi', 'कल रात ओले पड़े', 'आज थोड़ी बारिश भी हो गई', 'नहीं, पानी नहीं भरा']);
  assert.deepEqual(no.s.c.incidents.map((i) => i.type), ['hail']);
  assert.equal(no.s.step, 'insurance');
  assert.match(no.text, /कल रात ओले से नुकसान.*फसल बीमा/s);
  // "Yes, the field flooded": flooding is added, dated today, and both are read back once.
  const yes = chat(['Hindi', 'कल रात ओले पड़े', 'आज थोड़ी बारिश भी हो गई', 'हाँ, खेत में पानी भर गया']);
  assert.deepEqual(yes.s.c.incidents.map((i) => [i.type, i.when.dayOffset]), [['hail', 1], ['flood', 0]]);
  assert.equal(yes.s.step, 'damage_confirm');
  assert.equal(chat(['Hindi', 'कल रात ओले पड़े', 'आज बारिश भी हुई', 'हाँ']).s.step, 'rain_confirm');
  assert.deepEqual(chat(['Hindi', 'कल रात ओले पड़े', 'आज बारिश भी हुई', 'कटी हुई फसल भीग गई']).s.c.incidents.map((i) => i.type), ['hail', 'postharvest']);
});

test('real-life replies get a real answer, not a dead end', () => {
  const D = ['Hindi', 'कल रात ओले पड़े', 'हाँ'];
  const bank = chat([...D, 'शायद बैंक वालों ने करवाया था']);
  assert.equal(bank.s.insured, 'unsure');
  assert.equal(bank.s.step, 'photos');
  const names = chat([...D, 'हाँ', '457219', 'हाँ', 'सीता देवी', 'गेहूं', 'भरतपुर']);
  assert.deepEqual(names.s.person, { name: 'सीता देवी', crop: 'गेहूं', district: 'भरतपुर' });
  const call = [...D, 'हाँ', '457219', 'हाँ', 'मेरा नाम सीता है, गेहूं, जिला भरतपुर', 'हाँ', 'आधा खेत', PHOTO, PHOTO, PIN];
  assert.match(chat([...call, 'फोन नहीं लगा']).text, /फिर कोशिश कीजिए/);
  assert.match(chat([...call, 'उन्होंने नंबर नहीं दिया']).text, /मेरा शिकायत नंबर क्या है/);
  assert.match(chat([...call, 'बाद में बताऊंगी']).text, /जब भी शिकायत नंबर मिले/);
  const paid = chat([...call, '30218845', 'हाँ', 'पैसा कब मिलेगा']);
  assert.match(paid.text, /वादा कभी नहीं करती/);
  assert.equal(paid.s.c.status, 'reported');
});

test('English: "last night" means yesterday, and "district Bharatpur" is heard', () => {
  const H = 3600 * 1000;
  const evening = Date.UTC(2026, 10, 30, 14, 0); // 30 Nov 2026, 7:30 pm in India
  const last = nlu.damageTime('Hail last night destroyed my wheat crop', evening);
  assert.equal(last.dayOffset, 1);
  assert.equal(Math.round((evening - last.at) / H * 10) / 10, 25.5); // yesterday 6 pm, not today 6 pm
  assert.equal(nlu.damageTime('it hailed yesterday', evening).dayOffset, 1);
  assert.equal(nlu.damageTime('hail tonight', evening).dayOffset, 0);
  const d = nlu.details('My name is Sita Devi, wheat, district Bharatpur');
  assert.deepEqual([d.name, d.crop, d.district], ['Sita', 'wheat', 'Bharatpur']);
  assert.equal(nlu.details('my district is Bharatpur').district, 'Bharatpur');
  assert.equal(nlu.details('I live in Bharatpur district').district, 'Bharatpur');
  const { s } = chat(['English', 'Hail last night destroyed my wheat crop', 'yes', 'yes', '4 5 7 2 1 9', 'yes',
    'My name is Sita Devi, wheat, district Bharatpur', 'yes', 'half the field'], evening);
  assert.equal(s.step, 'photos');
  assert.equal(s.person.district, 'Bharatpur');
});

test('a plain list "name, crop, district" is understood, with or without commas', () => {
  const list = (t) => { const d = nlu.details(t); return [d.name, d.crop, d.district]; };
  assert.deepEqual(list('Ramesh Patil, wheat, Nashik'), ['Ramesh Patil', 'wheat', 'Nashik']);
  assert.deepEqual(list('Ramesh Patil wheat Nashik'), ['Ramesh Patil', 'wheat', 'Nashik']);
  assert.deepEqual(list('सीता देवी, गेहूं, भरतपुर'), ['सीता देवी', 'गेहूं', 'भरतपुर']);
  assert.deepEqual(list('कविता कापूस वर्धा'), ['कविता', 'कापूस', 'वर्धा']);
  // Ordinary sentences are not mistaken for a list.
  assert.deepEqual(list('गेहूं की फसल है'), [undefined, 'गेहूं', undefined]);
  assert.deepEqual(list('my wheat crop'), [undefined, 'wheat', undefined]);
  assert.deepEqual(list('yes wheat'), [undefined, 'wheat', undefined]);
  assert.deepEqual(list('मेरा नाम सीता देवी है, गेहूं की फसल है, जिला भरतपुर'), ['सीता', 'गेहूं', 'भरतपुर']);
  const { s } = chat(['English', 'hail last night', 'yes', 'yes', '457219', 'yes', 'Ramesh Patil, wheat, Nashik']);
  assert.equal(s.step, 'details_confirm');
  assert.deepEqual(s.person, { name: 'Ramesh Patil', crop: 'wheat', district: 'Nashik' });
});

test('a complaint number given at the area question is not saved as the area', () => {
  const upTo = ['English', 'hail last night', 'yes', 'yes', '457219', 'yes', 'Ramesh Patil, wheat, Nashik', 'yes'];
  const early = chat([...upTo, 'I already called, my complaint number is 30218845']);
  assert.equal(early.s.step, 'area');
  assert.equal(early.s.c.area, null);
  assert.match(early.text, /complaint number in a moment/);
  const then = chat([...upTo, 'I already called, my complaint number is 30218845', 'two bigha']);
  assert.equal(then.s.c.area, 'two bigha');
  assert.equal(then.s.step, 'photos');
  assert.equal(chat([...upTo, 'half the field']).s.step, 'photos');
});
