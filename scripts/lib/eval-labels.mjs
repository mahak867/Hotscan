// Turns Hot Wheels Wiki version rows into labelled test photos.
//
// Every label comes from what the wiki states (series, notes, wheels, base),
// never from looking at the photo, so the test set cannot drift towards what
// the app already answers. Rows we cannot label with confidence are skipped,
// not guessed: employee exclusives, convention cars, Red Line Club, id cars,
// zamac store exclusives and anything without a photo.
import { RARITY_BANDS } from '../../src/scan/classify.js'

const PREMIUM_SERIES = /car culture|replica entertainment|retro entertainment|boulevard|pop culture|team transport|premium|elite 64|fast & furious(?! .*mainline)/i
const SKIP = /employee|collaboration|convention|exclusive box|box set|prototype|mail[- ]?in|hot wheels id|\bid\b|red line club|\brlc\b|\berror\b|pre-?production|walmart exclusive|kroger|zamac|giftpack|gift pack|keychain|ultra hots|monster trucks?|1:43|1\/43|pull-?back/i
const MULTIPACK = /multi-?pack|\b\d{1,2}-pack\b|5 pack|9 pack|10 pack|20 pack/i

function col(headers, re) {
  return headers.findIndex((h) => re.test(h))
}

function cellText(row, i) {
  return i > -1 && row[i] ? row[i].text : ''
}

// Picks the wiki's own "Treasure Hunt" / "Super Treasure Hunt" wording first.
function huntFrom(text) {
  if (/super treasure hunt|\bsth\b/i.test(text)) return 'Super Treasure Hunt'
  if (/treasure hunt/i.test(text)) return 'Treasure Hunt'
  return null
}

export function lineFor(rarity) {
  return rarity === 'Premium' ? 'premium' : 'mainline'
}

export function bandFor(rarity) {
  const b = RARITY_BANDS[rarity]
  return b ? b.r : null
}

// source: { page, kind: 'casting'|'hunts'|'premium'|'mainline', name?, castingYear?, year?, limit? }
export function labelRows(source, tables) {
  const items = []
  for (const t of tables) {
    const h = t.headers
    const iYear = col(h, /^year$/i)
    const iSeries = col(h, /^series/i)
    const iName = col(h, /model name|^casting|^name$/i)
    const iColNo = col(h, /^col/i)
    const iNotes = col(h, /notes/i)
    const iTampo = col(h, /tampo/i)
    const iBase = col(h, /^base/i)
    const iWheels = col(h, /wheel/i)
    const iToy = col(h, /^toy/i)
    const iPhoto = col(h, /^photo/i)
    const sectionHunt = source.kind === 'hunts' ? (/super/i.test(t.heading) ? 'Super Treasure Hunt' : 'Treasure Hunt') : null

    for (const row of t.rows) {
      const photo = iPhoto > -1 && row[iPhoto] ? row[iPhoto].image : null
      if (!photo) continue
      const series = cellText(row, iSeries)
      const notes = cellText(row, iNotes)
      const tampo = cellText(row, iTampo)
      const base = cellText(row, iBase)
      const wheels = cellText(row, iWheels)
      const colNo = cellText(row, iColNo)
      const name = source.name || cellText(row, iName)
      if (!name) continue
      if (SKIP.test(series + ' ' + notes)) continue

      let rarity = null
      if (source.kind === 'hunts') rarity = sectionHunt
      else if (source.kind === 'premium') rarity = 'Premium'
      else {
        rarity = huntFrom(notes) || huntFrom(series)
        if (!rarity && source.kind === 'mainline' && /treasure hunt flame|\bth logo\b/i.test(tampo)) rarity = 'Treasure Hunt'
        // Multipacks first: "European Car Culture Themed Multipack" is a
        // mainline multipack, not Car Culture.
        if (!rarity && MULTIPACK.test(series)) rarity = 'Common'
        if (!rarity && (PREMIUM_SERIES.test(series) || (/^rr/i.test(wheels) && /metal/i.test(base)))) rarity = 'Premium'
        if (!rarity && /^\d{1,3}\/\d{2,3}$/.test(colNo)) rarity = 'Common'
      }
      if (!rarity) continue

      const year = source.year || parseInt(cellText(row, iYear), 10) || null
      items.push({
        id: '',
        name: name.replace(/\s*\((19|20)\d{2}\)$/, ''),
        series: series.replace(/\s+\d+\/\d+$/, '') || null,
        release_year: year,
        casting_year: source.castingYear || null,
        rarity,
        line: lineFor(rarity),
        price_band_inr: bandFor(rarity),
        toy_number: cellText(row, iToy) || null,
        image_url: photo,
        source_page: source.page
      })
      if (source.limit && items.length >= source.limit) return items
    }
  }
  return items
}

// Stable ids and no duplicate photos across pages.
export function finalise(items) {
  const seen = new Set()
  const out = []
  for (const it of items) {
    const key = it.image_url.replace(/\?.*$/, '')
    if (seen.has(key)) continue
    seen.add(key)
    const slug = (it.name + '-' + (it.release_year || '') + '-' + it.rarity)
      .toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
    out.push(Object.assign({}, it, { id: String(out.length + 1).padStart(3, '0') + '-' + slug }))
  }
  return out
}

// A smaller copy of the wiki image, so a photo never exceeds the vision API's
// size limit. Fandom serves these from the same URL with a size suffix.
export function sizedImageUrl(url, width = 1024) {
  return url.replace(/\/revision\/latest(?:\/scale-to-width-down\/\d+)?/, '/revision/latest/scale-to-width-down/' + width)
}
