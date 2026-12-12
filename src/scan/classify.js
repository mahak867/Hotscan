// Turns what the vision model SAW into rarity, line and price band.
//
// The model reports physical evidence (tyres, paint, packaging, base, TH logo).
// Rarity is then decided here, in plain code, so the same photo always gets the
// same answer and every upgrade can be traced to something visible.
//
// This replaces a brand list that forced every Porsche, Ferrari, Lamborghini,
// McLaren and so on to "Premium, ₹800-1500". Hot Wheels sells dozens of those
// castings in the ₹150-200 mainline range, so a loose mainline Huracán was
// shown at five times its price. Brand says nothing about line; tyres, base and
// card do.

// Casting years we are sure of. Anything else is shown as "Unknown" rather
// than a guess (the model was returning confident but wrong years).
export const VERIFIED_YEARS = {
  'custom camaro': '1968', 'custom mustang': '1968', 'custom firebird': '1968',
  'custom corvette': '1968', 'custom volkswagen': '1968', 'hot heap': '1968',
  'python': '1968', 'silhouette': '1968', 'beatnik bandit': '1968', 'deora': '1968',
  'fleetside': '1968', 'chaparral 2g': '1968',
  'volkswagen beach bomb': '1969', 'vw beach bomb': '1969', 'twin mill': '1969',
  '69 dodge charger daytona': '1969',
  'sand crab': '1970', 'snake': '1970', 'mongoose': '1970',
  'boss hoss': '1971', 'rodger dodger': '1974',
  'dodge viper rt/10': '1994', 'toyota supra (a80)': '1995',
  'nissan skyline gt-r (bnr32)': '2000', 'mazda rx-7': '2001', 'honda s2000': '2001',
  'nissan skyline gt-r (r34)': '2002', 'bone shaker': '2006',
  'pagani huayra': '2012', 'audi quattro': '2012', '2jz swap': '2021',
  'lamborghini huracan lp 610-4': '2015', 'porsche 911 gt3 rs': '2016'
}

// Prices are not decided here. Bands, MRP and every clamp live in
// shared/pricing.js, which the price endpoint also uses.

const RARE_TIERS = ['Premium', 'Treasure Hunt', 'Super Treasure Hunt', 'Vintage', 'Error Car']

function lc(v) { return String(v == null ? '' : v).toLowerCase().trim() }

function stripAccents(s) {
  return s.normalize ? s.normalize('NFD').replace(/[̀-ͯ]/g, '') : s
}

// Reads the evidence fields, tolerating older free-text answers.
export function readEvidence(c) {
  c = c || {}
  const wheels = lc(c.wheel_type)
  const tiresRaw = lc(c.tires)
  let tires = 'unclear'
  if (tiresRaw === 'rubber' || /real riders|rubber/.test(wheels)) tires = 'rubber'
  else if (tiresRaw === 'plastic' || /plastic/.test(wheels)) tires = 'plastic'
  if (tiresRaw === 'redline' || /redline|red line|red stripe/.test(wheels)) tires = 'redline'

  const paintRaw = lc(c.paint_finish) + ' ' + lc(c.color)
  let paint = 'enamel'
  if (/spectraflame/.test(paintRaw)) paint = 'spectraflame'
  else if (/zamac/.test(paintRaw)) paint = 'zamac'
  else if (/chrome/.test(paintRaw)) paint = 'chrome'
  else if (/unclear/.test(lc(c.paint_finish))) paint = 'unclear'

  const pack = lc(c.packaging)
  const packaging = ['loose', 'mainline_card', 'premium_card', 'box'].indexOf(pack) > -1 ? pack : 'unclear'

  const base = lc(c.base_material)
  const baseMaterial = base === 'metal' || base === 'plastic' ? base : 'unclear'

  const thLogo = c.th_logo_visible === true || lc(c.th_logo_visible) === 'true'
  return { tires, paint, packaging, baseMaterial, thLogo }
}

// The year, but only if it is one we have verified for this casting.
// Matching is exact on purpose: "Twin Mill III" and "Deora II" are different
// castings from "Twin Mill" and "Deora", so a substring match would lie.
export function verifiedYear(name) {
  let n = stripAccents(lc(name)).replace(/^hot wheels\s+/, '')
  if (!n) return 'Unknown'
  if (VERIFIED_YEARS[n]) return VERIFIED_YEARS[n]
  // Allow a trailing note in brackets or a leading model year: "'69 Twin Mill",
  // "Porsche 911 GT3 RS (2019 Factory Fresh)".
  const bare = n.replace(/\([^)]*\)/g, '').replace(/^'?\d{2}\s+/, '').replace(/\s+/g, ' ').trim()
  return VERIFIED_YEARS[bare] || 'Unknown'
}

// Decides rarity and line from visible evidence. Returns a new object.
export function classifyCar(car) {
  const d = Object.assign({}, car)
  const ev = readEvidence(d)
  const claimed = d.rarity || 'Common'
  const reasons = []
  let rarity

  if (ev.tires === 'redline' || claimed === 'Vintage') {
    rarity = 'Vintage'
    if (ev.tires !== 'redline') d._needsVerification = true
    reasons.push(ev.tires === 'redline' ? 'red stripe on the tyre wall' : 'described as vintage')
  } else if (claimed === 'Error Car') {
    // A factory error cannot be confirmed from one photo.
    rarity = 'Error Car'
    d._needsVerification = true
    d._verifyHint = 'Error cars are hard to confirm from a photo. Compare it with a normal one before paying extra.'
  } else if (ev.thLogo && (ev.tires === 'rubber' || ev.paint === 'spectraflame')) {
    rarity = 'Super Treasure Hunt'
    reasons.push('TH logo', ev.tires === 'rubber' ? 'rubber tyres' : null, ev.paint === 'spectraflame' ? 'Spectraflame paint' : null)
  } else if (ev.thLogo) {
    rarity = 'Treasure Hunt'
    reasons.push('TH flame logo visible')
  } else if (ev.tires === 'rubber' && ev.paint === 'spectraflame' &&
             ev.baseMaterial !== 'metal' && ev.packaging !== 'premium_card' && ev.packaging !== 'box') {
    // Spectraflame + rubber on a mainline-style car is the Super Treasure Hunt
    // recipe; the TH mark is small and often on the side or rear.
    rarity = 'Super Treasure Hunt'
    d._needsVerification = true
    d._verifyHint = 'Spectraflame paint with rubber tyres usually means a Super Treasure Hunt. Look for a small "TH" on the side or rear to confirm.'
    reasons.push('Spectraflame paint', 'rubber tyres', 'no TH mark visible in this photo')
  } else if (ev.tires === 'rubber' || ev.baseMaterial === 'metal' ||
             ev.packaging === 'premium_card' || ev.packaging === 'box') {
    rarity = 'Premium'
    reasons.push(ev.tires === 'rubber' ? 'rubber tyres' : null,
      ev.baseMaterial === 'metal' ? 'metal base' : null,
      ev.packaging === 'premium_card' || ev.packaging === 'box' ? 'premium packaging' : null)
  } else {
    rarity = (claimed === 'Uncommon' || claimed === 'Rare') ? claimed : 'Common'
    reasons.push(ev.tires === 'plastic' ? 'plastic wheels' : null,
      ev.baseMaterial === 'plastic' ? 'plastic base' : null)
    if (RARE_TIERS.indexOf(claimed) > -1) {
      d._verifyHint = 'Priced as a mainline car because no rubber tyres, metal base or premium card is visible. If the tyres are soft rubber, it is a Premium car and worth more.'
    }
  }

  d.rarity = rarity
  // Treasure Hunts and Super Treasure Hunts are hidden inside the mainline.
  d.line = rarity === 'Premium' ? 'Premium' : (rarity === 'Vintage' || rarity === 'Error Car' ? '' : 'Mainline')
  const shown = reasons.filter(Boolean)
  if (shown.length) d.rarity_reason = shown.join(', ').replace(/^./, function (m) { return m.toUpperCase() })
  else if (!d.rarity_reason || /known premium casting/i.test(d.rarity_reason)) d.rarity_reason = 'No special features visible'

  d.casting_year = verifiedYear(d.name)
  if (ev.packaging === 'loose' && /on card/i.test(d.condition || '')) d.condition = 'Near Mint'
  d._evidence = ev
  return d
}
