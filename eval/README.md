# Scan accuracy check

Hotscan's scan is measured on a labelled test set of 100+ Hot Wheels photos: everyday mainline cars, Treasure Hunts, Super Treasure Hunts and premium Car Culture cars, loose and carded.

## How the set is made

`eval/sources.json` lists Hot Wheels Wiki pages. `npm run eval:build` reads their version tables and labels each photo from what the wiki says about it: casting name, release year, series, rarity and line. The India price band follows from the rarity. Rows that cannot be labelled with confidence (employee and convention cars, Red Line Club, store-exclusive zamacs, rows without a photo) are skipped, not guessed.

The labels are written into `eval/testset.json`. The photos are downloaded to `eval/.cache/`, which git ignores, because the wiki's photo licences vary.

## Running it

```
npm run eval:build
GROQ_API_KEY=your-key npm run eval:scan
```

Each photo goes through the same prompt (`src/scan/prompts.js`) and rarity rules (`src/scan/classify.js`) as the app. The report in `eval/results/latest.md` gives accuracy for:

- **Car found**, **casting name**, **rarity**, **line** and **India price band** on every photo.
- **Series** and **casting year** only when the app names one. "Unknown" is an honest answer and is not counted as wrong; the report shows how often each was answered.

It also shows what the app answered for each true rarity, so a Super Treasure Hunt read as a plain Treasure Hunt is easy to spot.

Add `--sample 40` to scan 40 photos spread over every rarity instead of all of them. The same number always picks the same photos, so two runs can be compared.

**Mind the Groq allowance.** Each photo costs about 4,000 tokens, and a free Groq account allows 200,000 tokens a day for the vision model. Groq counts that per account, not per key, so a full run on the same account as the live site can leave the site without scans for the rest of the day. The script stops by itself when Groq says the daily allowance is used up, and still writes the report for the photos it scored. A key from a separate Groq account, saved as `GROQ_EVAL_KEY`, keeps the test away from the site's allowance.

On GitHub, the **Scan accuracy** workflow does all of this. Run it from the Actions tab; it scans 40 photos by default and uses `GROQ_EVAL_KEY` if that secret exists, otherwise `GROQ_API_KEY`. Pull requests that change the scan code only rebuild the test set and never spend tokens.
