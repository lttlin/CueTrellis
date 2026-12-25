'use strict'
function parseSrt(text) {
  if (!text.trim() || text.length > 500000) throw Error()
  const groups = text
    .trim()
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
  if (groups.length > 2000) throw Error()
  const read = (s) => {
    const m = s.match(/^(\d{2,}):([0-5]\d):([0-5]\d)[,.](\d{3})$/)
    if (!m || Number(m[1]) > 999) throw Error()
    return +m[1] * 3600000 + +m[2] * 60000 + +m[3] * 1000 + Number(m[4])
  }
  return groups.map((block, i) => {
    const rows = block.split('\n')
    if (!/^\d+$/.test(rows.shift().trim()) || rows.length < 2) throw Error()
    const times = rows
      .shift()
      .trim()
      .split(/\s*-->\s*/)
    if (times.length !== 2) throw Error()
    const [a, b] = times.map(read)
    if (b <= a) throw Error()
    return { a, b, text: rows.join('\n'), n: i + 1 }
  })
}
function stamp(v) {
  const pad = (n) => String(n).padStart(2, '0')
  return (
    [
      Math.floor(v / 3600000),
      Math.floor(v / 60000) % 60,
      Math.floor(v / 1000) % 60,
    ]
      .map(pad)
      .join(':') +
    ',' +
    String(v % 1000).padStart(3, '0')
  )
}
function shift(items, ms, trim) {
  return items.map(({ a, b, text }, i) => {
    const end = trim && items[i + 1] ? Math.min(b, items[i + 1].a) : b
    if (a + ms < 0 || end <= a || end + ms >= 3600000000) throw Error()
    return { ...items[i], text, a: a + ms, b: end + ms }
  })
}
if (typeof module !== 'undefined') module.exports = { parseSrt, stamp, shift }
