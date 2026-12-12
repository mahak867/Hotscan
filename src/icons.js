// Inline SVG icons. The sprite lives in index.html (see scripts/build-icons.mjs).
// ic('camera') -> <svg class="ic">…</svg>, sized by the surrounding font-size.
export function ic(name, cls) {
  return '<svg class="ic' + (cls ? ' ' + cls : '') + '" aria-hidden="true" focusable="false"><use href="#i-' + name + '"/></svg>'
}

// Older code wrote labels like '📤 Share'. These turn a leading emoji into
// the matching icon so every label uses the same icon set.
export const EMOJI_ICON = {
  "🔑": 'key-round',
  "📷": 'camera',
  "🔢": 'scan-barcode',
  "💰": 'indian-rupee',
  "🕵": 'shield-check',
  "🚗": 'car-front',
  "🖼": 'image',
  "📁": 'images',
  "📦": 'package',
  "🔖": 'tag',
  "📋": 'clipboard-list',
  "🔍": 'search',
  "🔎": 'search',
  "💡": 'lightbulb',
  "📸": 'camera',
  "👁": 'eye',
  "✅": 'circle-check',
  "🤔": 'circle-help',
  "📊": 'chart-column',
  "📈": 'trending-up',
  "📉": 'trending-down',
  "📣": 'megaphone',
  "🧑‍🤝‍🧑": 'users',
  "🛒": 'shopping-cart',
  "❤": 'heart',
  "➕": 'plus',
  "🔔": 'bell',
  "💸": 'banknote',
  "📤": 'share',
  "🔄": 'rotate-ccw',
  "🔆": 'sun',
  "🎯": 'target',
  "⚠": 'triangle-alert',
  "📄": 'file-text',
  "☰": 'list',
  "🔥": 'flame',
  "⭐": 'star',
  "🏆": 'trophy',
  "🎁": 'gift',
  "✕": 'x',
  "🏷": 'tag',
  "📍": 'map-pin',
  "📅": 'calendar',
  "💬": 'message-circle',
  "👤": 'user',
  "☁": 'cloud',
  "🔒": 'lock',
  "🤝": 'handshake',
  "🕐": 'clock',
  "🔗": 'link',
  "🎉": 'party-popper',
  "🚪": 'log-out',
  "🏬": 'store',
  "🏪": 'store',
  "🗑": 'trash-2',
  "👥": 'users',
  "📬": 'mail-check',
  "📡": 'wifi-off',
  "⚡": 'zap',
  "💎": 'gem',
  "👑": 'crown',
  "💫": 'sparkles',
  "🔶": 'diamond',
  "🏎": 'car',
  "🚙": 'car',
  "🚕": 'car',
  "🚐": 'bus',
  "🛻": 'truck',
  "📚": 'book-open',
  "❌": 'circle-x',
  "✓": 'check',
  "✏": 'pencil',
  "🔐": 'lock',
  "⚙": 'settings',
  "🏁": 'flag',
  "👍": 'thumbs-up',
  "👎": 'thumbs-down',
  "🚀": 'rocket',
  "🤑": 'badge-indian-rupee',
  "❓": 'circle-help',
  "🚫": 'ban',
  "★": 'star',
  "⏳": 'loader-circle',
  "ℹ": 'info',
  "✔": 'check',
  "☆": 'star',
  "➡": 'arrow-right',
  "👉": 'arrow-right'
}

var LEAD = /^\s*((?:[\u2190-\u21FF\u2600-\u27BF\u2B50\u2705\u26A0\u2139\u23F3\u2714]|[\uD83C-\uD83E][\uDC00-\uDFFF])\uFE0F?(?:\u200D(?:[\u2600-\u27BF]|[\uD83C-\uD83E][\uDC00-\uDFFF])\uFE0F?)*)\s*/
var EDGE = /(?:\s*(?:[\u2600-\u27BF\u2B50\u2705\u26A0]|[\uD83C-\uD83E][\uDC00-\uDFFF])\uFE0F?)+\s*$/

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

// Splits '📤 Share' into { icon: 'share', text: 'Share' }. Arrows stay as text.
export function splitIcon(str) {
  str = String(str == null ? '' : str)
  var m = str.match(LEAD)
  var icon = null
  if (m && !/^[\u2190-\u21FF]$/.test(m[1])) {
    icon = EMOJI_ICON[m[1].replace(/\uFE0F/g, '')] || null
    str = str.slice(m[0].length)
  }
  return { icon: icon, text: str.replace(EDGE, '') }
}

// el.textContent = '📤 Share'  ->  setIconText(el, '📤 Share')
export function setIconText(el, str) {
  if (!el) return
  var p = splitIcon(str)
  el.innerHTML = (p.icon ? ic(p.icon, p.text ? 'ic-lead' : '') : '') + esc(p.text)
}

// Same, for a slot that shows only an icon (verdict, trend, dialog).
export function setIcon(el, emoji, fallback) {
  if (!el) return
  var name = EMOJI_ICON[String(emoji || '').replace(/\uFE0F/g, '')] || fallback || 'info'
  el.innerHTML = ic(name)
}
