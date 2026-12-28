'use strict'

const graphemes = typeof Intl.Segmenter === 'function'
  ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
  : null

// Strip only known markup in a temporary string. A plain comparison such as
// "1 < 2 > 0" and unrecognized angle-bracket text remain part of the dialogue.
const formatting = /<\/?(?:b|i|u|s|strike|em|strong|font|span|br)(?=[\s/>])(?:[^<>"'\r\n]|"[^"<\r\n]*"|'[^'<\r\n]*')*>|\{\\[^{}\r\n]*\}/gi
const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }
function decodeEntity(match, name) {
  if (name[0] !== '#') return entities[name]
  const code = name[1] === 'x' || name[1] === 'X'
    ? parseInt(name.slice(2), 16) : Number(name.slice(1))
  if (!code || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return match
  return String.fromCodePoint(code)
}

// Older engines without Segmenter can still keep combining marks, flags,
// skin tones and joined emoji with their base character.
function approximateCount(text) {
  let count = 0
  let joined = false
  let regional = false
  for (const char of text.normalize('NFC')) {
    if (char === '\u200d') {
      joined = true
      continue
    }
    if (/[\p{Mark}\p{Emoji_Modifier}\p{Default_Ignorable_Code_Point}]/u.test(char)) continue
    const flag = /\p{Regional_Indicator}/u.test(char)
    if (!joined && !(flag && regional) && !/\s/u.test(char)) count++
    regional = flag && !regional
    joined = false
  }
  return count
}

function countCharacters(dialogue, segmenter = graphemes) {
  const text = dialogue.replace(formatting, '').replace(
    /&(amp|lt|gt|quot|apos|nbsp|#\d+|#[xX][a-fA-F0-9]+);/g, decodeEntity,
  )
  if (/^[\x00-\x7f]*$/.test(text)) return text.replace(/\s/g, '').length
  if (!segmenter) return approximateCount(text)
  let count = 0
  for (const { segment } of segmenter.segment(text)) {
    if (/[^\s\p{Default_Ignorable_Code_Point}]/u.test(segment)) count++
  }
  return count
}

function readingLimits(rate, duration) {
  const valid = (value, max) => typeof value === 'string' &&
    /^\d+$/.test(value) && Number(value) >= 1 && Number(value) <= max
  if (!valid(rate, 60)) throw Error('badRate')
  if (!valid(duration, 10000)) throw Error('badDuration')
  return { maxCps: Number(rate), minMs: Number(duration) }
}

// Count text once per source edit. Timing and threshold changes use only the
// cached counts and the final cue intervals, never the untrimmed source times.
function checkReading(cues, counts, { maxCps, minMs }) {
  const flagged = []
  let fastCount = 0
  let shortCount = 0
  const entries = cues.map(({ a, b }, index) => {
    const duration = b - a
    const characters = counts[index]
    const fast = characters * 1000 > maxCps * duration
    const short = duration < minMs
    if (fast) fastCount++
    if (short) shortCount++
    if (fast || short) flagged.push(index)
    return { characters, duration, cps: characters * 1000 / duration, fast, short }
  })
  return { entries, flagged, fastCount, shortCount }
}

function stepIssue(flagged, current, direction) {
  if (!flagged.length) return -1
  if (direction > 0) return flagged.find((i) => i > current) ?? flagged[0]
  for (let i = flagged.length - 1; i >= 0; i--) {
    if (flagged[i] < current) return flagged[i]
  }
  return flagged[flagged.length - 1]
}

function durationFix(cues, index, characters, limits) {
  const cue = cues[index]
  if (!cue || !limits) return null
  const duration = Math.max(limits.minMs, Math.ceil(characters * 1000 / limits.maxCps))
  const extra = duration - (cue.b - cue.a)
  if (extra <= 0) return null

  const next = cues[index + 1]
  if (!next) return { reason: 'lastCue', extra }
  const gap = next.a - cue.b
  if (gap <= 0) return { reason: 'noGap', extra }
  // A long earlier subtitle can surround this cue. Extending into it would
  // increase an existing overlap even though the next start is far enough away.
  for (let i = 0; i < index; i++) {
    if (cues[i].b > cue.b) return { reason: 'occupied', extra, earlier: i + 1 }
  }
  if (gap < extra) return { reason: 'smallGap', extra, gap }
  return { index, from: cue.b, to: cue.b + extra, extra, gap, duration, characters }
}

// One session belongs to one retimed, trimmed timeline. The originals and
// every start stay untouched. Only the most recently reviewed plan can apply.
function createDurationEdits(timeline, counts) {
  const cues = timeline.slice()
  const history = []
  let pending = null
  return {
    cues,
    get last() { return history[history.length - 1] },
    review(index, limits) {
      const plan = durationFix(cues, index, counts[index], limits)
      pending = plan && !plan.reason ? Object.freeze(plan) : null
      return plan
    },
    confirm(plan) {
      if (!pending || plan !== pending) return false
      const { index, to } = pending
      cues[index] = { ...cues[index], b: to }
      history.push(pending)
      pending = null
      return true
    },
    undo() {
      const plan = history.pop()
      if (!plan) return null
      const { index, from } = plan
      cues[index] = { ...cues[index], b: from }
      pending = null
      return plan
    },
  }
}

if (typeof module !== 'undefined') module.exports = {
  countCharacters, readingLimits, checkReading, stepIssue, createDurationEdits,
}
