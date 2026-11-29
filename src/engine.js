'use strict';
// The Sunwai conversation: one core flow, step by step. Proof first, paperwork second.
// language -> what happened -> "do you have crop insurance?"
//   yes      -> policy number -> photos -> location -> call 14447 -> complaint number -> case file -> follow-up
//   not sure -> "did you take a crop loan?" -> how to find the policy number; proof is saved meanwhile
//   no       -> photos -> location -> a damage record to keep
const nlu = require('./nlu');
const { M, damagePhrase, chipsFor } = require('./messages');

const WINDOW_HOURS = 72; // PMFBY: local damage must be reported within 72 hours of the damage
const MAX_PHOTOS = 4;

const FACTS = ['name', 'crop', 'district'];

function newSession(id, now) {
  return {
    id, lang: null, step: 'language', fails: 0, createdAt: now,
    insured: null, // null, 'yes', 'unsure' or 'no'
    policy: null, person: {}, asking: null, oneByOne: false, detailsOk: false, proofDone: false, saidHours: null,
    c: { incidents: [], words: [], area: null, damageAt: null, savedAt: null, photos: [], location: null,
      pendingNo: null, complaintNo: null, reportedAt: null, status: 'draft', letterAt: null },
    events: [],
  };
}

// Who the farmer is. Sunwai has no access to insurer records, so the name, crop and
// district are whatever the farmer said and confirmed. The insurer verifies them on the call.
function farmer(s) {
  return s.detailsOk ? Object.assign({ policy: s.policy, area: s.c.area }, s.person) : null;
}

// Whole hours left to report. The deadline only applies to an insured farmer, so this is
// null until Sunwai knows there is (or may be) insurance, and again after reporting.
function hoursLeft(s, now) {
  if (!s.c.damageAt || s.c.reportedAt || !s.insured || s.insured === 'no') return null;
  const all = hoursEach(s, now);
  const open = all.filter((h) => h > 0);
  return open.length ? Math.min(...open) : Math.max(...all);
}
// A farmer may report more than one kind of damage. Each has its own 72 hours.
function hoursEach(s, now) {
  return s.c.incidents.map((i) => Math.floor((i.when.at + WINDOW_HOURS * nlu.H - now) / nlu.H));
}

function handle(s, input, now = Date.now()) {
  const out = [];
  const t = () => M[s.lang || 'en'];
  const push = (m, extra) => out.push(Object.assign({}, typeof m === 'string' ? { text: m } : m, extra));
  const say = (key, ...args) => push(t()[key](...args));
  const log = (what) => s.events.push({ at: now, what });
  const go = (step) => { s.step = step; s.fails = 0; };
  const longNumber = (text) => { const d = nlu.digits(text); return d && d.length >= 4 ? d : null; };

  // Ask the question for the current step.
  function ask() {
    const c = s.c;
    switch (s.step) {
      case 'language': return say('askLanguage');
      case 'damage': return say('askDamage');
      case 'damage_confirm': return say('damageReadback', damagePhrase(s.lang, c.incidents));
      case 'photos': return say('askPhotos');
      case 'location': return say('askLocation');
      case 'insurance': return say('askInsurance');
      case 'loan': return say('askLoan');
      case 'policy': return say('askPolicy');
      case 'policy_confirm': return say('numberReadback', s.policy);
      case 'details': {
        const missing = FACTS.filter((k) => !s.person[k]);
        if (missing.length === 3 && !s.oneByOne) { s.asking = null; return say('askDetails'); }
        [s.asking] = missing; // ask only for what is still missing, one fact at a time
        return say({ name: 'askName', crop: 'askCrop', district: 'askDistrict' }[s.asking]);
      }
      case 'details_confirm': return say('detailsReadback', s.person);
      case 'area': return say('askArea');
      case 'complaint': return say('askComplaint');
      case 'complaint_confirm': return say('complaintReadback', c.pendingNo);
      default: return say(s.insured === 'no' ? 'followUninsured' : 'followHint');
    }
  }
  // Unclear input: never guess. Say so; repeat the question only if it happens twice.
  // A clear sentence about something else ("where is the nearest bank?") gets an honest answer.
  function unclear() {
    s.fails += 1;
    say(nlu.tokens(input.text).length >= 3 ? 'offTopic' : 'unclear');
    if (s.fails < 2) return; // the question is still on screen: don't repeat it the first time
    say('tapHelp');
    ask();
  }

  // Keep what we understood, add to it, and ask only for the part that is still missing.
  // "Hail last night" then "and the field flooded too" becomes two kinds of damage, not a replacement.
  function takeDamage(text, correcting) {
    const type = nlu.damageType(text);
    const when = nlu.damageTime(text, now);
    if (!type && !when) return false;
    const list = s.c.incidents;
    const last = list[list.length - 1];
    const same = type && list.find((i) => i.type === type);
    s.c.words.push(text);
    if (same) {
      if (when) same.when = when; // same damage again: only the time can change
    } else if (type && last && (!last.type || correcting)) {
      last.type = type; // filling in the cause, or "no, not hail, it was flooding"
      if (when) last.when = when;
    } else if (type) {
      list.push({ type, when: when || null });
    } else {
      const target = list.find((i) => !i.when) || last;
      if (target) target.when = when;
      else list.push({ type: null, when });
    }
    if (list.some((i) => !i.type)) say('askDamageWhat');
    else if (list.some((i) => !i.when)) say('askDamageWhen');
    else { go('damage_confirm'); ask(); }
    return true;
  }

  function takePolicy(number) {
    s.policy = number;
    s.insured = 'yes';
    go('policy_confirm');
    ask();
  }

  function sendCallScript() {
    const f = farmer(s);
    const what = damagePhrase(s.lang, s.c.incidents, true);
    go('complaint');
    say('keepReady'); // the officer will ask for these; Sunwai does not collect them
    say('callIntro');
    push(f ? t().callScript(f, what) : t().callScriptPlain(s.policy, what), { kind: 'script', tel: '14447' });
    ask();
  }

  // No insurance: there is no claim to file, but a dated record of the damage is still worth keeping.
  function noInsurance() {
    s.insured = 'no';
    log('Farmer says there is no crop insurance');
    say('okNoInsurance');
    afterInsurance();
  }

  // Once the insurance question is settled: collect the proof, then move to the call.
  function afterInsurance() {
    if (!s.proofDone) { go('photos'); return ask(); }
    if (s.insured === 'no') {
      go('done');
      say('noInsurance');
      push({ text: t().recordLink(), speak: '' }, { link: `/case/${s.id}` });
      return ask();
    }
    if (s.policy && s.detailsOk) return sendCallScript();
    go('policy');
    return ask();
  }
  function proofDone() {
    s.proofDone = true;
    afterInsurance();
  }

  const steps = {
    language(text) {
      const named = nlu.languageName(text);
      const lang = named || (nlu.tokens(text).length >= 3 ? nlu.guessLanguage(text) : null);
      if (!lang) return unclear();
      s.lang = lang;
      go('damage');
      say('langSet');
      // "My crop is destroyed, what do I do?" as the very first message: start from there.
      if (!named && takeDamage(text)) return null;
      return ask();
    },
    damage(text) {
      if (takeDamage(text)) return null;
      // We know when, but the cause is not one this claim covers ("rats ate it"): say so plainly.
      if (s.c.incidents.some((i) => i.when && !i.type)) return say('notCovered');
      return unclear();
    },
    damage_confirm(text) {
      const answer = nlu.yesNo(text);
      // "no, it was the day before" fixes only that part; "yes, and hail too" adds to it.
      if (takeDamage(text, answer === 'no')) return null;
      if (answer === 'no') {
        Object.assign(s.c, { incidents: [], words: [] });
        go('damage');
        return say('askDamageAgain');
      }
      if (answer !== 'yes') return unclear();
      s.c.damageAt = Math.min(...s.c.incidents.map((i) => i.when.at));
      s.c.savedAt = now;
      log('Damage report saved');
      go('insurance');
      say('proofSaved');
      if (s.c.incidents.some((i) => i.type === 'animal')) say('animalNote');
      return ask();
    },
    photos(text) {
      const number = longNumber(text);
      if (number) return takePolicy(number); // the farmer found the policy number meanwhile
      if (nlu.isDone(text) || nlu.isSkip(text) || nlu.yesNo(text) === 'no') { go('location'); return ask(); }
      return unclear();
    },
    location(text) {
      const number = longNumber(text);
      if (number) return takePolicy(number);
      if (nlu.isSkip(text) || nlu.yesNo(text) === 'no') return proofDone();
      return unclear();
    },
    insurance(text) {
      const number = longNumber(text);
      if (number) return takePolicy(number);
      if (nlu.isUnsure(text)) { s.insured = 'unsure'; go('loan'); return ask(); }
      const answer = nlu.yesNo(text);
      if (answer === 'yes') { s.insured = 'yes'; go('policy'); return ask(); }
      if (answer === 'no') return noInsurance();
      return unclear();
    },
    // Many farmers are insured through their crop loan and do not know it.
    loan(text) {
      const answer = nlu.isUnsure(text) ? null : nlu.yesNo(text);
      if (answer === 'yes') { log('Farmer has a crop loan: may be insured through the bank'); say('loanYes'); return afterInsurance(); }
      if (answer === 'no') return noInsurance();
      return unclear();
    },
    policy(text) {
      const number = longNumber(text);
      if (number) return takePolicy(number);
      if (nlu.isSkip(text) || nlu.isUnsure(text) || nlu.yesNo(text) === 'no') {
        say('policyLater');
        return s.proofDone ? null : afterInsurance();
      }
      return unclear();
    },
    policy_confirm(text) {
      const number = longNumber(text);
      if (number) return takePolicy(number);
      const answer = nlu.yesNo(text);
      const offered = Object.keys(nlu.details(text)).length > 0; // "मैं अदिति हूं, धौलपुर से" instead of yes
      if (answer === 'no') { s.policy = null; go('policy'); return say('askPolicyAgain'); }
      if (answer !== 'yes' && !offered) return unclear();
      log('Policy number confirmed by voice');
      if (s.detailsOk) return afterInsurance();
      go('details');
      return offered ? steps.details(text) : ask();
    },
    details(text) {
      const got = nlu.details(text);
      const short = nlu.tokens(text).length <= 4;
      // A bare answer to a single question ("धौलपुर") is that one fact.
      if (s.asking && !got[s.asking] && short) got[s.asking] = text.replace(/[,.।!?]+$/g, '').trim();
      if (!Object.keys(got).length) {
        if (s.oneByOne) return unclear();
        s.oneByOne = true; // the all-in-one question did not work: ask one fact at a time
        return ask();
      }
      Object.assign(s.person, got);
      if (FACTS.every((k) => s.person[k])) go('details_confirm');
      return ask();
    },
    details_confirm(text) {
      const got = nlu.details(text);
      if (Object.keys(got).length) { Object.assign(s.person, got); return ask(); } // fix only what was corrected
      const answer = nlu.yesNo(text);
      if (answer === 'no') { s.person = {}; s.oneByOne = true; go('details'); return ask(); }
      if (answer !== 'yes') return unclear();
      s.detailsOk = true;
      log('Farmer stated and confirmed name, crop and district');
      if (s.c.area) return afterInsurance();
      go('area');
      return ask();
    },
    // How much is damaged, in the farmer's own words ("half the field", "two bigha").
    // The helpline officer asks for this, so it goes into the call script.
    area(text) {
      if (nlu.tokens(text).length < 2 && nlu.yesNo(text)) return unclear();
      s.c.area = text.replace(/[.।!?]+$/g, '').trim();
      log('Farmer stated the damaged area');
      return afterInsurance();
    },
    complaint(text) {
      const number = longNumber(text);
      if (!number) return unclear();
      s.c.pendingNo = number;
      go('complaint_confirm');
      return ask();
    },
    complaint_confirm(text) {
      const number = longNumber(text);
      if (number) { s.c.pendingNo = number; return ask(); }
      const answer = nlu.yesNo(text);
      if (answer === 'no') { go('complaint'); return say('complaintAgain'); }
      if (answer !== 'yes') return unclear();
      const inTime = hoursLeft(s, now) >= 0;
      Object.assign(s.c, { complaintNo: s.c.pendingNo, reportedAt: now, status: 'reported' });
      log(`Reported on helpline 14447, complaint number ${s.c.complaintNo}`);
      go('done');
      say('caseReady', inTime);
      push({ text: t().caseLink(), speak: '' }, { link: `/case/${s.id}` });
      return ask();
    },
    // Sunwai cannot see the insurer's systems, so it asks the farmer and keeps the status.
    done(text) {
      if (s.insured === 'no') {
        const number = longNumber(text);
        return number ? takePolicy(number) : unclear(); // "I found my policy number"
      }
      const update = (status, what) => {
        s.c.status = status;
        log(what);
        say('noted');
        say('status', status, s.c.complaintNo);
      };
      if (nlu.saysStuck(text) || nlu.yesNo(text) === 'no') {
        s.c.letterAt = now;
        log('Complaint letter drafted for the district grievance committee');
        say('letterReady');
        return push({ text: t().letterLink(), speak: '' }, { link: `/letter/${s.id}` });
      }
      if (nlu.saysPaid(text)) return update('paid', 'Farmer says the claim was paid');
      if (nlu.saysDecided(text)) return update('decided', 'Farmer says the claim was decided');
      if (nlu.saysSurveyor(text)) return update('surveyor', 'Farmer says the surveyor visited');
      return unclear();
    },
  };

  if (input.type === 'start') {
    say('greeting');
  } else if (input.type === 'photo') {
    if (s.step === 'policy' || s.step === 'policy_confirm') {
      say('receiptNotBuilt');
    } else if (!s.c.damageAt) {
      ask();
    } else if (s.c.photos.length >= MAX_PHOTOS) {
      say('photosDone', s.c.photos.length);
    } else {
      s.c.photos.push({ at: now, data: input.image || null });
      log(`Photo ${s.c.photos.length} saved`);
      if (s.step !== 'photos') say('photoExtra');
      else if (s.c.photos.length < 2) say('photoMore', s.c.photos.length);
      else { go('location'); say('photosDone', s.c.photos.length); ask(); }
    }
  } else if (input.type === 'location') {
    if (!s.c.damageAt) {
      ask();
    } else {
      s.c.location = { lat: Number(input.lat), lng: Number(input.lng), demo: Boolean(input.demo), at: now };
      log('Location saved');
      say('locationExtra');
      if (s.step === 'location' || s.step === 'photos') proofDone();
    }
  } else {
    const text = String(input.text || '').trim();
    if (input.viaVoice && text) push(t().heard(text), { kind: 'heard' });
    const switchTo = s.lang && nlu.tokens(text).length <= 5 ? nlu.languageName(text) : null;
    if (!text) {
      unclear();
    } else if (nlu.isReset(text)) {
      Object.assign(s, newSession(s.id, now));
      say('resetDone');
      say('greeting');
    } else if (switchTo && switchTo !== s.lang) {
      s.lang = switchTo; // "Marathi mein bolo": switch at once and repeat the question
      say('langSet');
      ask();
    } else if (s.lang && nlu.isStatus(text)) {
      say('status', s.c.status, s.c.complaintNo);
    } else {
      steps[s.step](text);
    }
  }

  // Say the hours left when they are first known and each time the number changes,
  // not on every message. The countdown in the header shows them all the time.
  const left = hoursLeft(s, now);
  if (left === null) s.saidHours = null;
  if (left !== null && out.length && left !== s.saidHours) {
    s.saidHours = left;
    const last = out[out.length - 1];
    const mixed = left > 0 && hoursEach(s, now).some((h) => h <= 0);
    const tail = left > 0 ? `${t().tail(left)}${mixed ? ` ${t().someLate()}` : ''}` : t().lateTail();
    last.text += ` ${tail}`;
    if (last.speak !== undefined) last.speak += ` ${tail}`;
  }
  const chipStep = s.step === 'done' && s.insured === 'no' ? 'done_uninsured' : s.step;
  return { replies: out, chips: chipsFor(s.lang, chipStep), state: { lang: s.lang, step: s.step, hoursLeft: left } };
}

module.exports = { newSession, handle, hoursLeft, farmer, WINDOW_HOURS };
