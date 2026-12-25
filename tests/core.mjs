import assert from 'node:assert/strict'
import test from 'node:test'
import core from '../core.js'
const { parseSrt, stamp, shift } = core
test('CueTrellis · parseSrt stamp shift', () => {
  const cues = parseSrt(
    '1\n00:00:01,100 --> 00:00:02,000\nx\n\n2\n00:00:01,900 --> 00:00:03,000\ny',
  )
  assert.equal(stamp(shift(cues, 10, true)[0].b), '00:00:01,910')
  assert.throws(() => shift(cues, -2000, true))
  assert.throws(() => parseSrt('bad'))
})

const { MAX_BYTES, MAX_TIME, readTime, readOffset, serializeSrt, retime } = core
const makeCues = (pairs) => pairs.map(([a, b], index) => ({
  n: index + 1, a, b, text: 'line ' + index,
}))
const positions = (cues) => cues.map(({ a, b }) => [a, b])
const anchors = (first, last, a, b) => ({
  first, last, firstTime: stamp(a), lastTime: stamp(b),
})

test('hour rollover, comma and dot milliseconds, zero and valid endpoints', () => {
  for (const ms of [0, 1, 10, 999, 59999, 60000, 3599999, 3600000, 360000000, MAX_TIME])
    assert.equal(readTime(stamp(ms)), ms)
  assert.equal(stamp(MAX_TIME), '999:59:59,999')
  assert.equal(stamp(readTime(' 00:59:59.999 ') + 1), '01:00:00,000')
  for (const value of ['', '  ', '0', null, undefined, 0, '-01:00:00,000',
    '00:60:00,000', '00:00:60,000', '00:00:00,12', '1000:00:00,000',
    '00:00:00,1000', '0:0:0.5', '00:00:00,000x']) {
    assert.throws(() => readTime(value), /badTime/)
  }
  for (const value of [1.1, NaN, Infinity, -1, MAX_TIME + 1])
    assert.throws(() => stamp(value), /outOfRange/)
})

test('offset is signed whole milliseconds, including zero, never implicit zero', () => {
  for (const value of ['-5000', '-1', '0', '+1', '5000'])
    assert.equal(readOffset(value), Number(value))
  for (const value of ['', ' ', null, '-5001', '5001', '0.1', '1e3', '100ms'])
    assert.throws(() => readOffset(value), /badOffset/)
  assert.throws(() => shift(makeCues([[0, 1]]), 1.1, false), /badOffset/)
  const source = makeCues([[650, 2540], [2260, 3610], [4150, 6240], [5930, 7700], [8250, 9500]])
  const result = retime(source, { ms: 250, trim: true })
  assert.deepEqual(positions(result.cues), [[900, 2510], [2510, 3860], [4400, 6180], [6180, 7950], [8500, 9750]])
  assert.deepEqual(result.changes.map(({ cut }) => cut), [280, 0, 310, 0, 0])
  assert.deepEqual(retime(source).cues, source)
  assert.equal(shift(source, -650, false)[0].a, 0)
  assert.throws(() => shift(source, -651, false), /outOfRange/)
  assert.throws(() => shift(makeCues([[MAX_TIME - 1, MAX_TIME]]), 1, false), /outOfRange/)
})

test('SRT round-trip preserves spaces, markup, Unicode and dialogue line breaks', () => {
  const lines = ['  甲 & <b>乙</b>  ', '🎙️  ', '  tercera línea ', '  </textarea><script>  ']
  const srt = '\uFEFF1\r\n00:59:59.999 --> 01:00:00,010\r\n' + lines.slice(0, 2).join('\r\n') +
    '\r\n \t\r\n\r\n2\r01:00:00,005 --> 01:00:01,000\r' + lines.slice(2).join('\r') + '\r'
  const cues = parseSrt(srt)
  const shifted = shift(cues, 1, true)
  assert.deepEqual(cues.map((cue) => cue.text), [lines.slice(0, 2).join('\n'), lines.slice(2).join('\n')])
  const file = serializeSrt(shifted)
  assert.equal(file, '1\n01:00:00,000 --> 01:00:00,006\n' + lines.slice(0, 2).join('\n') +
    '\n\n2\n01:00:00,006 --> 01:00:01,001\n' + lines.slice(2).join('\n') + '\n')
  assert.deepEqual(parseSrt(file), shifted)
})

test('malformed, empty, unordered and oversized input is rejected', () => {
  const one = '1\n00:00:01,000 --> 00:00:02,000\nx'
  const two = '2\n00:00:02,000 --> 00:00:03,000\ny'
  for (const input of ['', ' \n', null, 'a\n' + one, one.replace('1\n', 'A\n'),
    one.slice(0, -1), one.slice(0, -1) + '  ', one.replace('-->', '->'),
    one.replace('02,000', '01,000'), one.replace('02,000', '00,999'),
    one.replace('01,000', '01,10'), one + '\0', one + '\n' + two,
    one + '\n\n' + one, two + '\n\n' + one]) {
    assert.throws(() => parseSrt(input))
  }
  const exact = one.padEnd(MAX_BYTES, 'a')
  assert.equal(parseSrt(exact).length, 1)
  assert.throws(() => parseSrt(exact + 'x'), /tooLarge/)
  assert.throws(() => parseSrt(one + '渡'.repeat(166667)), /tooLarge/)
  const many = makeCues(Array.from({ length: 2001 }, (_, i) => [i, i + 1]))
  assert.equal(parseSrt(serializeSrt(many.slice(1))).length, 2000)
  assert.throws(() => parseSrt(serializeSrt(many)), /tooMany/)
})

test('two original starts determine every start and end, even outside the anchors', () => {
  const source = makeCues([[1000, 1200], [2000, 2500], [3000, 3600], [4000, 4100], [5000, 6000]])
  const original = structuredClone(source)
  const sync = anchors(2, 4, 3598500, 3601500)
  const { cues } = retime(source, { sync })
  assert.deepEqual(positions(cues), [
    [3597000, 3597300], [3598500, 3599250], [3600000, 3600900],
    [3601500, 3601650], [3603000, 3604500],
  ])
  assert.deepEqual(parseSrt(serializeSrt(cues)), cues)
  assert.deepEqual(source, original)
  assert.deepEqual(retime(source, { sync: anchors(1, 5, 0, 4000) }).cues, shift(source, -1000))
  assert.deepEqual(retime(source, { sync: anchors(2, 4, 2000, 4000) }).cues, original)
})

test('round nearest, including negative deltas, retain 1 ms, reject start collisions', () => {
  const source = makeCues([[1, 2], [4, 5], [8, 9]])
  assert.deepEqual(positions(retime(source, { sync: anchors(2, 3, 3, 5) }).cues),
    [[2, 3], [3, 4], [5, 6]])
  const short = makeCues([[0, 1], [10, 11], [20, 21]])
  assert.deepEqual(positions(retime(short, { sync: anchors(1, 3, 0, 2), trim: true }).cues),
    [[0, 1], [1, 2], [2, 3]])
  assert.throws(() => retime(short, { sync: anchors(1, 3, 0, 1) }), /collapsed/)
  assert.throws(() => retime(source, { sync: anchors(2, 3, 0, 3) }), /outOfRange/)
  assert.throws(() => retime(source, { sync: anchors(1, 3, 0, MAX_TIME) }), /outOfRange/)
})

test('exact rounding with a product larger than a safe JS integer', () => {
  // (run - 1) / run times the midpoint is just below a half millisecond.
  const run = 3500000001
  const source = makeCues([[0, 1], [1750000001, 1750000002], [run, run + 1]])
  const { cues } = retime(source, { sync: anchors(1, 3, 0, run - 1) })
  assert.equal(cues[1].a, 1750000000)
  assert.equal(cues[2].a, run - 1)
})

test('compare adjacent overlap separately from actual trim after stretching', () => {
  const source = makeCues([[0, 500], [100, 200], [200, 300]])
  const sync = anchors(1, 3, 0, 300)
  const plain = retime(source, { sync })
  assert.deepEqual(plain.changes[0], { before: 100, after: 150, cut: 0 })
  const clipped = retime(source, { sync, trim: true })
  assert.deepEqual(clipped.changes, [
    { before: 100, after: 0, cut: 600 },
    { before: 0, after: 0, cut: 0 },
    { before: 0, after: 0, cut: 0 },
  ])
  assert.deepEqual(positions(clipped.cues), [[0, 150], [150, 300], [300, 450]])
  assert.equal(plain.cues[0].b, 750)
  assert.equal(source[0].b, 500)
})

test('require two different increasing source cues and valid increasing target starts', () => {
  const source = makeCues([[1, 2], [3, 4]])
  const check = (sync) => retime(source, { sync })
  for (const [first, last] of [[1, 1], [2, 1], [0, 1], [1, 3], [1.5, 2], [null, 2]])
    assert.throws(() => check(anchors(first, last, 0, 1)), /anchorOrder/)
  const good = anchors(1, 2, 0, 1)
  for (const time of ['', ' ', null, undefined, 0, '00:60:00,000', '1.5']) {
    assert.throws(() => check({ ...good, firstTime: time }), /badFirst/)
    assert.throws(() => check({ ...good, lastTime: time }), /badLast/)
  }
  assert.throws(() => check(anchors(1, 2, 1, 1)), /targetOrder/)
  assert.throws(() => check(anchors(1, 2, 1, 0)), /targetOrder/)
  assert.throws(() => retime(source.slice(0, 1), { sync: good }), /anchorOrder/)
})

test('trimming can bring a long end back within the export range', () => {
  const source = makeCues([[0, MAX_TIME], [500, 1000]])
  assert.throws(() => shift(source, 1, false), /outOfRange/)
  assert.deepEqual(positions(shift(source, 1, true)), [[1, 501], [501, 1001]])
})
