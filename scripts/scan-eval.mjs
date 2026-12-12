#!/usr/bin/env node
// Measures scan accuracy on the labelled test set.
//
//   npm run eval:build                       # builds eval/testset.json and downloads photos
//   GROQ_API_KEY=... npm run eval:scan       # scans every photo and writes the report
//
// Options: --set eval/testset.json  --images eval/.cache/images  --out eval/results
//          --limit N    scan only the first N photos
//          --sample N   scan N photos spread evenly over every rarity (same N, same photos)
//
// A full run of 100+ photos takes most of a free Groq account's daily token
// allowance for the vision model, and the live site shares that allowance if
// it uses the same account. Prefer --sample, or a key from a separate account
// (GROQ_EVAL_KEY). The run stops by itself, and still writes its report, as
// soon as Groq says the daily allowance is used up.
//
// Each photo goes through the same prompt and the same rarity rules as the app
// (src/scan/prompts.js and src/scan/classify.js). The report lists accuracy
// per field and what the app answered for each true rarity.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { multiCarPrompts } from '../src/scan/prompts.js'
import { classifyCar, bandFor } from '../src/scan/classify.js'
import { VISION_MODEL } from '../src/config.js'
import { scoreOne, summarise, markdownReport, sampleEvenly } from './lib/eval-score.mjs'

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i > -1 ? args[i + 1] : d }
const setPath = opt('--set', 'eval/testset.json')
const imagesDir = opt('--images', 'eval/.cache/images')
const outDir = opt('--out', 'eval/results')
const limit = parseInt(opt('--limit', '0'), 10)
const sampleN = parseInt(opt('--sample', '0'), 10)
const key = process.env.GROQ_EVAL_KEY || process.env.GROQ_API_KEY
if (!key) {
  console.error('GROQ_API_KEY is not set. Build the set with `npm run eval:build`, then run with your key.')
  process.exit(2)
}
if (!existsSync(setPath)) {
  console.error(`${setPath} not found. Run \`npm run eval:build\` first.`)
  process.exit(2)
}

const set = JSON.parse(readFileSync(setPath, 'utf8'))
const items = sampleN ? sampleEvenly(set.items, sampleN) : (limit ? set.items.slice(0, limit) : set.items)

function mimeOf(buf) {
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'image/png'
  if (buf.slice(0, 4).toString() === 'RIFF' && buf.slice(8, 12).toString() === 'WEBP') return 'image/webp'
  if (buf.slice(0, 3).toString() === 'GIF') return 'image/gif'
  return 'image/jpeg'
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

class DailyLimit extends Error {}
let tokensUsed = 0

async function scan(buf) {
  const { sys, usr } = multiCarPrompts(1)
  const body = JSON.stringify({
    model: VISION_MODEL,
    temperature: 0.1,
    max_tokens: 1200,
    messages: [
      { role: 'system', content: sys },
      { role: 'user', content: [
        { type: 'image_url', image_url: { url: `data:${mimeOf(buf)};base64,${buf.toString('base64')}` } },
        { type: 'text', text: usr }
      ] }
    ]
  })
  for (let attempt = 1; ; attempt++) {
    const t0 = Date.now()
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body
    })
    if (res.status === 429) {
      const text = await res.text()
      // A per-day limit will not clear by waiting a minute; stop and report.
      if (/per day|TPD|RPD/i.test(text)) throw new DailyLimit(text.slice(0, 200))
      if (attempt >= 6) throw new Error('Groq 429 ' + text.slice(0, 200))
      const wait = Math.ceil(parseFloat(res.headers.get('retry-after') || '10') * 1000)
      await sleep(Math.min(wait, 60000))
      continue
    }
    if (!res.ok) throw new Error('Groq ' + res.status + ' ' + (await res.text()).slice(0, 200))
    const data = await res.json()
    const raw = data.choices[0].message.content
    const json = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1))
    const car = (json.cars || [])[0]
    tokensUsed += (data.usage && data.usage.total_tokens) || 0
    return { car: car ? classifyCar(car) : null, ms: Date.now() - t0 }
  }
}

const results = []
let missing = 0
let stoppedEarly = null
for (const label of items) {
  const file = join(imagesDir, label.id + '.jpg')
  if (!existsSync(file)) { missing++; continue }
  let car = null
  let ms = 0
  let error = null
  try {
    ({ car, ms } = await scan(readFileSync(file)))
  } catch (e) {
    if (e instanceof DailyLimit) {
      stoppedEarly = 'Groq daily token allowance used up after ' + results.length + ' photos'
      console.log('\nSTOPPED: ' + stoppedEarly + '. ' + e.message)
      break
    }
    error = e.message
  }
  const score = scoreOne(car, label, (r) => bandFor(r).r)
  results.push({ id: label.id, label, car: car && {
    name: car.name, series: car.series, rarity: car.rarity, line: car.line,
    casting_year: car.casting_year, rarity_reason: car.rarity_reason, evidence: car._evidence
  }, score, ms, error })
  const mark = (v) => (v === null ? ' - ' : v ? 'ok ' : 'BAD')
  console.log(`${label.id}  ${ms} ms${error ? '  ERROR ' + error : ''}`)
  console.log(`  name ${mark(score.name)} ${car && car.name}  (true: ${label.name})`)
  console.log(`  rarity ${mark(score.rarity)} ${car && car.rarity}  (true: ${label.rarity})`)
  if (car) console.log('  saw ' + JSON.stringify(car._evidence))
  writeReport(false)
  // Stay under the free tier's per-minute limits.
  await sleep(2000)
}

// Written after every photo, so a run that is cancelled or stopped still
// leaves a report of what it scored.
function writeReport(final) {
  const summary = summarise(results)
  const meta = { model: VISION_MODEL, date: new Date().toISOString().slice(0, 10), missing_photos: missing,
    planned: items.length, partial: !final || !!stoppedEarly, stopped: stoppedEarly, tokens: tokensUsed }
  mkdirSync(outDir, { recursive: true })
  writeFileSync(join(outDir, 'latest.json'), JSON.stringify({ meta, summary, results }, null, 2) + '\n')
  let md = markdownReport(summary, meta)
  md += `\nGroq tokens used: ${tokensUsed} (about ${results.length ? Math.round(tokensUsed / results.length) : 0} a photo).\n`
  if (meta.partial) md += `\nPartial run: ${results.length} of ${items.length} planned photos.${stoppedEarly ? ' ' + stoppedEarly + '.' : ''}\n`
  writeFileSync(join(outDir, 'latest.md'), md)
  return md
}

const md = writeReport(true)
console.log('\n' + md)
if (missing) console.log(`${missing} photos were missing from ${imagesDir} and were not scored.`)
