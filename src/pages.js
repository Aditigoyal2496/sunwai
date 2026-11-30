'use strict';
// The two documents Sunwai produces: the one-page case file and the complaint letter.
// Both are plain web pages that print cleanly, so "Save as PDF" works in any browser.
const { fmtDate, typeName, groupDigits, damagePhrase } = require('./messages');
const { farmer, WINDOW_HOURS } = require('./engine');
const { H } = require('./nlu');

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (ch) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

function page(title, lang, body, share = '') {
  return `<!doctype html>
<html lang="${esc(lang)}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<style>
  body { font: 16px/1.5 system-ui, "Noto Sans Devanagari", sans-serif; color: #1c2a22; background: #f3ecdc; margin: 0; padding: 16px; }
  main { max-width: 720px; margin: 0 auto; background: #fff; padding: 28px; border: 1px solid #d9ceb4; border-radius: 6px; }
  h1 { font-size: 22px; margin: 0 0 4px; color: #1f5f43; }
  h2 { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: #6b5a2e; margin: 24px 0 6px; border-bottom: 1px solid #e6dcc4; padding-bottom: 4px; }
  dl { display: grid; grid-template-columns: 11em 1fr; gap: 4px 12px; margin: 0; }
  dt { color: #5c6a61; } dd { margin: 0; font-weight: 600; }
  blockquote { margin: 6px 0; padding: 8px 12px; background: #f6f9f2; border-left: 3px solid #1f5f43; }
  .photos { display: flex; flex-wrap: wrap; gap: 8px; } .photos img { width: 200px; max-width: 100%; border: 1px solid #ccc; border-radius: 4px; }
  .ok { color: #1f5f43; } .late { color: #a23b1d; }
  .note { font-size: 13px; color: #5c6a61; margin-top: 24px; }
  ol { padding-left: 20px; margin: 0; } p { margin: 0 0 12px; }
  button { font: inherit; padding: 8px 16px; border: 0; border-radius: 20px; background: #1f5f43; color: #fff; cursor: pointer; margin-bottom: 16px; }
  a.share { display: inline-block; padding: 8px 16px; border-radius: 20px; background: #128c4a; color: #fff; text-decoration: none; margin: 0 0 16px 8px; }
  @media print { body { background: #fff; padding: 0; } main { border: 0; padding: 0; } button, a.share { display: none; } }
</style></head><body><main>
<button onclick="window.print()">Save as PDF / Print</button>
${share}
${body}
</main></body></html>`;
}

const time = (ms) => (ms ? `${fmtDate(ms, 'en', true)} IST` : 'Not recorded');

function caseFile(s) {
  const f = farmer(s, 'en');
  const c = s.c;
  const insured = s.insured !== 'no';
  // Each kind of damage has its own 72 hours.
  const damages = c.incidents.map((i) => {
    const deadline = i.when.at + WINDOW_HOURS * H;
    return { name: typeName('en', i.type), at: i.when.at, deadline, inTime: c.reportedAt && c.reportedAt <= deadline };
  });
  const within = (d) => `<span class="${d.inTime ? 'ok' : 'late'}">${d.inTime ? 'Yes' : 'No'}</span>`;
  const loc = c.location
    ? `${c.location.lat.toFixed(5)}, ${c.location.lng.toFixed(5)}${c.location.demo ? ' (demo location)' : ''}`
    : 'Not shared';
  const photos = c.photos.filter((p) => p.data).map((p, i) => (
    `<figure style="margin:0"><img src="${esc(p.data)}" alt="Damage photo ${i + 1}"><figcaption class="note" style="margin:0">Photo ${i + 1}, ${esc(time(p.at))}</figcaption></figure>`)).join('');
  // Policy details come from the farmer. Sunwai has no access to insurer records.
  let policy = '<p>The farmer says there is no crop insurance for this crop.</p>';
  if (f) {
    policy = `<dl>
  <dt>Farmer</dt><dd>${esc(f.name)}</dd>
  <dt>Policy number</dt><dd>${esc(groupDigits(f.policy).text)}</dd>
  <dt>Crop</dt><dd>${esc(f.crop)}</dd>
  <dt>District</dt><dd>${esc(f.district)}</dd>
</dl><p class="note" style="margin-top:6px">As stated by the farmer and confirmed by read-back.</p>`;
  } else if (s.policy) {
    policy = `<dl><dt>Policy number</dt><dd>${esc(groupDigits(s.policy).text)}</dd></dl><p>Name, crop and district not stated yet.</p>`;
  } else if (insured) {
    policy = '<p>Policy number not given yet.</p>';
  }
  const report = insured ? `<h2>Report to the insurer</h2>
<dl>
  <dt>Reported on 14447</dt><dd>${esc(c.reportedAt ? time(c.reportedAt) : 'Not reported yet')}</dd>
  <dt>Within 72 hours</dt><dd>${c.reportedAt ? damages.map((d) => `${esc(d.name)}: ${within(d)}`).join('<br>') : 'Not reported yet'}</dd>
  <dt>Complaint number</dt><dd>${esc(c.complaintNo ? groupDigits(c.complaintNo).text : 'Not given yet')}</dd>
  <dt>Current status</dt><dd>${esc(c.status)}</dd>
</dl>` : `<h2>Next step</h2>
<p>There is no insurance claim to file. Keep this record: it can help when asking local officials for relief.</p>`;
  const title = insured ? 'Crop loss case file' : 'Crop damage record';
  // A short text summary the farmer can forward on WhatsApp: to family, the bank, a service centre.
  const lines = [`${title} (prepared with Sunwai)`];
  if (f) lines.push(`Farmer: ${f.name}`, `Policy number: ${f.policy}`, `Crop: ${f.crop}, district: ${f.district}`);
  damages.forEach((d) => lines.push(`Damage: ${d.name}, ${time(d.at)}`));
  if (c.area) lines.push(`Area affected: ${c.area}`);
  if (c.reportedAt) lines.push(`Reported on 14447: ${time(c.reportedAt)}`, `Complaint number: ${c.complaintNo}`);
  lines.push(`Photos saved: ${c.photos.length}${c.location ? `, location: ${loc}` : ''}`);
  const share = `<a class="share" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(lines.join('\n'))}">Send summary on WhatsApp</a>`;
  return page(`Sunwai: ${title}`, 'en', `
<h1>${title}</h1>
<p>Prepared by Sunwai for the farmer.${insured ? ' PM Fasal Bima Yojana (PMFBY), local damage report.' : ''}</p>
<h2>Policy</h2>
${policy}
<h2>Damage</h2>
<dl>
${damages.map((d) => `  <dt>Damage</dt><dd>${esc(d.name)}</dd>
  <dt>Happened</dt><dd>${esc(time(d.at))} (earliest likely time, from the farmer's words)</dd>
  <dt>72-hour deadline</dt><dd>${esc(time(d.deadline))}</dd>`).join('\n')}
  <dt>Proof saved</dt><dd>${esc(time(c.savedAt))}</dd>
  <dt>Area affected</dt><dd>${esc(c.area || 'Not stated')}${c.area ? " (farmer's words)" : ''}</dd>
  <dt>Location</dt><dd>${esc(loc)}</dd>
</dl>
<p style="margin-top:10px">In the farmer's own words:</p>
${c.words.map((w) => `<blockquote>${esc(w)}</blockquote>`).join('')}
${report}
<h2>Photos (${c.photos.length})</h2>
<div class="photos">${photos || '<p>No photos were sent.</p>'}</div>
<h2>Timeline</h2>
<ol>${s.events.map((e) => `<li>${esc(time(e.at))}: ${esc(e.what)}</li>`).join('')}</ol>
<p class="note">Sunwai is not a government service and does not pay claims. This file records what the farmer said and sent, with the time each item was received. Sunwai has not checked these details against insurer or government records.</p>`, share);
}

const LETTER = {
  en: (f, x) => `
<p>To,<br>The District Level Grievance Redressal Committee,<br>${f.district} district</p>
<p><b>Subject: Delay in my crop insurance claim under PM Fasal Bima Yojana, policy number ${x.policy}</b></p>
<p>Respected Sir or Madam,</p>
<p>I, ${f.name}, insured my ${f.crop} crop under the scheme. The crop was damaged by ${x.what}.</p>
<p>I reported the loss on helpline 14447 on ${x.reported}. My complaint number is ${x.complaint}.</p>
<p>As of ${x.today}, my claim has not moved forward. I request the committee to direct the insurance company to complete the survey and settle my claim.</p>
<p>My case file, with photos, times and location, is attached.</p>
<p>Yours faithfully,<br>${f.name}<br>Signature: ____________ &nbsp; Mobile: ____________</p>`,
  hi: (f, x) => `
<p>सेवा में,<br>जिला स्तरीय शिकायत निवारण समिति,<br>जिला ${f.district}</p>
<p><b>विषय: प्रधानमंत्री फसल बीमा योजना के तहत मेरे क्लेम में देरी, पॉलिसी नंबर ${x.policy}</b></p>
<p>महोदय / महोदया,</p>
<p>मैं, ${f.name}, ने अपनी ${f.crop} की फसल का बीमा कराया था। ${x.what} मेरी फसल को नुकसान हुआ।</p>
<p>मैंने ${x.reported} को हेल्पलाइन 14447 पर नुकसान की सूचना दी। मेरा शिकायत नंबर ${x.complaint} है।</p>
<p>${x.today} तक मेरे क्लेम पर कोई कार्रवाई नहीं हुई है। समिति से निवेदन है कि बीमा कंपनी को सर्वे पूरा करने और मेरा क्लेम निपटाने का निर्देश दें।</p>
<p>फोटो, समय और लोकेशन के साथ मेरी केस फाइल संलग्न है।</p>
<p>भवदीय,<br>${f.name}<br>हस्ताक्षर: ____________ &nbsp; मोबाइल: ____________</p>`,
  mr: (f, x) => `
<p>प्रति,<br>जिल्हास्तरीय तक्रार निवारण समिती,<br>जिल्हा ${f.district}</p>
<p><b>विषय: प्रधानमंत्री पीक विमा योजनेअंतर्गत माझ्या क्लेमला होत असलेला उशीर, पॉलिसी नंबर ${x.policy}</b></p>
<p>महोदय / महोदया,</p>
<p>मी, ${f.name}, माझ्या ${f.crop} पिकाचा विमा उतरवला होता. ${x.what} माझ्या पिकाचं नुकसान झालं.</p>
<p>मी ${x.reported} रोजी हेल्पलाइन 14447 वर नुकसानीची नोंद केली. माझा तक्रार क्रमांक ${x.complaint} आहे.</p>
<p>${x.today} पर्यंत माझ्या क्लेमवर कोणतीही कार्यवाही झालेली नाही. विमा कंपनीला सर्वेक्षण पूर्ण करून माझा क्लेम निकाली काढण्याचे निर्देश द्यावेत, ही समितीला विनंती.</p>
<p>फोटो, वेळ आणि लोकेशनसह माझी केस फाइल सोबत जोडली आहे.</p>
<p>आपला विश्वासू,<br>${f.name}<br>सही: ____________ &nbsp; मोबाईल: ____________</p>`,
};

function letter(s, now = Date.now()) {
  const lang = s.lang || 'en';
  // For a policy Sunwai has no details for, the letter leaves blanks to fill in by hand.
  const blank = '__________';
  const f = farmer(s, lang) || { name: blank, crop: blank, district: blank };
  Object.keys(f).forEach((k) => { f[k] = esc(f[k]); });
  const body = LETTER[lang](f, {
    policy: esc(groupDigits(s.policy).text),
    complaint: esc(groupDigits(s.c.complaintNo).text),
    what: esc(damagePhrase(lang, s.c.incidents, true)),
    reported: esc(fmtDate(s.c.reportedAt, lang)),
    today: esc(fmtDate(now, lang)),
  });
  return page(`Sunwai complaint letter, policy ${s.policy}`, lang, `${body}
<p class="note">Drafted by Sunwai from the farmer's saved case file. Sunwai is not a government service. In the full product this letter is offered after ten days with no progress.</p>`);
}

module.exports = { caseFile, letter };
