'use strict';
// Everything Sunwai says, in English, Hindi and Marathi.
// Rule: two sentences at most per reply, except the call script.

// Latin digits everywhere, so numbers look the same in the chat and on the helpline call.
const LOCALE = { en: 'en-IN', hi: 'hi-IN-u-nu-latn', mr: 'mr-IN-u-nu-latn' };

// Numbers are read back in groups of three: "457 219", spoken "4 5 7, 2 1 9".
function groupDigits(d) {
  const groups = String(d).match(/\d{1,3}/g) || [];
  return { text: groups.join(' '), speak: groups.map((g) => g.split('').join(' ')).join(', ') };
}
// A reply that shows grouped digits but speaks them one by one.
function withNumber(d, make) {
  const g = groupDigits(d);
  return { text: make(g.text), speak: make(g.speak) };
}

function fmtDate(ms, lang, withTime) {
  const opts = { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long' };
  if (withTime) Object.assign(opts, { year: 'numeric', hour: 'numeric', minute: '2-digit' });
  return new Intl.DateTimeFormat(LOCALE[lang] || 'en-IN', opts).format(new Date(ms));
}

const TYPE = {
  en: { hail: 'hail', flood: 'flooding', landslide: 'a landslide', cloudburst: 'a cloudburst', fire: 'fire from lightning',
    postharvest: 'rain or storm on the cut crop', animal: 'wild animals' },
  hi: { hail: 'ओले', flood: 'पानी भरने', landslide: 'भूस्खलन', cloudburst: 'बादल फटने', fire: 'बिजली गिरने से लगी आग',
    postharvest: 'कटी फसल पर बारिश या तूफान', animal: 'जंगली जानवरों' },
  mr: { hail: 'गारपिटीमुळे', flood: 'पाणी साचल्यामुळे', landslide: 'दरड कोसळल्यामुळे', cloudburst: 'ढगफुटीमुळे', fire: 'वीज पडून लागलेल्या आगीमुळे',
    postharvest: 'कापलेल्या पिकावर पाऊस किंवा वादळामुळे', animal: 'वन्य प्राण्यांमुळे' },
};
const typeName = (lang, type) => TYPE[lang][type] || type;

const WHEN = {
  en: { now: 'just now', hours: (n) => `about ${n} hours ago`, days: ['today', 'yesterday', 'the day before yesterday'], nDays: (n) => `${n} days ago`,
    parts: { morning: 'morning', afternoon: 'afternoon', evening: 'evening', night: 'night' } },
  hi: { now: 'अभी', hours: (n) => `लगभग ${n} घंटे पहले`, days: ['आज', 'कल', 'परसों'], nDays: (n) => `${n} दिन पहले`,
    parts: { morning: 'सुबह', afternoon: 'दोपहर', evening: 'शाम', night: 'रात' } },
  mr: { now: 'आत्ताच', hours: (n) => `सुमारे ${n} तासांपूर्वी`, days: ['आज', 'काल', 'परवा'], nDays: (n) => `${n} दिवसांपूर्वी`,
    parts: { morning: 'सकाळी', afternoon: 'दुपारी', evening: 'संध्याकाळी', night: 'रात्री' } },
};
function whenLabel(lang, when) {
  const w = WHEN[lang];
  if (when.kind === 'now') return w.now;
  if (when.kind === 'hoursAgo') return w.hours(when.n);
  const day = w.days[when.dayOffset] || w.nDays(when.dayOffset);
  return when.part ? `${day} ${w.parts[when.part]}` : day;
}

// Several kinds of damage in one phrase. byDate is for the call script and letter
// ("hail on 26 November"); otherwise it is the spoken read-back ("hail yesterday night").
const JOIN = { en: [', and ', ' and '], hi: [', और ', ' और '], mr: [', आणि ', ' आणि '] };
function damagePhrase(lang, incidents, byDate) {
  const parts = incidents.map((i) => {
    const type = typeName(lang, i.type);
    if (byDate) {
      const date = fmtDate(i.when.at, lang);
      return { en: `${type} on ${date}`, hi: `${date} को ${type} से`, mr: `${date} रोजी ${type}` }[lang];
    }
    const when = whenLabel(lang, i.when);
    return { en: `${type} ${when}`, hi: `${when} ${type} से`, mr: `${when} ${type}` }[lang];
  });
  return parts.join(JOIN[lang][byDate ? 1 : 0]);
}

const M = {
  en: {
    intro: () => "Namaste, I'm Sunwai. I help farmers when a crop is damaged. I'll save your voice, photos and location only to build your claim file.\n\nSunwai is not a government service. We don't pay claims. We help make your claim strong.",
    langSet: () => "Okay, let's talk in English.",
    fileHere: (n) => `Here is everything I have saved for you: ${n} ${n === 1 ? 'photo' : 'photos'}, with the times. Open your file below.`,
    nothingSaved: () => 'Nothing is saved yet. Let us start: tell me what happened to your crop.',
    welcomeBack: () => 'Welcome back. Everything you gave me earlier is still saved. To start a new case, say reset.',
    alsoReport: () => 'You can also report this in the government Crop Insurance app or on the PMFBY website. Keep your case file open while you fill it in.',
    appLink: () => 'Open the government Crop Insurance app',
    siteLink: () => 'Open the PMFBY website (pmfby.gov.in)',
    findPolicy: () => 'You can check your policy on the PMFBY website, under Application Status.',
    heard: (t) => `I heard: “${t}”`,
    askPolicy: () => 'Good. Please say your policy number. It is on your insurance receipt.',
    policyLater: () => 'Okay. Your proof is saved. Say the policy number here when you have it.',
    numberReadback: (n) => withNumber(n, (g) => `Policy number ${g}. Is this right?`),
    askDetails: () => 'Now tell me your name, your crop, and your district.',
    askArea: () => 'How much of the field is damaged? For example half, or two bigha.',
    areaFirst: () => "I'll take your complaint number in a moment, after the photos. First tell me: how much of the field is damaged? For example half, or two bigha.",
    keepReady: () => 'Before you call, keep these with you: the insurance receipt, your bank passbook, and the survey or khasra number of the field.',
    askInsurance: () => 'Now tell me: do you have crop insurance, PM Fasal Bima? Say yes, no, or not sure.',
    askLoan: () => 'Did you take a crop loan or a Kisan Credit Card from a bank this season?',
    loanYes: () => 'Then you may be insured: banks often add crop insurance to the loan. Ask your bank or check your passbook for the policy number, then say it here.',
    okNoInsurance: () => "Okay. Let's still save a record of the damage.",
    noInsurance: () => 'Without insurance there is no claim to file. Keep this record: it can help if you ask local officials for relief.',
    offTopic: () => "Sorry, I didn't understand that. Right now I can only help with crop damage and crop insurance.",
    recordLink: () => 'Open damage record',
    followUninsured: () => 'If you find a policy number later, say it here.',
    callScriptPlain: (n, what) => withNumber(n, (g) => `Namaste. My PM Fasal Bima policy number is ${g}. My crop was damaged by ${what}. Please register my crop loss and give me the complaint number.`),
    askPolicyAgain: () => 'Okay. Please say the policy number again.',
    detailsReadback: (p) => `${p.name}, ${p.crop}, ${p.district}. Is that right?`,
    askName: () => 'What is your name?',
    askCrop: () => 'Which crop was it?',
    askDistrict: () => 'Which district are you in?',
    receiptNotBuilt: () => "I can't read receipt photos in this prototype yet. Please say your policy number.",
    askDamage: () => 'Tell me, what happened to your crop, and when?',
    askDamageWhat: () => 'This claim covers hail, a flooded field, landslide, cloudburst, fire from lightning, or rain on a cut crop. Which of these happened?',
    notCovered: () => "Then you can't claim this one yourself. Damage like pests or drought is measured for the whole area, and insured farmers are paid if the area's harvest is low. For anything else, ask on 14447.",
    rainNote: () => "I've noted the rain too, in your words. Rain alone can't be claimed separately. So tell me one thing: did the rain flood your field, or soak a crop you had already cut?",
    rainNo: (what) => `Alright, then we keep it as ${what}. I've written it all down with the time.`,
    rainWhich: () => 'Which one was it: water standing in the field, or a cut crop that got wet?',
    animalNote: () => 'Note: wild animal damage is covered only in some states. Ask on the call if yours is one.',
    askDamageWhen: () => 'When did it happen? For example last night, or this morning.',
    askDamageAgain: () => 'Okay. Tell me again: what happened, and when?',
    damageReadback: (what) => `Okay, so ${what} damaged your crop. Did I get that right?`,
    proofSaved: () => "I'm sorry to hear that. I've noted it all down, with the time.",
    askPhotos: () => "Now please send 2 or 3 photos of your field, showing the damaged crop. Take one from far, so the whole field shows, and one from close. Tap the camera button below. Say 'done' when you've finished.",
    photoMore: (n) => `Got photo ${n} of the field. Please send one more, from close this time.`,
    photosDone: (n) => `Got ${n} ${n === 1 ? 'photo' : 'photos'}, thank you.`,
    photoExtra: () => 'Photo saved.',
    askLocation: () => 'Now please share your location pin from the field.',
    locationExtra: () => 'Location saved.',
    callIntro: () => 'Just one call left. Phone 14447 and read this out.',
    callScript: (f, what) => withNumber(f.policy, (g) => `Namaste. My name is ${f.name}. My PM Fasal Bima policy number is ${g}. My ${f.crop} crop in ${f.district} district was damaged by ${what}. ${f.area ? `Damaged area: ${f.area}. ` : ''}Please register my crop loss and give me the complaint number.`),
    askComplaint: () => 'After the call, tell me the complaint number they give you.',
    complaintReadback: (n) => withNumber(n, (g) => `Complaint number ${g}. Is this right?`),
    complaintAgain: () => 'Okay. Please say the complaint number again.',
    photoNotYet: (n) => `I have ${n} ${n === 1 ? 'photo' : 'photos'} so far. To send one, tap the camera button below.`,
    callRetry: () => "That happens, the line is often busy. Please try 14447 again in a few minutes; it is free and open all day. You can also report in the government Crop Insurance app. Your proof is safe with me meanwhile.",
    askForNumber: () => "Then please call 14447 once more and ask: 'What is my complaint number?' They must give you one. That number is your proof that you reported in time.",
    complaintLater: () => "No problem. Your proof is saved. Come back and tell me the complaint number whenever you have it.",
    whenPaid: () => "I can't tell you that; the insurance company decides it, and I never promise money. What happens next is that a surveyor visits your field. Tell me when they come. If nobody comes, tell me that too, and I'll prepare a complaint letter for you.",
    caseReady: (inTime) => `${inTime ? 'Well done, you reported in time. ' : 'Done, it is reported. '}Your case file is ready. Keep it as your proof.`,
    caseLink: () => 'Open case file',
    followHint: () => "Say 'status' any time. Tell me when the surveyor comes, or if nobody comes.",
    status: (s, n) => ({
      draft: 'Not reported yet.',
      reported: withNumber(n, (g) => `Status: reported. Complaint number ${g}.`),
      surveyor: 'Status: surveyor visited.',
      decided: 'Status: claim decided.',
      paid: 'Status: paid.',
    })[s],
    noted: () => 'Noted.',
    letterReady: () => "I've drafted a complaint to the district grievance committee. Forward it or hand it in.",
    letterLink: () => 'Open complaint letter',
    unclear: () => "Sorry, I couldn't hear that properly. Please say it once more, closer to the phone.",
    tapHelp: () => 'You can also tap a button below.',
    tail: (h) => `You have about ${h} ${h === 1 ? 'hour' : 'hours'} left to report.`,
    someLate: () => 'For the older damage the 72 hours have passed, but report it together anyway.',
    lateTail: () => 'The 72 hours have passed. Report now anyway.',
  },
  hi: {
    intro: () => 'नमस्ते, मैं सुनवाई हूँ। फसल खराब होने पर मैं किसान भाइयों और बहनों की मदद करती हूँ। आपकी आवाज़, फोटो और लोकेशन सिर्फ़ आपकी क्लेम फाइल बनाने के लिए सँभालकर रखूँगी।\n\nसुनवाई सरकारी सेवा नहीं है। हम क्लेम का पैसा नहीं देते। हम आपका क्लेम मज़बूत बनाने में मदद करते हैं।',
    langSet: () => 'ठीक है, हिंदी में बात करते हैं।',
    fileHere: (n) => `आपका सब कुछ मेरे पास सुरक्षित है: ${n} फोटो, समय के साथ। नीचे अपनी फाइल खोलिए।`,
    nothingSaved: () => 'अभी कुछ सेव नहीं हुआ है। चलिए शुरू करते हैं: बताइए फसल को क्या हुआ।',
    welcomeBack: () => 'आपका फिर से स्वागत है। आपने पहले जो बताया था, वह सब सुरक्षित है। नया केस शुरू करना हो तो रीसेट बोलिए।',
    alsoReport: () => 'आप सरकारी Crop Insurance ऐप या पीएमएफबीवाई की वेबसाइट पर भी यह रिपोर्ट कर सकते हैं। भरते समय अपनी केस फाइल सामने रखिए।',
    appLink: () => 'सरकारी Crop Insurance ऐप खोलें',
    siteLink: () => 'पीएमएफबीवाई वेबसाइट खोलें (pmfby.gov.in)',
    findPolicy: () => 'आप पीएमएफबीवाई की वेबसाइट पर Application Status में अपनी पॉलिसी देख सकते हैं।',
    heard: (t) => `मैंने सुना: “${t}”`,
    askPolicy: () => 'अच्छा। अपना पॉलिसी नंबर बोलिए। यह बीमा की रसीद पर लिखा होता है।',
    policyLater: () => 'ठीक है। आपका सबूत सेव है। पॉलिसी नंबर मिलते ही यहाँ बोलिए।',
    numberReadback: (n) => withNumber(n, (g) => `पॉलिसी नंबर ${g}। क्या यह सही है?`),
    askDetails: () => 'अब अपना नाम, फसल और जिला बता दीजिए।',
    askArea: () => 'कितने खेत में नुकसान हुआ? जैसे आधा खेत, या दो बीघा।',
    areaFirst: () => 'शिकायत नंबर मैं थोड़ी देर में लूँगी, फोटो के बाद। पहले यह बताइए: कितने खेत में नुकसान हुआ? जैसे आधा खेत, या दो बीघा।',
    keepReady: () => 'कॉल से पहले ये पास रख लीजिए: बीमा की रसीद, बैंक पासबुक, और खेत का खसरा नंबर।',
    askInsurance: () => 'अब एक बात बताइए: क्या आपने फसल बीमा कराया है, यानी पीएम फसल बीमा? हाँ, नहीं, या पता नहीं, जो हो बोलिए।',
    askLoan: () => 'क्या आपने इस सीज़न बैंक से फसल लोन या किसान क्रेडिट कार्ड लिया है?',
    loanYes: () => 'तो हो सकता है आपका बीमा हो: बैंक अक्सर लोन के साथ फसल बीमा जोड़ देते हैं। बैंक से पूछिए या पासबुक में पॉलिसी नंबर देखिए, फिर यहाँ बोलिए।',
    okNoInsurance: () => 'ठीक है। फिर भी नुकसान का रिकॉर्ड सेव कर लेते हैं।',
    noInsurance: () => 'बीमा के बिना क्लेम नहीं बनता। यह रिकॉर्ड संभालकर रखिए: सरकारी राहत मांगने में यह काम आ सकता है।',
    offTopic: () => 'माफ़ कीजिए, मैं यह नहीं समझी। अभी मैं सिर्फ़ फसल नुकसान और फसल बीमा में मदद कर सकती हूँ।',
    recordLink: () => 'नुकसान का रिकॉर्ड खोलें',
    followUninsured: () => 'बाद में पॉलिसी नंबर मिले, तो यहाँ बोलिए।',
    callScriptPlain: (n, what) => withNumber(n, (g) => `नमस्ते। मेरा पीएम फसल बीमा पॉलिसी नंबर ${g} है। ${what} मेरी फसल को नुकसान हुआ है। कृपया मेरी फसल नुकसान की सूचना दर्ज करें और मुझे शिकायत नंबर दें।`),
    askPolicyAgain: () => 'ठीक है। पॉलिसी नंबर फिर से बोलिए।',
    detailsReadback: (p) => `${p.name} जी, ${p.crop}, ${p.district}। सब सही है?`,
    askName: () => 'आपका नाम क्या है?',
    askCrop: () => 'कौन सी फसल थी?',
    askDistrict: () => 'आपका जिला कौन सा है?',
    receiptNotBuilt: () => 'इस प्रोटोटाइप में मैं अभी रसीद की फोटो नहीं पढ़ सकती। कृपया पॉलिसी नंबर बोलिए।',
    askDamage: () => 'बताइए, फसल को क्या हुआ, और कब हुआ?',
    askDamageWhat: () => 'यह क्लेम ओले, खेत में पानी भरने, भूस्खलन, बादल फटने, बिजली गिरने से आग, या कटी फसल पर बारिश के लिए है। इनमें से क्या हुआ था?',
    notCovered: () => 'तो इसका क्लेम आप खुद नहीं कर सकते। कीट या सूखे जैसा नुकसान पूरे इलाके की पैदावार से नापा जाता है, और पैदावार कम हो तो बीमा वाले किसानों को पैसा मिलता है। बाकी के लिए 14447 पर पूछिए।',
    rainNote: () => 'बारिश की बात भी मैंने आपके शब्दों में लिख ली है। सिर्फ़ बारिश का क्लेम अलग से नहीं बनता। इसलिए एक बात बताइए: क्या बारिश से खेत में पानी भर गया, या कटी हुई फसल भीग गई?',
    rainNo: (what) => `ठीक है, तो रिपोर्ट यही रखते हैं: ${what} नुकसान। मैंने सब कुछ समय के साथ लिख लिया है।`,
    rainWhich: () => 'इनमें से क्या हुआ: खेत में पानी भर गया, या कटी हुई फसल भीग गई?',
    animalNote: () => 'ध्यान दें: जंगली जानवरों से नुकसान कुछ ही राज्यों में कवर है। कॉल पर पूछ लीजिए।',
    askDamageWhen: () => 'यह कब हुआ? जैसे कल रात, या आज सुबह।',
    askDamageAgain: () => 'ठीक है। फिर से बताइए, क्या हुआ और कब?',
    damageReadback: (what) => `अच्छा, तो ${what} फसल को नुकसान हुआ। मैंने ठीक समझा?`,
    proofSaved: () => 'यह सुनकर बुरा लगा। मैंने सब कुछ समय के साथ लिख लिया है।',
    askPhotos: () => "अब अपने खेत की 2 या 3 फोटो भेज दीजिए, जिनमें खराब फसल साफ़ दिखे। एक फोटो दूर से लीजिए, ताकि पूरा खेत दिखे, और एक पास से। नीचे कैमरे का बटन दबाइए। हो जाए तो 'बस' बोल दीजिए।",
    photoMore: (n) => `खेत की फोटो ${n} मिल गई। अब एक और भेज दीजिए, इस बार पास से।`,
    photosDone: (n) => `${n} फोटो मिल गईं, धन्यवाद।`,
    photoExtra: () => 'फोटो सेव हो गई।',
    askLocation: () => 'अब खेत से अपनी लोकेशन भेज दीजिए।',
    locationExtra: () => 'लोकेशन सेव हो गई।',
    callIntro: () => 'अब बस एक कॉल बाकी है। 14447 पर फोन कीजिए और यह पढ़कर सुना दीजिए।',
    callScript: (f, what) => withNumber(f.policy, (g) => `नमस्ते। मेरा नाम ${f.name} है। मेरा पीएम फसल बीमा पॉलिसी नंबर ${g} है। ${f.district} जिले में मेरी ${f.crop} की फसल को ${what} नुकसान हुआ है। ${f.area ? `नुकसान वाला हिस्सा: ${f.area}। ` : ''}कृपया मेरी फसल नुकसान की सूचना दर्ज करें और मुझे शिकायत नंबर दें।`),
    askComplaint: () => 'कॉल पर जो शिकायत नंबर मिले, वह मुझे बता दीजिए।',
    complaintReadback: (n) => withNumber(n, (g) => `शिकायत नंबर ${g}। क्या यह सही है?`),
    complaintAgain: () => 'ठीक है। शिकायत नंबर फिर से बोलिए।',
    photoNotYet: (n) => `अभी तक मेरे पास ${n} फोटो आई है। फोटो भेजने के लिए नीचे कैमरे का बटन दबाइए।`,
    callRetry: () => 'ऐसा हो जाता है, लाइन अक्सर व्यस्त रहती है। कुछ मिनट बाद 14447 पर फिर कोशिश कीजिए; यह मुफ़्त है और दिन भर चालू रहता है। आप सरकारी Crop Insurance ऐप में भी रिपोर्ट कर सकते हैं। तब तक आपका सबूत मेरे पास सुरक्षित है।',
    askForNumber: () => 'तो 14447 पर एक बार फिर फोन कीजिए और पूछिए: मेरा शिकायत नंबर क्या है? नंबर देना उनकी ज़िम्मेदारी है। वही नंबर इस बात का सबूत है कि आपने समय पर रिपोर्ट किया।',
    complaintLater: () => 'कोई बात नहीं। आपका सबूत सेव है। जब भी शिकायत नंबर मिले, यहाँ आकर बता दीजिए।',
    whenPaid: () => 'यह मैं नहीं बता सकती; यह बीमा कंपनी तय करती है, और मैं पैसे का वादा कभी नहीं करती। आगे यह होता है कि सर्वेयर आपके खेत पर आता है। जब आए तो मुझे बताइए। कोई न आए तो वह भी बताइए, मैं आपके लिए शिकायत पत्र बना दूँगी।',
    caseReady: (inTime) => `${inTime ? 'बहुत बढ़िया, समय पर रिपोर्ट हो गई। ' : 'रिपोर्ट हो गई। '}आपकी केस फाइल तैयार है। इसे सबूत के तौर पर संभालकर रखिए।`,
    caseLink: () => 'केस फाइल खोलें',
    followHint: () => "कभी भी 'स्टेटस' बोलिए। सर्वेयर आए, या कोई न आए, तो मुझे बताइए।",
    status: (s, n) => ({
      draft: 'अभी रिपोर्ट नहीं हुई है।',
      reported: withNumber(n, (g) => `स्टेटस: रिपोर्ट हो चुकी है। शिकायत नंबर ${g}।`),
      surveyor: 'स्टेटस: सर्वेयर आ चुका है।',
      decided: 'स्टेटस: क्लेम पर फैसला हो गया है।',
      paid: 'स्टेटस: पैसा मिल गया है।',
    })[s],
    noted: () => 'नोट कर लिया।',
    letterReady: () => 'मैंने जिला शिकायत समिति के लिए शिकायत पत्र बना दिया है। इसे आगे भेजें या हाथ से जमा करें।',
    letterLink: () => 'शिकायत पत्र खोलें',
    unclear: () => 'माफ़ कीजिए, ठीक से सुनाई नहीं दिया। फोन पास लाकर एक बार फिर बोलिए।',
    tapHelp: () => 'आप नीचे दिया बटन भी दबा सकते हैं।',
    tail: (h) => `रिपोर्ट करने के लिए अभी करीब ${h} घंटे बचे हैं।`,
    someLate: () => 'पुराने नुकसान के 72 घंटे निकल चुके हैं, फिर भी उसे साथ में बता दीजिए।',
    lateTail: () => '72 घंटे निकल चुके हैं। फिर भी अभी रिपोर्ट करें।',
  },
  mr: {
    intro: () => 'नमस्कार, मी सुनवाई. पिकाचं नुकसान झाल्यावर मी शेतकरी बांधवांना मदत करते. तुमचा आवाज, फोटो आणि लोकेशन फक्त तुमची क्लेम फाइल तयार करण्यासाठी जपून ठेवेन.\n\nसुनवाई ही सरकारी सेवा नाही. आम्ही क्लेमचे पैसे देत नाही. तुमचा क्लेम भक्कम करायला मदत करतो.',
    langSet: () => 'ठीक आहे, मराठीत बोलूया.',
    fileHere: (n) => `तुमचं सगळं माझ्याकडे सुरक्षित आहे: ${n} फोटो, वेळेसह. खाली तुमची फाइल उघडा.`,
    nothingSaved: () => 'अजून काही सेव्ह झालेलं नाही. चला सुरू करूया: पिकाला काय झालं ते सांगा.',
    welcomeBack: () => 'पुन्हा स्वागत आहे. तुम्ही आधी सांगितलेलं सगळं सुरक्षित आहे. नवीन केस सुरू करायची असेल तर रीसेट म्हणा.',
    alsoReport: () => 'तुम्ही सरकारी Crop Insurance ॲप किंवा पीएमएफबीवाय वेबसाइटवरही ही नोंद करू शकता. भरताना तुमची केस फाइल समोर ठेवा.',
    appLink: () => 'सरकारी Crop Insurance ॲप उघडा',
    siteLink: () => 'पीएमएफबीवाय वेबसाइट उघडा (pmfby.gov.in)',
    findPolicy: () => 'पीएमएफबीवाय वेबसाइटवर Application Status मध्ये तुमची पॉलिसी पाहता येईल.',
    heard: (t) => `मी ऐकलं: “${t}”`,
    askPolicy: () => 'तुमचा पॉलिसी नंबर सांगा. तो विम्याच्या पावतीवर लिहिलेला असतो.',
    policyLater: () => 'ठीक आहे. तुमचा पुरावा सेव्ह आहे. पॉलिसी नंबर मिळाला की इथे सांगा.',
    numberReadback: (n) => withNumber(n, (g) => `पॉलिसी नंबर ${g}. हे बरोबर आहे का?`),
    askDetails: () => 'आता तुमचं नाव, पीक आणि जिल्हा सांगा.',
    askArea: () => 'किती शेतात नुकसान झालं? जसं अर्धं शेत, किंवा दोन एकर.',
    areaFirst: () => 'तक्रार क्रमांक मी थोड्या वेळात घेईन, फोटोनंतर. आधी सांगा: किती शेतात नुकसान झालं? जसं अर्धं शेत, किंवा दोन एकर.',
    keepReady: () => 'कॉल करण्याआधी हे जवळ ठेवा: विम्याची पावती, बँक पासबुक, आणि शेताचा सर्व्हे किंवा गट नंबर.',
    askInsurance: () => 'आता एक सांगा: तुम्ही पीक विमा काढला आहे का, म्हणजे पीएम पीक विमा? हो, नाही, किंवा माहीत नाही, जे असेल ते सांगा.',
    askLoan: () => 'तुम्ही या हंगामात बँकेकडून पीक कर्ज किंवा किसान क्रेडिट कार्ड घेतलं आहे का?',
    loanYes: () => 'मग तुमचा विमा असू शकतो: बँका अनेकदा कर्जासोबत पीक विमा जोडतात. बँकेत विचारा किंवा पासबुकमध्ये पॉलिसी नंबर पाहा, मग इथे सांगा.',
    okNoInsurance: () => 'ठीक आहे. तरीही नुकसानीची नोंद सेव्ह करूया.',
    noInsurance: () => 'विम्याशिवाय क्लेम करता येत नाही. ही नोंद जपून ठेवा: सरकारी मदत मागताना ती उपयोगी पडू शकते.',
    offTopic: () => 'माफ करा, मला हे समजलं नाही. सध्या मी फक्त पीक नुकसान आणि पीक विम्यात मदत करू शकते.',
    recordLink: () => 'नुकसानीची नोंद उघडा',
    followUninsured: () => 'नंतर पॉलिसी नंबर मिळाला, तर इथे सांगा.',
    callScriptPlain: (n, what) => withNumber(n, (g) => `नमस्कार. माझा पीएम पीक विमा पॉलिसी नंबर ${g} आहे. ${what} माझ्या पिकाचं नुकसान झालं आहे. कृपया माझ्या पीक नुकसानीची नोंद करा आणि मला तक्रार क्रमांक द्या.`),
    askPolicyAgain: () => 'ठीक आहे. पॉलिसी नंबर पुन्हा सांगा.',
    detailsReadback: (p) => `${p.name}, ${p.crop}, ${p.district}. हे बरोबर आहे का?`,
    askName: () => 'तुमचं नाव काय?',
    askCrop: () => 'कोणतं पीक होतं?',
    askDistrict: () => 'तुमचा जिल्हा कोणता?',
    receiptNotBuilt: () => 'या प्रोटोटाइपमध्ये मी अजून पावतीचा फोटो वाचू शकत नाही. कृपया पॉलिसी नंबर सांगा.',
    askDamage: () => 'सांगा, पिकाला काय झालं, आणि कधी झालं?',
    askDamageWhat: () => 'हा क्लेम गारपीट, शेतात पाणी साचणं, दरड कोसळणं, ढगफुटी, वीज पडून आग, किंवा कापलेल्या पिकावर पाऊस यासाठी आहे. यापैकी काय झालं होतं?',
    notCovered: () => 'मग याचा क्लेम तुम्ही स्वतः करू शकत नाही. कीड किंवा दुष्काळासारखं नुकसान संपूर्ण भागाच्या उत्पादनावरून मोजलं जातं, आणि उत्पादन कमी असेल तर विमाधारक शेतकऱ्यांना पैसे मिळतात. बाकीसाठी 14447 वर विचारा.',
    rainNote: () => 'पावसाची गोष्टही मी तुमच्या शब्दांत लिहून घेतली आहे. फक्त पावसाचा वेगळा क्लेम होत नाही. म्हणून एक सांगा: पावसामुळे शेतात पाणी साचलं का, किंवा कापून ठेवलेलं पीक भिजलं का?',
    rainNo: (what) => `ठीक आहे, मग नोंद हीच ठेवूया: ${what} नुकसान. मी सगळं वेळेसह लिहून घेतलं आहे.`,
    rainWhich: () => 'यापैकी काय झालं: शेतात पाणी साचलं, की कापून ठेवलेलं पीक भिजलं?',
    animalNote: () => 'लक्षात ठेवा: वन्य प्राण्यांमुळे झालेलं नुकसान काही राज्यांतच कव्हर आहे. कॉलवर विचारून घ्या.',
    askDamageWhen: () => 'हे कधी झालं? जसं काल रात्री, किंवा आज सकाळी.',
    askDamageAgain: () => 'ठीक आहे. पुन्हा सांगा, काय झालं आणि कधी?',
    damageReadback: (what) => `बरं, म्हणजे ${what} पिकाचं नुकसान झालं. मी बरोबर समजले का?`,
    proofSaved: () => 'हे ऐकून वाईट वाटलं. मी सगळं वेळेसह लिहून घेतलं आहे.',
    askPhotos: () => "आता तुमच्या शेताचे 2 किंवा 3 फोटो पाठवा, ज्यात खराब झालेलं पीक स्पष्ट दिसेल. एक फोटो लांबून घ्या, म्हणजे पूर्ण शेत दिसेल, आणि एक जवळून. खालचं कॅमेऱ्याचं बटण दाबा. झालं की 'झालं' म्हणा.",
    photoMore: (n) => `शेताचा फोटो ${n} मिळाला. आता आणखी एक पाठवा, यावेळी जवळून.`,
    photosDone: (n) => `${n} फोटो सेव्ह झाले.`,
    photoExtra: () => 'फोटो सेव्ह झाला.',
    askLocation: () => 'आता शेतातून तुमचं लोकेशन पाठवा.',
    locationExtra: () => 'लोकेशन सेव्ह झालं.',
    callIntro: () => 'आता फक्त एक कॉल बाकी आहे. 14447 वर फोन करा आणि हे वाचून दाखवा.',
    callScript: (f, what) => withNumber(f.policy, (g) => `नमस्कार. माझं नाव ${f.name} आहे. माझा पीएम पीक विमा पॉलिसी नंबर ${g} आहे. ${f.district} जिल्ह्यात माझ्या ${f.crop} पिकाचं ${what} नुकसान झालं आहे. ${f.area ? `नुकसान झालेला भाग: ${f.area}. ` : ''}कृपया माझ्या पीक नुकसानीची नोंद करा आणि मला तक्रार क्रमांक द्या.`),
    askComplaint: () => 'कॉलनंतर मिळालेला तक्रार क्रमांक मला सांगा.',
    complaintReadback: (n) => withNumber(n, (g) => `तक्रार क्रमांक ${g}. हे बरोबर आहे का?`),
    complaintAgain: () => 'ठीक आहे. तक्रार क्रमांक पुन्हा सांगा.',
    photoNotYet: (n) => `आतापर्यंत माझ्याकडे ${n} फोटो आला आहे. फोटो पाठवायला खालचं कॅमेऱ्याचं बटण दाबा.`,
    callRetry: () => 'असं होतं, लाइन बऱ्याचदा व्यस्त असते. काही मिनिटांनी 14447 वर पुन्हा प्रयत्न करा; ते मोफत आहे आणि दिवसभर चालू असतं. तुम्ही सरकारी Crop Insurance ॲपमध्येही नोंद करू शकता. तोपर्यंत तुमचा पुरावा माझ्याकडे सुरक्षित आहे.',
    askForNumber: () => 'मग 14447 वर पुन्हा एकदा फोन करा आणि विचारा: माझा तक्रार क्रमांक काय आहे? क्रमांक देणं त्यांची जबाबदारी आहे. तोच क्रमांक तुम्ही वेळेत नोंद केल्याचा पुरावा आहे.',
    complaintLater: () => 'काही हरकत नाही. तुमचा पुरावा सेव्ह आहे. तक्रार क्रमांक मिळाला की इथे येऊन सांगा.',
    whenPaid: () => 'ते मी सांगू शकत नाही; ते विमा कंपनी ठरवते, आणि मी पैशांचं आश्वासन कधीच देत नाही. पुढे असं होतं की सर्वेअर तुमच्या शेतावर येतो. तो आला की मला सांगा. कोणीच आलं नाही तर तेही सांगा, मी तुमच्यासाठी तक्रार पत्र तयार करेन.',
    caseReady: (inTime) => `${inTime ? 'छान, वेळेत नोंद झाली. ' : 'नोंद झाली. '}तुमची केस फाइल तयार आहे. ती पुरावा म्हणून जपून ठेवा.`,
    caseLink: () => 'केस फाइल उघडा',
    followHint: () => "कधीही 'स्टेटस' म्हणा. सर्वेअर आला, किंवा कोणीच आलं नाही, तर मला सांगा.",
    status: (s, n) => ({
      draft: 'अजून नोंद झालेली नाही.',
      reported: withNumber(n, (g) => `स्टेटस: नोंद झाली आहे. तक्रार क्रमांक ${g}.`),
      surveyor: 'स्टेटस: सर्वेअर येऊन गेला आहे.',
      decided: 'स्टेटस: क्लेमचा निर्णय झाला आहे.',
      paid: 'स्टेटस: पैसे मिळाले आहेत.',
    })[s],
    noted: () => 'नोंद केली.',
    letterReady: () => 'मी जिल्हा तक्रार निवारण समितीसाठी तक्रार अर्ज तयार केला आहे. तो पुढे पाठवा किंवा प्रत्यक्ष जमा करा.',
    letterLink: () => 'तक्रार अर्ज उघडा',
    unclear: () => 'माफ करा, नीट ऐकू आलं नाही. फोन जवळ धरून पुन्हा पाठवा.',
    tapHelp: () => 'तुम्ही खालचं बटणही दाबू शकता.',
    tail: (h) => `नोंद करण्यासाठी अजून सुमारे ${h} तास उरले आहेत.`,
    someLate: () => 'आधीच्या नुकसानीचे 72 तास उलटून गेले आहेत, तरीही ते सोबत सांगा.',
    lateTail: () => '72 तास उलटून गेले आहेत. तरीही आत्ताच नोंद करा.',
  },
};
// Before a language is chosen, Sunwai asks in all three, politely, and stays silent:
// it does not yet know which voice to use. The introduction follows in the chosen language.
const WHICH = [
  'आप किस भाषा में बात करना चाहेंगे?',
  'तुम्हाला कोणत्या भाषेत बोलायला आवडेल?',
  'Which language do you prefer?',
];
const greeting = () => ({ text: `नमस्ते! Namaste!\n\n${WHICH.join('\n')}`, speak: '' });
// Asked again only if the answer was not a language. Spoken in Hindi and English.
const askLanguage = () => ({
  text: 'कृपया हिंदी, मराठी या English बोलिए, या नीचे बटन दबाइए।\nPlease say Hindi, Marathi or English, or tap a button below.',
  speak: 'कृपया हिंदी, मराठी या इंग्लिश बोलिए, या नीचे बटन दबाइए।',
  voice: 'hi',
});
['en', 'hi', 'mr'].forEach((l) => { M[l].greeting = greeting; M[l].askLanguage = askLanguage; });

// Tappable chips under the chat. "sample" chips stand in for a voice note,
// so the flow can be tried without a microphone.
const YESNO = {
  en: [{ label: 'Yes', send: 'Yes' }, { label: 'No', send: 'No' }],
  hi: [{ label: 'हाँ', send: 'हाँ' }, { label: 'नहीं', send: 'नहीं' }],
  mr: [{ label: 'हो', send: 'हो' }, { label: 'नाही', send: 'नाही' }],
};
const sample = (text) => ({ label: text, send: text, sample: true });
const CHIPS = {
  en: {
    insurance: [{ label: 'Yes', send: 'Yes' }, { label: 'No', send: 'No' }, { label: 'Not sure', send: 'Not sure' }],
    loan: YESNO.en,
    policy: [sample('My policy number is 4 5 7 2 1 9'), { label: "I don't have it now", send: 'later' }],
    details: [sample('My name is Kavita, cotton, Wardha district')],
    area: [sample('About half the field')],
    done_uninsured: [sample('My policy number is 4 5 7 2 1 9'), { label: 'Reset demo', send: 'reset' }],
    damage: [sample('Hail flattened half my wheat last night')],
    photos: [{ label: 'Use a sample photo', action: 'samplePhoto' }, { label: 'Done', send: 'done' }],
    location: [{ label: 'Use demo location', action: 'demoLocation' }, { label: 'Skip', send: 'skip' }],
    complaint: [sample('My complaint number is 3 0 2 1 8 8 4 5')],
    done: [{ label: 'Status', send: 'status' }, sample('The surveyor came today'), sample('Nobody has come yet'), { label: 'Reset demo', send: 'reset' }],
  },
  hi: {
    insurance: [{ label: 'हाँ', send: 'हाँ' }, { label: 'नहीं', send: 'नहीं' }, { label: 'पता नहीं', send: 'पता नहीं' }],
    loan: YESNO.hi,
    policy: [sample('मेरा पॉलिसी नंबर 4 5 7 2 1 9 है'), { label: 'अभी नहीं है', send: 'बाद में' }],
    details: [sample('मेरा नाम कविता है, कपास, वर्धा जिला')],
    area: [sample('करीब आधा खेत')],
    done_uninsured: [sample('मेरा पॉलिसी नंबर 4 5 7 2 1 9 है'), { label: 'रीसेट', send: 'reset' }],
    damage: [sample('कल रात ओलों से मेरी आधी गेहूं की फसल गिर गई')],
    photos: [{ label: 'सैंपल फोटो भेजें', action: 'samplePhoto' }, { label: 'बस', send: 'बस' }],
    location: [{ label: 'डेमो लोकेशन भेजें', action: 'demoLocation' }, { label: 'बाद में', send: 'बाद में' }],
    complaint: [sample('मेरा शिकायत नंबर 3 0 2 1 8 8 4 5 है')],
    done: [{ label: 'स्टेटस', send: 'स्टेटस' }, sample('सर्वेयर आज आया था'), sample('अभी तक कोई नहीं आया'), { label: 'रीसेट', send: 'reset' }],
  },
  mr: {
    insurance: [{ label: 'हो', send: 'हो' }, { label: 'नाही', send: 'नाही' }, { label: 'माहीत नाही', send: 'माहीत नाही' }],
    loan: YESNO.mr,
    policy: [sample('माझा पॉलिसी नंबर 4 5 7 2 1 9 आहे'), { label: 'आत्ता नाही', send: 'नंतर' }],
    details: [sample('माझं नाव कविता आहे, कापूस, वर्धा जिल्हा')],
    area: [sample('जवळपास अर्धं शेत')],
    done_uninsured: [sample('माझा पॉलिसी नंबर 4 5 7 2 1 9 आहे'), { label: 'रीसेट', send: 'reset' }],
    damage: [sample('काल रात्री गारपिटीने माझा कापूस पडला')],
    photos: [{ label: 'सॅम्पल फोटो पाठवा', action: 'samplePhoto' }, { label: 'झालं', send: 'झालं' }],
    location: [{ label: 'डेमो लोकेशन पाठवा', action: 'demoLocation' }, { label: 'नंतर', send: 'नंतर' }],
    complaint: [sample('माझा तक्रार क्रमांक 3 0 2 1 8 8 4 5 आहे')],
    done: [{ label: 'स्टेटस', send: 'स्टेटस' }, sample('सर्वेअर आज येऊन गेला'), sample('अजून कोणीच आलं नाही'), { label: 'रीसेट', send: 'reset' }],
  },
};
function chipsFor(lang, step) {
  if (!lang || step === 'language') {
    return [{ label: 'हिंदी', send: 'Hindi' }, { label: 'मराठी', send: 'Marathi' }, { label: 'English', send: 'English' }];
  }
  if (step.endsWith('_confirm')) return YESNO[lang];
  return CHIPS[lang][step] || [];
}

module.exports = { M, LOCALE, groupDigits, fmtDate, typeName, whenLabel, damagePhrase, chipsFor };
