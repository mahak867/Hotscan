// Prompts for the vision model. Kept free of browser code so the scan-eval
// script and unit tests can import exactly what the app sends.
//
// The model's job is to READ and DESCRIBE: the casting name and the physical
// evidence. Rarity, line and price are decided afterwards in classify.js, so a
// confident-sounding guess can no longer turn into a price.

const EVIDENCE_RULES = [
  'EVIDENCE — report exactly what you can see, never what a car of this brand usually is:',
  '- tires: "rubber" only if you can see a separate soft rubber tyre fitted over a metal-look rim, usually with tread or white lettering on the sidewall (Real Riders). Most Hot Wheels have one-piece plastic wheels whose black outer ring only looks like a tyre: that is "plastic". "redline" for a red stripe on the tyre wall. If you cannot tell, "unclear".',
  '- paint_finish: "spectraflame" (deep candy-like translucent metallic over bare metal), "metalflake", "enamel" (solid gloss), "matte", "chrome", "zamac" (bare unpainted metal), or "unclear".',
  '- packaging: "loose", "mainline_card" (standard long blister card), "premium_card" (Car Culture, Premium, Boulevard, Team Transport or similar card or box art), "box", or "unclear".',
  '- base_material: "metal" or "plastic" only if the underside of the car is in the photo, else "unclear". A side view never shows the base.',
  '- th_logo_visible: true only if a Treasure Hunt flame logo or a "TH" mark is actually visible on the car or card.',
  '- printed_text: copy any text you can read on the card, sticker or base, verbatim, else "".',
  'Brand never decides rarity: Hot Wheels makes Porsche, Ferrari, Lamborghini, McLaren and Bugatti castings in the cheap mainline too.',
  '',
  'NAME: if printed_text names the car, use that name. Otherwise give the exact casting name you recognise (e.g. "Lamborghini Huracán LP 610-4", not just "Lamborghini"), or "Unknown casting" if unsure.',
  'Look-alike generations: Nissan Skyline GT-R R32 is boxy with a flat nose and round tail lights; R33 is longer and softer; R34 is short and angular, with sharp rectangular headlights, a deep front bumper with large intakes and an adjustable rear wing. Name the generation you actually see.',
  'casting_year: the year the casting first appeared ONLY if you are certain, else "Unknown".',
  'condition: never "Mint on Card" for a loose car.',
  'fun_fact: one fact you are certain of, else "A popular Hot Wheels die-cast casting." Never invent series names or history.'
].join('\n')

const CAR_FIELDS = '"name":"exact casting name or Unknown casting",' +
  '"series":"series or collection printed on the card, else Unknown",' +
  '"casting_year":"year or Unknown",' +
  '"color":"colour name",' +
  '"paint_finish":"spectraflame|metalflake|enamel|matte|chrome|zamac|unclear",' +
  '"tires":"rubber|plastic|redline|unclear",' +
  '"wheel_type":"wheel style, e.g. 5-spoke, PR5, 10-spoke",' +
  '"packaging":"loose|mainline_card|premium_card|box|unclear",' +
  '"base_material":"metal|plastic|unclear",' +
  '"th_logo_visible":false,' +
  '"printed_text":"verbatim text or empty",' +
  '"tampo":"visible graphics or None visible",' +
  '"rarity":"Common|Treasure Hunt|Super Treasure Hunt|Premium|Vintage|Error Car",' +
  '"rarity_reason":"the visible evidence",' +
  '"condition":"Mint on Card|Near Mint|Very Good|Good|Fair",' +
  '"investment":"Low|Medium|High|Very High",' +
  '"investment_reason":"short reason",' +
  '"confidence":80,' +
  '"fun_fact":"certain fact"'

export function singleCarPrompts() {
  const sys = [
    'You identify Mattel Hot Wheels die-cast cars from photos. Visual evidence only — never guess.',
    'FIRST: if this is not a genuine Hot Wheels die-cast car, return {"identified":false,"is_hot_wheels":false,"reason":"<what you see>"}.',
    'confidence: 90-100 all clear, 70-89 mostly clear, 50-69 blurry; below 50 return identified:false.',
    '',
    EVIDENCE_RULES
  ].join('\n')
  const usr = 'Examine this image. Return ONLY valid JSON, no markdown: ' +
    '{"identified":true,"is_hot_wheels":true,' + CAR_FIELDS + '}'
  return { sys, usr }
}

export function multiCarPrompts(photoCount) {
  const multi = photoCount > 1
  const sys = [
    'You identify every Mattel Hot Wheels die-cast car in the photo' + (multi ? 's' : '') + '. Visual evidence only — never guess.',
    'If no Hot Wheels car is visible, return {"total_cars_found":0,"is_hot_wheels":false,"scan_notes":"<what you see>","cars":[]}.',
    'Count only cars you can clearly see. Each physical car gets one entry; the small picture printed on a blister card is not a second car.',
    '',
    EVIDENCE_RULES
  ].concat(multi ? [
    '',
    'The user sent ' + photoCount + ' photos labelled PHOTO 1 to PHOTO ' + photoCount + '. Treat each independently.',
    'Every car entry MUST carry "image_index": the 1-based PHOTO number it came from.',
    'Set is_hot_wheels to false only if none of the photos contain a Hot Wheels car.'
  ] : []).join('\n')
  const usr = (multi ? 'Examine all ' + photoCount + ' photos, one at a time. ' : 'Examine this image. ') +
    'Return ONLY valid JSON, no markdown: {"total_cars_found":N,"is_hot_wheels":true,' +
    '"scan_notes":"brief note on image quality","cars":[{"car_number":1,' +
    (multi ? '"image_index":1,' : '') + CAR_FIELDS + '}]}'
  return { sys, usr }
}
