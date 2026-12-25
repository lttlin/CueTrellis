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
