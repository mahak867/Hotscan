// Scores one scan answer against its label, field by field. Shared by the
// eval script and its unit tests so the rules are written down once.

export function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ').trim()
}

const UNKNOWN = /^(unknown( casting)?|n\/?a|none|)$/i

// A name counts as right when the core words of the true name (make and
// model) all appear in the answer. "Lamborghini Huracan" for "Lamborghini
// Huracan LP 610-4" is right; "Lamborghini" alone is not. Leading model
// years like '67 are ignored on both sides.
// Generation codes such as R34, S13 or GT3 must match too, so an answer of
// "Nissan Skyline GT-R (R32)" is wrong for the R34 casting.
export function nameMatches(answer, truth) {
  const a = norm(answer).split(' ')
  const t = norm(truth).split(' ')
  const core = t.filter((w) => !/^\d/.test(w) && w.length > 1).slice(0, 3)
  const codes = t.filter((w) => /[a-z]/.test(w) && /\d/.test(w))
  return core.length > 0 && core.every((w) => a.includes(w)) && codes.every((w) => a.includes(w))
}

// Series printed on a card is often abbreviated ("Exotics" for "HW Exotics").
export function seriesMatches(answer, truth) {
  const t = norm(truth).split(' ').filter((w) => w !== 'hw' && w.length > 1)
  const a = norm(answer)
  return t.length > 0 && t.every((w) => a.includes(w))
}

// Returns { field: true | false | null }. null means the field is not scored
// for this photo: no label exists, or the app honestly said "Unknown".
export function scoreOne(car, label, bandOf) {
  if (!car) {
    return { found: false, name: false, rarity: false, line: false, price_band: false, series: null, casting_year: null }
  }
  const series = label.series && !UNKNOWN.test(String(car.series || '').trim())
    ? seriesMatches(car.series, label.series) : null
  const year = label.casting_year && !UNKNOWN.test(String(car.casting_year || '').trim())
    ? String(car.casting_year) === String(label.casting_year) : null
  return {
    found: true,
    name: nameMatches(car.name, label.name),
    rarity: car.rarity === label.rarity,
    line: String(car.line || '').toLowerCase() === label.line,
    price_band: bandOf(car.rarity) === label.price_band_inr,
    series,
    casting_year: year
  }
}

const FIELDS = ['found', 'name', 'rarity', 'line', 'price_band', 'series', 'casting_year']

// Totals per field: right / scored, plus how often the field was scored at
// all (coverage), and a rarity confusion table.
export function summarise(results) {
  const total = results.length
  const fields = {}
  for (const f of FIELDS) {
    const scored = results.filter((r) => r.score[f] !== null && r.score[f] !== undefined)
    const right = scored.filter((r) => r.score[f] === true).length
    fields[f] = { right, scored: scored.length, accuracy: scored.length ? right / scored.length : null, coverage: total ? scored.length / total : 0 }
  }
  const confusion = {}
  for (const r of results) {
    const t = r.label.rarity
    const p = r.car ? r.car.rarity : 'not found'
    confusion[t] = confusion[t] || {}
    confusion[t][p] = (confusion[t][p] || 0) + 1
  }
  const byRarity = {}
  for (const r of results) {
    const t = r.label.rarity
    byRarity[t] = byRarity[t] || { n: 0, right: 0 }
    byRarity[t].n++
    if (r.score.rarity) byRarity[t].right++
  }
  return { total, fields, confusion, byRarity }
}

const pct = (x) => (x === null ? '-' : Math.round(x * 100) + '%')

export function markdownReport(summary, meta) {
  const f = summary.fields
  const lines = [
    '# Hotscan scan accuracy',
    '',
    `${summary.total} labelled photos · model \`${meta.model}\` · ${meta.date}`,
    '',
    '| Field | Accuracy | Scored on |',
    '|---|---|---|',
    `| Car found in photo | ${pct(f.found.accuracy)} | ${f.found.scored} |`,
    `| Casting name | ${pct(f.name.accuracy)} | ${f.name.scored} |`,
    `| Rarity | ${pct(f.rarity.accuracy)} | ${f.rarity.scored} |`,
    `| Line (mainline or premium) | ${pct(f.line.accuracy)} | ${f.line.scored} |`,
    `| India price band | ${pct(f.price_band.accuracy)} | ${f.price_band.scored} |`,
    `| Series, when the app names one | ${pct(f.series.accuracy)} | ${f.series.scored} (${pct(f.series.coverage)} of photos) |`,
    `| Casting year, when the app gives one | ${pct(f.casting_year.accuracy)} | ${f.casting_year.scored} |`,
    '',
    '## Rarity by true class',
    '',
    '| True rarity | Photos | Right |',
    '|---|---|---|'
  ]
  for (const [k, v] of Object.entries(summary.byRarity)) lines.push(`| ${k} | ${v.n} | ${pct(v.right / v.n)} |`)
  lines.push('', '## What the app answered for each true rarity', '')
  for (const [k, v] of Object.entries(summary.confusion)) {
    lines.push(`- **${k}:** ` + Object.entries(v).map(([p, n]) => `${p} ${n}`).join(', '))
  }
  lines.push('', 'Labels come from the Hot Wheels Wiki version tables (text under CC BY-SA). Photos are fetched at run time and never stored in this repository.')
  return lines.join('\n') + '\n'
}

// Picks n photos spread over every rarity, so a short run still covers
// Common, Premium, Treasure Hunt and Super Treasure Hunt. Each rarity gets an
// even share (spare picks go round in turn), and within a rarity the photos
// are spaced out across the list, so one casting does not fill the sample.
// The same n always gives the same photos, so runs can be compared.
export function sampleEvenly(items, n) {
  if (!n || n >= items.length) return items.slice()
  const groups = new Map()
  for (const it of items) {
    if (!groups.has(it.rarity)) groups.set(it.rarity, [])
    groups.get(it.rarity).push(it)
  }
  const keys = [...groups.keys()]
  const take = new Map(keys.map((k) => [k, 0]))
  let left = n
  while (left > 0) {
    let moved = false
    for (const k of keys) {
      if (left > 0 && take.get(k) < groups.get(k).length) { take.set(k, take.get(k) + 1); left--; moved = true }
    }
    if (!moved) break
  }
  const picked = new Set()
  for (const k of keys) {
    const g = groups.get(k)
    const t = take.get(k)
    for (let i = 0; i < t; i++) picked.add(g[Math.floor(i * g.length / t)])
  }
  return items.filter((it) => picked.has(it))
}
