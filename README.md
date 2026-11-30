# Sunwai (सुनवाई)

**A voice-first helper that makes a farmer's crop insurance claim strong.**

Built for the Scaler × Wispr Flow "Build for Bharat" hackathon, Round 2.
Theme: Public infrastructure and civic services.

## Why it is needed

| | |
|---|---|
| **72 hours** | The time a farmer has to report local crop damage, such as hail or a flooded field, under PM Fasal Bima Yojana (PMFBY). Miss it and the claim can be refused. |
| **About 50 crore** | Farmer applications enrolled in PMFBY over five years, 2020-21 to 2024-25. |
| **Rs 86,307 crore** | Claims paid to farmers in the same five years. |
| **Rs 5,405 crore** | Claims still waiting to be paid, as told to the Lok Sabha in July 2025. That is about 6 rupees in every 100 owed. |

The scheme is large and it does pay. But the farmer has to do the hard part alone, at the worst moment: know the 72-hour rule, find the policy number, describe the loss correctly on a helpline call, and keep proof that they reported it. Today that means reading, typing and form-filling. Many of these farmers read very little, and many do not know they are insured at all, because the bank added the insurance to their crop loan.

After the call, the farmer has nothing in hand. If the claim stalls, they cannot show what happened, when they reported it, or what number they were given.

**Sunwai turns all of this into a conversation by voice**, in the farmer's own language, and leaves them with a dated record they own.

One honest note on the numbers: the pending Rs 5,405 crore is not all caused by missed deadlines or missing proof. The government's stated reasons include late subsidy payments by states. Sunwai fixes the part the farmer controls, the deadline and the proof, and helps them chase a claim that is stuck.

Sources: the enrolment, paid and pending figures are from the government's reply in the Lok Sabha on 29 July 2025, as carried in news reports. The 72-hour rule is in the [PIB note on PMFBY guidelines](https://static.pib.gov.in/WriteReadData/userfiles/688.pdf).

## What Sunwai does

The farmer speaks. Sunwai does the rest:

1. Asks which language: Hindi, Marathi or English.
2. Hears what happened and when.
3. Asks "do you have crop insurance?" Many farmers are insured through a crop loan and do not know it.
   - **Yes:** takes the policy number, name, crop and district by voice, reads them back, and says the **hours left** to report.
   - **Not sure:** asks about a crop loan, says how to find the policy number, and saves the proof meanwhile.
   - **No:** there is no claim to file, but Sunwai still saves a dated damage record to keep.
4. Saves photos and a location pin, each with the time.
5. Gives a ready script for helpline 14447 and a tap-to-call button.
6. Takes the complaint number by voice and reads it back.
7. Produces a **one-page case file** (print or save as PDF).
8. Tracks the status, and drafts a complaint letter to the district grievance committee if the claim is stuck.

9. Points the farmer to the official Crop Insurance app and PMFBY website, with the case file ready, and offers a "Send summary on WhatsApp" button.
10. **Remembers the farmer.** Close the page and come back hours later: the case, the photos and the file are still there. Say "मेरी फोटो दिखाओ" to get them back.

Sunwai is not a government service. It does not pay claims. It helps make the claim strong.

**Languages:** three today (Hindi, Marathi, English). Each language is one block of sentences and word lists in `src/messages.js` and `src/nlu.js`; the conversation logic is shared. Adding the next regional language needs a native speaker, not new engineering.

## Start it

You need Docker. No keys, no setup.

```bash
git clone https://github.com/Aditigoyal2496/sunwai.git
cd sunwai
docker compose up
```

Open **http://localhost:3000** and press **Open the demo**. The first page explains Sunwai; the conversation itself is at **http://localhost:3000/demo**.

**Live demo:** https://sunwai-ll1z.onrender.com (the same Docker setup, hosted on Render's free plan; the first open can take up to a minute if it has been idle).

Without Docker, with Node 20 or newer: `node server.js`. There are no packages to install.

## Try it

- Tap the mic and speak. Voice input uses the browser's own speech recognition, so use **Chrome, Edge or Safari**.
- No microphone? Tap a **sample voice note** under the chat, or type.
- Any policy number works, for example **457219**. Sunwai then asks for your name, crop and district by voice, and asks again only for what is missing.
- Say or type **reset** to start a new case, and **status** to check the claim. Reloading the page does not start again: Sunwai brings you back to your case.
- Things to try: answer "no" to a read-back, say "Marathi mein bolo" mid-way, or stay silent after tapping the mic.

## Keys

**None are needed.** The app starts and the whole core flow works without any key.

| Optional feature | Key | Without the key |
|---|---|---|
| Sarvam AI speech-to-text (stronger Hindi and Marathi, works in any browser) | `SARVAM_API_KEY` | Browser speech recognition is used. The screen shows "key not set". |
| WhatsApp photos and voice notes through a Twilio webhook (`POST /whatsapp`) | `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN` | Typed WhatsApp messages still work. Voice notes reply "key not set". |

To use one, copy `.env.example` to `.env`, fill it in, and run `docker compose up` again.

## How it works

| File | What it does |
|---|---|
| `server.js` | Small Node server: serves the chat screen, the message API, the case file and the letter, and saves conversations to a file |
| `src/engine.js` | The conversation, step by step, and the 72-hour sum |
| `src/nlu.js` | Rule-based understanding: spoken digits, damage type, damage time, yes or no, in three languages |
| `src/messages.js` | Everything Sunwai says, in English, Hindi and Marathi |
| `src/pages.js` | The case file and the complaint letter |
| `src/optional.js` | The optional, key-gated features |
| `public/` | The home page (`home.html`) and the chat screen (`index.html`, served at `/demo`): mic, voice replies, photos, location |
| `test/` | Tests for the flow. Run with `node --test` |

Voice design choices:

- Every voice note is shown back to the farmer as text under "I heard" (मैंने सुना), so mistakes are caught early.
- The first screen asks the language in all three languages and stays silent; Sunwai introduces itself, aloud, only in the language chosen.
- A question still on screen is not repeated. "It also rained today" gets one clear follow-up question, not the earlier read-back again.
- Replies that are not an answer ("the call did not connect", "they gave no number", "when will I be paid?") get a real answer, never a dead end.
- Numbers are read back in groups of three, and nothing is saved before the farmer says yes.
- If the answer is wrong, Sunwai asks again only for the wrong part.
- Unclear audio is never guessed. Sunwai asks the farmer to send it again.
- The 72 hours count from when the damage happened, not from the first message. A vague time such as "last night" becomes the earliest likely time, so the hours left are never overstated.

## Honest limits of this prototype

- On WhatsApp, replies are text only for now. Spoken replies there (Sunwai sending a voice note back) are the first thing to build after this round.
- The launch channel is WhatsApp. This prototype shows the same conversation in a browser, because it must start without keys. The Twilio webhook is included, but it has been tested only with simulated requests, not on live WhatsApp.
- The Sarvam AI path is written to their published API but has not been run with a real key.
- Sunwai has no access to insurer records and does not verify a policy. The number, name, crop and district come from the farmer and are confirmed by read-back; the insurer verifies them on the helpline call. Reading a receipt photo is not built yet.
- Covered damage follows PMFBY's individual-claim rules as we understand them: hailstorm, landslide, inundation, cloudburst, fire from lightning, a cut crop hit by rain or cyclone, and (in some states) wild animals. The 14-day limit on cut crops is not checked.
- A November 2025 government announcement asks farmers to report through the Crop Insurance app with geotagged photos. Sunwai guides the helpline call; it does not file in that app.
- Photos are saved as sent. Nothing checks what a photo shows; the insurer's surveyor does that.
- Sunwai does not place the helpline call or file anything with the insurer. The farmer makes the call and speaks the complaint number.
- Conversations are saved to one file in a Docker volume, not a database. They survive a restart; `docker compose down -v` clears them. A returning farmer is recognised by the browser, not by a login. On WhatsApp it would be the phone number.
- Marathi wording needs a check by a native speaker.
