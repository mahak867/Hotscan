// Reads the version tables on a Hot Wheels Wiki page (MediaWiki "parse" HTML)
// into plain rows. Handles rowspan and colspan, which the wiki uses when two
// versions share a photo or a series cell.

function clean(s) {
  return String(s || '').replace(/ /g, ' ').replace(/\[\d+\]/g, '').replace(/\s+/g, ' ').trim()
}

// The full-size image behind a table cell, if the cell links to one.
// Wiki thumbnails are lazy-loaded, so the <a href> is the reliable source.
export function imageFromCell(cell) {
  if (!cell) return null
  const links = cell.querySelectorAll('a[href]')
  for (const a of links) {
    const href = a.getAttribute('href') || ''
    if (/^https:\/\/static\.wikia\.nocookie\.net\/hotwheels\/images\//.test(href)) return href
  }
  return null
}

function headingBefore(table) {
  let n = table
  while (n) {
    let p = n.previousElementSibling
    while (p) {
      if (/^H[1-4]$/.test(p.tagName)) return clean(p.textContent.replace(/\[edit\]|Sign in to edit/gi, ''))
      const inner = p.querySelectorAll ? p.querySelectorAll('h2, h3, h4') : []
      if (inner.length) return clean(inner[inner.length - 1].textContent.replace(/\[edit\]|Sign in to edit/gi, ''))
      p = p.previousElementSibling
    }
    n = n.parentElement
  }
  return ''
}

// Returns [{ heading, headers: [..], rows: [[{ text, image }]] }] for every
// table that has a Photo column.
export function parseWikiTables(html, JSDOM) {
  const doc = new JSDOM(html).window.document
  const out = []
  for (const table of doc.querySelectorAll('table')) {
    const trs = Array.from(table.querySelectorAll('tr')).filter((tr) => tr.closest('table') === table)
    if (trs.length < 2) continue
    const headers = Array.from(trs[0].children).map((c) => clean(c.textContent))
    if (!headers.some((h) => /^photo/i.test(h))) continue
    const pending = [] // column index -> { cell, left }
    const rows = []
    for (const tr of trs.slice(1)) {
      const cells = Array.from(tr.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH')
      if (!cells.length) continue
      const row = []
      let col = 0
      let i = 0
      while (col < headers.length && (i < cells.length || pending[col])) {
        if (pending[col] && pending[col].left > 0) {
          row[col] = pending[col].value
          pending[col].left--
          col++
          continue
        }
        const c = cells[i++]
        if (!c) break
        const value = { text: clean(c.textContent), image: imageFromCell(c) }
        const span = Math.max(1, parseInt(c.getAttribute('colspan') || '1', 10))
        const down = Math.max(1, parseInt(c.getAttribute('rowspan') || '1', 10))
        for (let k = 0; k < span; k++) {
          row[col + k] = value
          if (down > 1) pending[col + k] = { value, left: down - 1 }
        }
        col += span
      }
      if (row.length) rows.push(row)
    }
    out.push({ heading: headingBefore(table), headers, rows })
  }
  return out
}
