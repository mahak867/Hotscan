#!/usr/bin/env node
// Builds the scan test set from the Hot Wheels Wiki.
//
//   node scripts/build-eval-set.mjs [--out eval/testset.json] [--images eval/.cache/images]
//
// Reads every page in eval/sources.json through the wiki's public API, turns
// the version tables into labelled photos (scripts/lib/eval-labels.mjs) and,
// with --images, downloads each photo to the cache folder. Photos stay out of
// git (see .gitignore); only labels and photo addresses are kept.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { JSDOM } from 'jsdom'
import { parseWikiTables } from './lib/wiki-table.mjs'
import { labelRows, finalise, sizedImageUrl } from './lib/eval-labels.mjs'

const args = process.argv.slice(2)
const opt = (k, d) => { const i = args.indexOf(k); return i > -1 ? args[i + 1] : d }
const out = opt('--out', 'eval/testset.json')
const imagesDir = opt('--images', null)
const min = parseInt(opt('--min', '100'), 10)
const cfg = JSON.parse(readFileSync('eval/sources.json', 'utf8'))
const UA = 'HotscanEval/1.0 (scan accuracy test set builder)'

async function getJson(url, tries = 3) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(url, { headers: { 'User-Agent': UA } })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      return await r.json()
    } catch (e) {
      if (i >= tries) throw e
      await new Promise((res) => setTimeout(res, 1500 * i))
    }
  }
}

const all = []
const perPage = []
for (const s of cfg.sources) {
  const url = `${cfg.wiki}/api.php?action=parse&page=${encodeURIComponent(s.page)}&prop=text&format=json&formatversion=2&redirects=1`
  try {
    const data = await getJson(url)
    if (data.error) throw new Error(data.error.info || data.error.code)
    const tables = parseWikiTables(data.parse.text, JSDOM)
    const items = labelRows(s, tables)
    all.push(...items)
    perPage.push({ page: s.page, tables: tables.length, items: items.length })
    console.log(`${s.page}: ${tables.length} tables, ${items.length} labelled photos`)
  } catch (e) {
    perPage.push({ page: s.page, error: e.message })
    console.log(`${s.page}: FAILED ${e.message}`)
  }
}

const set = finalise(all)
const counts = {}
for (const it of set) counts[it.rarity] = (counts[it.rarity] || 0) + 1
mkdirSync(dirname(out), { recursive: true })
writeFileSync(out, JSON.stringify({ built: new Date().toISOString().slice(0, 10), counts, pages: perPage, items: set }, null, 2) + '\n')
console.log(`\n${set.length} photos -> ${out}`, counts)

if (imagesDir) {
  mkdirSync(imagesDir, { recursive: true })
  let got = 0
  for (const it of set) {
    const file = join(imagesDir, it.id + '.jpg')
    if (existsSync(file)) { got++; continue }
    try {
      const r = await fetch(sizedImageUrl(it.image_url, 640), { headers: { 'User-Agent': UA } })
      if (!r.ok) throw new Error('HTTP ' + r.status)
      writeFileSync(file, Buffer.from(await r.arrayBuffer()))
      got++
    } catch (e) {
      console.log(`photo ${it.id}: ${e.message}`)
    }
  }
  console.log(`${got}/${set.length} photos downloaded to ${imagesDir}`)
}

if (set.length < min) {
  console.error(`Only ${set.length} labelled photos; expected at least ${min}.`)
  process.exit(1)
}
