#!/usr/bin/env node
// Measures scan accuracy against photos with known answers.
//
//   GROQ_API_KEY=... node scripts/scan-eval.mjs <photo-folder> [labels.json]
//
// <photo-folder> holds the images; labels.json (default: eval/labels.json)
// lists each file with its true casting name, rarity and line. The script
// sends each photo through the same prompt and rarity rules the app uses and
// prints a score per field. Photos stay out of the repo; only labels live here.
import { readFileSync, existsSync } from 'node:fs'
import { join, extname } from 'node:path'
import { multiCarPrompts } from '../src/scan/prompts.js'
import { classifyCar } from '../src/scan/classify.js'
import { VISION_MODEL } from '../src/config.js'

const [folder, labelsPath = 'eval/labels.json'] = process.argv.slice(2)
const key = process.env.GROQ_API_KEY
if (!folder || !key) {
  console.error('Usage: GROQ_API_KEY=... node scripts/scan-eval.mjs <photo-folder> [labels.json]')
  process.exit(2)
}
const labels = JSON.parse(readFileSync(labelsPath, 'utf8'))
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' }

function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

// A name counts as right when the core words of the true name (make and
// model) all appear in the answer. "Lamborghini Huracan" for "Lamborghini
// Huracan LP 610-4" is right; "Lamborghini" alone is not.
function nameMatches(answer, truth) {
  const a = norm(answer).split(' ')
  const core = norm(truth).split(' ').filter((w) => !/^\d/.test(w) && w.length > 1).slice(0, 3)
  return core.length > 0 && core.every((w) => a.includes(w))
}

async function scan(file) {
  const b64 = readFileSync(join(folder, file)).toString('base64')
  const mime = MIME[extname(file).toLowerCase()] || 'image/jpeg'
  const { sys, usr } = multiCarPrompts(1)
  const t0 = Date.now()
  const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: VISION_MODEL,
      temperature: 0.1,
      max_tokens: 2000,
      messages: [
        { role: 'system', content: sys },
        { role: 'user', content: [
          { type: 'image_url', image_url: { url: `data:${mime};base64,${b64}` } },
          { type: 'text', text: usr }
        ] }
      ]
    })
  })
  if (!res.ok) throw new Error('Groq ' + res.status + ' ' + (await res.text()).slice(0, 200))
  const data = await res.json()
  const raw = data.choices[0].message.content
  const json = JSON.parse(raw.slice(raw.indexOf('{'), raw.lastIndexOf('}') + 1))
  const car = (json.cars || [])[0]
  return { car: car ? classifyCar(car) : null, ms: Date.now() - t0 }
}

const score = { name: 0, rarity: 0, line: 0, year: 0, n: 0 }
for (const l of labels) {
  if (!existsSync(join(folder, l.file))) {
    console.log('skip (missing):', l.file)
    continue
  }
  score.n++
  try {
    const { car, ms } = await scan(l.file)
    const ok = {
      name: !!car && nameMatches(car.name, l.name),
      rarity: !!car && car.rarity === l.rarity,
      line: !!car && String(car.line).toLowerCase() === l.line,
      // A wrong year is the failure; "Unknown" is an honest answer.
      year: !!car && (car.casting_year === l.year_first_made || car.casting_year === 'Unknown')
    }
    for (const k of Object.keys(ok)) if (ok[k]) score[k]++
    console.log(`${l.file}  ${ms} ms`)
    console.log(`  name   ${ok.name ? 'ok ' : 'BAD'} ${car && car.name}  (true: ${l.name})`)
    console.log(`  rarity ${ok.rarity ? 'ok ' : 'BAD'} ${car && car.rarity}  (true: ${l.rarity})`)
    console.log(`  line   ${ok.line ? 'ok ' : 'BAD'} ${car && car.line}  (true: ${l.line})`)
    console.log(`  year   ${ok.year ? 'ok ' : 'BAD'} ${car && car.casting_year}  (true: ${l.year_first_made})`)
  } catch (e) {
    console.log(`${l.file}  ERROR ${e.message}`)
  }
  // Stay under the free tier's per-minute token limit.
  await new Promise((r) => setTimeout(r, 1500))
}
const pct = (k) => (score.n ? Math.round((100 * score[k]) / score.n) + '%' : '-')
console.log(`\n${score.n} photos  name ${pct('name')}  rarity ${pct('rarity')}  line ${pct('line')}  year-safe ${pct('year')}`)
