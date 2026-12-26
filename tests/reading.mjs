import assert from 'node:assert/strict'
import test from 'node:test'
import core from '../core.js'
import reading from '../reading.js'
import i18n from '../i18n.js'

const { parseDocument, parseSrt, retime, serializeSrt } = core
const { countCharacters, readingLimits, checkReading, stepIssue } = reading
const defaults = readingLimits('12', '1000')

function example(language) {
  const times = [[650, 2540], [2260, 3610], [4150, 6240], [5930, 7700], [8250, 9500]]
  return times.map(([a, b], i) => ({
    n: i + 1, a, b, text: i18n.messages[language].lines[i],
  }))
}

function report(cues, limits = defaults) {
  return checkReading(cues, cues.map(({ text }) => countCharacters(text)), limits)
}

test('count visible graphemes across languages, lines and emoji sequences', () => {
  const cases = [
    ['  A b. \n c\t', 4],
    ['\u200b\u200e\u200f\u3000\n\t', 0],
    ['中 文！\nひらがな 한글', 9],
    ['n\u0303 é e\u0301', 3],
    ['\u1112\u1161\u11ab', 1],
    ['👩🏽‍🚀🏳️‍🌈🇪🇸👨‍👩‍👧‍👦1️⃣', 5],
    ['<I>你</i>好<br/>🌍', 3],
    ['{\\an8}{\\i1}<font color="#abc"><b>Go</b></font>{\\i0}', 2],
    ['<i></i>\n{\\an2}', 0],
    ['1 < 2 > 0', 5],
    ['<robot>', 7],
    ['&lt;b&gt; &amp; &#x1F44D;&#127997; &nbsp; &#33;', 6],
  ]
  for (const [text, expected] of cases) {
    assert.equal(countCharacters(text), expected, text)
    assert.equal(countCharacters(text, null), expected, 'fallback ' + text)
  }
})

test('source ranges select exact dialogue, including repeated text, after LF normalization', () => {
  const dialogue = '  <b>👩‍🚀</b>\n同一句  '
  const text = '\uFEFF\n 41 \n 00:00:00.000-->00:00:00.300 \n' + dialogue +
    '\n \t\n\n42\n00:00:00,300 --> 00:00:01,200\n' + dialogue +
    '\n\n43\n00:00:01,200 --> 00:00:01,800\n43\n'
  for (const ending of ['\n', '\r', '\r\n']) {
    const { cues, ranges } = parseDocument(text.replaceAll('\n', ending))
    assert.deepEqual(ranges.map(({ start, end }) => text.slice(start, end)),
      [dialogue, dialogue, '43'])
    assert.equal(ranges[1].start, text.lastIndexOf(dialogue))
    assert.equal(ranges[2].start, text.lastIndexOf('43'))
    assert.deepEqual(parseSrt(serializeSrt(cues)), cues)
  }
})

test('limits are positive integers with explicit ranges and recover after errors', () => {
  assert.deepEqual(readingLimits('1', '1'), { maxCps: 1, minMs: 1 })
  assert.deepEqual(readingLimits('60', '10000'), { maxCps: 60, minMs: 10000 })
  for (const v of ['', ' ', null, undefined, '0', '-1', '2.5', '1e1', 'NaN', 'Infinity']) {
    assert.throws(() => readingLimits(v, '1'), /badRate/)
    assert.throws(() => readingLimits('1', v), /badDuration/)
  }
  assert.throws(() => readingLimits('61', '1'), /badRate/)
  assert.throws(() => readingLimits('1', '10001'), /badDuration/)
  assert.deepEqual(readingLimits('12', '1000'), defaults)
})

test('compare unrounded speed and duration strictly, count a shared issue only once', () => {
  const text = 'abcdefghijkl'
  const cues = [
    { a: 0, b: 1000, text },
    { a: 1000, b: 1999, text },
    { a: 2000, b: 2001, text: '👩‍🚀' },
    { a: 2001, b: 3000, text: '<b></b>' },
    { a: 3000, b: 4001, text },
  ]
  const { entries, fastCount, shortCount, flagged } = report(cues)
  assert.equal(entries[0].cps, 12)
  assert.equal(entries[1].cps.toFixed(1), '12.0')
  assert.equal(entries[1].fast, true)
  assert.equal(entries[2].cps, 1000)
  assert.equal(entries[3].cps, 0)
  assert.equal(fastCount, 2)
  assert.equal(shortCount, 3)
  assert.deepEqual(flagged, [1, 2, 3])
})

test('example uses final trimmed durations while uniform shifts leave reading speed alone', () => {
  const original = example('en')
  const plain = report(original)
  assert.equal(plain.fastCount, 1)
  assert.equal(plain.shortCount, 0)
  assert.deepEqual(plain.flagged, [3])
  assert.equal(plain.entries[2].duration, 2090)
  assert.equal(plain.entries[2].cps.toFixed(1), '10.5')
  assert.deepEqual(report(retime(original, { ms: 250 }).cues), plain)

  const { cues } = retime(original, { trim: true })
  const trimmed = report(cues, readingLimits('12', '1500'))
  assert.deepEqual(trimmed.flagged, [1, 2, 3, 4])
  assert.equal(trimmed.fastCount, 2)
  assert.equal(trimmed.shortCount, 2)
  assert.equal(trimmed.entries[2].characters, 22)
  assert.equal(trimmed.entries[2].duration, 1780)
  assert.equal(trimmed.entries[2].cps.toFixed(1), '12.4')
  assert.equal(trimmed.entries[4].cps, 12)
  const chinese = example('zh-Hans')
  const limits = readingLimits('4', '1500')
  assert.deepEqual(report(chinese, limits).flagged, [1, 2, 4])
  assert.deepEqual(report(retime(chinese, { trim: true }).cues, limits).flagged, [0, 1, 2, 4])
})

test('two-point sync, rounding and trimming feed the check without changing export', () => {
  const input = example('en')
  const sync = { first: 1, last: 5, firstTime: '00:00:00,650', lastTime: '00:00:04,450' }
  const plain = report(retime(input, { sync }).cues)
  assert.equal(plain.fastCount, 4)
  assert.equal(plain.shortCount, 4)
  assert.equal(plain.entries[2].duration, 1045)
  const { cues } = retime(input, { sync, trim: true })
  const before = serializeSrt(cues)
  const checked = report(cues)
  assert.equal(checked.entries[2].duration, 890)
  assert.equal(checked.shortCount, 5)
  assert.equal(checked.fastCount, 4)
  assert.deepEqual(checked.flagged, [0, 1, 2, 3, 4])
  assert.deepEqual(report(cues, readingLimits('60', '1')).flagged, [])
  assert.equal(serializeSrt(cues), before)
  assert.deepEqual(parseSrt(before), cues)
  assert.deepEqual(input, example('en'))
})

test('issue traversal wraps both ways and can continue when the current cue is fixed', () => {
  const flagged = [0, 3, 7]
  assert.equal(stepIssue(flagged, -1, 1), 0)
  assert.equal(stepIssue(flagged, -1, -1), 7)
  assert.equal(stepIssue(flagged, 0, -1), 7)
  assert.equal(stepIssue(flagged, 7, 1), 0)
  assert.equal(stepIssue(flagged, 3, -1), 0)
  assert.equal(stepIssue(flagged, 0, 1), 3)
  assert.equal(stepIssue(flagged, 2, 1), 3)
  assert.equal(stepIssue([3], 3, 1), 3)
  assert.equal(stepIssue([], 7, 1), -1)
  assert.equal(stepIssue([], -1, -1), -1)
})

test('a full file of repeated captions keeps the last selection and the original markup', () => {
  const dialogue = '<i>👩🏽‍🚀</i> Local.\n合成字幕。'
  const input = serializeSrt(Array.from({ length: 2000 }, (_, i) => ({
    a: i * 1000, b: i * 1000 + 1300, n: i + 1, text: dialogue,
  })))
  const { cues, ranges } = parseDocument(input)
  const trimmed = retime(cues, { trim: true }).cues
  const srt = serializeSrt(trimmed)
  const checked = report(trimmed, readingLimits('10', '1500'))
  assert.equal(checked.fastCount, 1999)
  assert.equal(checked.shortCount, 2000)
  assert.equal(checked.flagged.length, 2000)
  const last = ranges[stepIssue(checked.flagged, -1, -1)]
  assert.equal(last.end, input.length - 1)
  assert.equal(input.slice(last.start, last.end), dialogue)
  assert.equal(serializeSrt(trimmed), srt)
})
