'use strict'

const MAX_BYTES = 500000
const MAX_TIME = 3600000000 - 1
const MAX_SHIFT = 5000

function readTime(value, error = 'badTime') {
  const match = typeof value === 'string' &&
    value.trim().match(/^(\d{2,3}):([0-5]\d):([0-5]\d)[,.](\d{3})$/)
  if (!match) throw Error(error)
  const [, hours, minutes, seconds, ms] = match
  return +hours * 3600000 + +minutes * 60000 + +seconds * 1000 + +ms
}

function stamp(value) {
  if (!Number.isInteger(value) || value < 0 || value > MAX_TIME)
    throw Error('outOfRange')
  const pad = (n) => String(n).padStart(2, '0')
  return [
    Math.floor(value / 3600000),
    Math.floor(value / 60000) % 60,
    Math.floor(value / 1000) % 60,
  ].map(pad).join(':') + ',' + String(value % 1000).padStart(3, '0')
}

function parseDocument(text) {
  if (typeof text !== 'string') throw Error('emptySource')
  if (text.length > MAX_BYTES || new TextEncoder().encode(text).length > MAX_BYTES)
    throw Error('tooLarge')
  if (!text.trim()) throw Error('emptySource')
  if (/[\x00-\x08\x0b\x0c\x0e-\x1f]/.test(text)) throw Error('badSrt')
  const cues = []
  // Textarea selections use UTF-16 offsets with LF line endings, even for
  // CRLF files. Capture the dialogue while parsing so repeats are unambiguous.
  const ranges = []
  let offset = 0
  let start = 0
  let block = []
  function appendCue() {
    if (!block.length) return
    if (cues.length >= 2000) throw Error('tooMany')
    if (block.length < 3 || !/^\d+$/.test(block[0].trim()))
      throw Error('badSrt')
    const times = block[1].split('-->')
    if (times.length !== 2) throw Error('badSrt')
    const [a, b] = times.map((time) => readTime(time, 'badSrt'))
    const lines = block.slice(2)
    // A second timing line in the body usually means a missing blank separator.
    if (b <= a || lines.some((line) => /^\s*\d+:\d+:.*-->/.test(line)))
      throw Error('badSrt')
    if (cues.length && a <= cues[cues.length - 1].a) throw Error('startOrder')
    const dialogue = lines.join('\n')
    cues.push({ a, b, text: dialogue, n: cues.length + 1 })
    ranges.push({ start, end: start + dialogue.length })
    block = []
  }
  for (const line of text.split(/\r\n?|\n/)) {
    if (line.trim()) {
      if (block.length === 2) start = offset
      block.push(line)
    } else appendCue()
    offset += line.length + 1
  }
  appendCue()
  return { cues, ranges }
}

function parseSrt(text) {
  return parseDocument(text).cues
}

function serializeSrt(cues) {
  return cues.map(({ n, a, b, text }) =>
    n + '\n' + stamp(a) + ' --> ' + stamp(b) + '\n' + text,
  ).join('\n\n') + '\n'
}

function readOffset(value) {
  if (typeof value !== 'string' || !/^[+-]?\d+$/.test(value) || Math.abs(Number(value)) > MAX_SHIFT)
    throw Error('badOffset')
  return Number(value)
}

// Anchor numbers refer to the source, never to an earlier preview.
function twoPointMap(cues, { first, last, firstTime, lastTime }) {
  if (!Number.isInteger(first) || !Number.isInteger(last) ||
      first < 1 || last > cues.length || first >= last) throw Error('anchorOrder')
  const x = cues[first - 1].a
  const span = cues[last - 1].a - x
  if (span <= 0) throw Error('anchorOrder')
  const y = readTime(firstTime, 'badFirst')
  const end = readTime(lastTime, 'badLast')
  if (end <= y) throw Error('targetOrder')

  // Products near 999 hours exceed Number's exact integer range. Round once
  // to the nearest millisecond, breaking ties toward the later time.
  const rise = BigInt(end - y)
  const run = BigInt(span)
  return (time) => {
    const numerator = BigInt(time - x) * rise
    const floor = numerator / run - (numerator % run < 0n ? 1n : 0n)
    return y + Number(floor + ((numerator - floor * run) * 2n >= run ? 1n : 0n))
  }
}

function overlap(cues, i) {
  const next = cues[i + 1]
  return next ? Math.max(0, Math.min(cues[i].b, next.b) - next.a) : 0
}

function retime(source, { ms = 0, sync = null, trim = false } = {}) {
  if (!source.length) throw Error('emptySource')
  if (!Number.isSafeInteger(ms)) throw Error('badOffset')
  const map = sync ? twoPointMap(source, sync) : (time) => time + ms
  const cues = source.map((cue) => {
    const a = map(cue.a)
    const b = Math.max(a + 1, map(cue.b))
    if (a < 0 || a >= MAX_TIME || !Number.isSafeInteger(b)) throw Error('outOfRange')
    return { ...cue, a, b }
  })
  const changes = cues.map((cue, i) => {
    const next = cues[i + 1]
    if (next && next.a <= cue.a) throw Error('collapsed')
    const cut = trim && next ? Math.max(0, cue.b - next.a) : 0
    cue.b -= cut
    if (cue.b > MAX_TIME) throw Error('outOfRange')
    return { before: overlap(source, i), cut }
  })
  for (let i = 0; i < cues.length; i++) changes[i].after = overlap(cues, i)
  return { cues, changes }
}

function shift(items, ms, trim) {
  return retime(items, { ms, trim }).cues
}

if (typeof module !== 'undefined') module.exports = {
  MAX_BYTES, MAX_TIME, readTime, readOffset, stamp, parseDocument, parseSrt, serializeSrt, retime, shift,
}
