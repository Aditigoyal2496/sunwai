# Sunwai (सुनवाई)

**A voice-first helper that makes a farmer's crop insurance claim strong.**

Built for the Scaler × Wispr Flow "Build for Bharat" hackathon, Round 2.
Theme: Public infrastructure and civic services.

## The problem

Under PM Fasal Bima Yojana (PMFBY), a farmer whose crop is hit by local damage, such as hail or a flooded field, must report it within 72 hours. Today the farmer calls the helpline (14447) and is left with nothing in hand: no proof of the damage, no record of the call, and no way to chase the claim. Claims fail on a missed deadline or missing proof.

## What Sunwai does

The farmer speaks. Sunwai does the rest:

1. Asks which language: Hindi, Marathi or English.
2. Hears what happened and when.
3. Asks "do you have crop insurance?" Many farmers are insured through a crop loan and do not know it.
   - **Yes:** takes the policy number, name, crop and district by voice, reads them back, and shows the **hours left** to report.
   - **Not sure:** asks about a crop loan, says how to find the policy number, and saves the proof meanwhile.
   - **No:** there is no claim to file, but Sunwai still saves a dated damage record to keep.
4. Saves photos and a location pin, each with the time.
5. Gives a ready script for helpline 14447 and a tap-to-call button.
6. Takes the complaint number by voice and reads it back.
7. Produces a **one-page case file** (print or save as PDF).
8. Tracks the status, and drafts a complaint letter to the district grievance committee if the claim is stuck.

Sunwai is not a government service. It does not pay claims. It helps make the claim strong.

## Start it

You need Docker. No keys, no setup.

```bash
git clone https://github.com/Aditigoyal2496/sunwai.git
cd sunwai
docker compose up
```

Open **http://localhost:3000**.

Without Docker, with Node 20 or newer: `node server.js`. There are no packages to install.

## Try it

- Tap the mic and speak. Voice input uses the browser's own speech recognition, so use **Chrome, Edge or Safari**.
- No microphone? Tap a **sample voice note** under the chat, or type.
- Any policy number works, for example **457219**. Sunwai then asks for your name, crop and district by voice, and asks again only for what is missing.
- Say or type **reset** to start again, and **status** to check the claim.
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
| `server.js` | Small Node server: serves the chat screen, the message API, the case file and the letter |
| `src/engine.js` | The conversation, step by step, and the 72-hour sum |
| `src/nlu.js` | Rule-based understanding: spoken digits, damage type, damage time, yes or no, in three languages |
| `src/messages.js` | Everything Sunwai says, in English, Hindi and Marathi |
| `src/pages.js` | The case file and the complaint letter |
| `src/optional.js` | The optional, key-gated features |
| `public/` | The chat screen: mic, voice replies, photos, location |
| `test/` | Tests for the flow. Run with `node --test` |

Voice design choices:

- After every voice note, Sunwai replies "I heard:" with the words, so mistakes are caught early.
- Numbers are read back in groups of three, and nothing is saved before the farmer says yes.
- If the answer is wrong, Sunwai asks again only for the wrong part.
- Unclear audio is never guessed. Sunwai asks the farmer to send it again.
- The 72 hours count from when the damage happened, not from the first message. A vague time such as "last night" becomes the earliest likely time, so the hours left are never overstated.

## Honest limits of this prototype

- The launch channel is WhatsApp. This prototype shows the same conversation in a browser, because it must start without keys. The Twilio webhook is included, but it has been tested only with simulated requests, not on live WhatsApp.
- The Sarvam AI path is written to their published API but has not been run with a real key.
- Sunwai has no access to insurer records and does not verify a policy. The number, name, crop and district come from the farmer and are confirmed by read-back; the insurer verifies them on the helpline call. Reading a receipt photo is not built yet.
- Covered damage follows PMFBY's individual-claim rules as we understand them: hailstorm, landslide, inundation, cloudburst, fire from lightning, a cut crop hit by rain or cyclone, and (in some states) wild animals. The 14-day limit on cut crops is not checked.
- A November 2025 government announcement asks farmers to report through the Crop Insurance app with geotagged photos. Sunwai guides the helpline call; it does not file in that app.
- Photos are saved as sent. Nothing checks what a photo shows; the insurer's surveyor does that.
- Sunwai does not place the helpline call or file anything with the insurer. The farmer makes the call and speaks the complaint number.
- Conversations are kept in memory and are cleared when the server restarts.
- Marathi wording needs a check by a native speaker.
