import assert from 'node:assert/strict'
import test from 'node:test'
import core from '../core.js'
import reading from '../reading.js'
import i18n from '../i18n.js'

const { parseSrt, retime, serializeSrt, stamp, MAX_TIME } = core
const { countCharacters, checkReading, createDurationEdits, readingLimits, stepIssue } = reading
const defaults = readingLimits('12', '1000')
const cues = (data) => data.map(([a, b, text = 'x'], i) => ({ n: i + 1, a, b, text }))
const counts = (source) => source.map(({ text }) => countCharacters(text))
const session = (source) => createDurationEdits(source, counts(source))

function example(language) {
  const times = [[650, 2540], [2260, 3610], [4150, 6240], [5930, 7700], [8250, 9500]]
  return cues(times.map((pair, i) => [...pair, i18n.messages[language].lines[i]]))
}

test('the English example previews a single safe extension, then exports and undoes it', () => {
  const source = example('en')
  const original = serializeSrt(source)
  const timed = retime(source)
  const edits = session(timed.cues)
  const report = () => checkReading(edits.cues, counts(source), defaults)
  const selected = stepIssue(report().flagged, -1, 1)
  assert.equal(selected, 3)
  const fix = edits.review(selected, defaults)
  assert.deepEqual(fix, {
    index: 3, characters: 23, from: 7700, to: 7847, extra: 147, duration: 1917, gap: 550,
  })
  assert.equal(serializeSrt(edits.cues), original)
  assert.equal(edits.confirm(fix), true)
  assert.equal(edits.confirm(fix), false)
  assert.equal(edits.last, fix)
  assert.deepEqual(report().flagged, [])
  assert.equal(report().entries[3].duration, 1917)
  assert.equal(serializeSrt(edits.cues), original.replace('00:00:07,700', '00:00:07,847'))
  assert.deepEqual(retime(edits.cues).changes.map(c => c.after), timed.changes.map(c => c.after))
  assert.equal(serializeSrt(timed.cues), original)
  assert.equal(serializeSrt(source), original)
  assert.equal(edits.undo(), fix)
  assert.equal(edits.last, undefined)
  assert.equal(edits.undo(), null)
  assert.equal(serializeSrt(edits.cues), original)
  assert.deepEqual(report().flagged, [3])
})

test('the Chinese example updates short counts and keeps the final cue unchanged', () => {
  const source = example('zh-Hans')
  const edits = session(source)
  const limits = readingLimits('12', '1500')
  const report = () => checkReading(edits.cues, counts(source), limits)
  assert.deepEqual(report().flagged, [1, 4])
  const plan = edits.review(1, limits)
  assert.equal(plan.extra, 150)
  assert.equal(plan.gap, 540)
  assert.equal(edits.confirm(plan), true)
  assert.equal(report().shortCount, 1)
  assert.equal(serializeSrt(edits.cues), serializeSrt(source).replace('00:00:03,610', '00:00:03,760'))
  assert.equal(edits.review(stepIssue(report().flagged, 1, 1), limits).reason, 'lastCue')
  assert.equal(edits.undo(), plan)
  assert.equal(report().shortCount, 2)
  assert.deepEqual(edits.review(1, readingLimits('12', '2000')), {
    reason: 'smallGap', extra: 650, gap: 540,
  })
})

test('round the speed requirement up even for 1 ms and permit an exact fit', () => {
  const text = '<b>你</b> 👩🏽‍🚀\nabcdefghijk'
  const source = cues([[3599500, 3600583, text], [3600584, 3602000]])
  const edits = session(source)
  const fix = edits.review(0, defaults)
  assert.equal(fix.characters, 13)
  assert.equal(fix.duration, 1084)
  assert.equal(fix.extra, 1)
  assert.equal(fix.gap, 1)
  assert.equal(stamp(fix.to), '01:00:00,584')
  assert.equal(edits.confirm(fix), true)
  assert.equal(edits.cues[0].b, source[1].a)
  assert.equal(edits.cues[0].a, source[0].a)
  assert.equal(edits.review(0, defaults), null)
  assert.deepEqual(parseSrt(serializeSrt(edits.cues)), edits.cues)
  assert.equal(edits.cues[0].text, text)
  assert.deepEqual(checkReading(edits.cues, counts(source), defaults).flagged, [])
})

test('both requirements must fit, never partially fill a gap or move the next cue', () => {
  const source = cues([[0, 200, '1234567890123'], [1499, 1600]])
  const edits = session(source)
  const minimumWins = readingLimits('12', '1500')
  const blocked = edits.review(0, minimumWins)
  assert.deepEqual(blocked, { reason: 'smallGap', extra: 1300, gap: 1299 })
  assert.equal(edits.confirm(blocked), false)
  assert.deepEqual(edits.cues, source)
  const speedWins = edits.review(0, defaults)
  assert.equal(speedWins.to, 1084)
  assert.equal(edits.confirm(speedWins), true)
  assert.equal(edits.cues[0].b, 1084)
  assert.deepEqual(edits.cues[1], source[1])
  assert.equal(edits.review(0, minimumWins).reason, 'smallGap')
})

test('no change for a touching or overlapping next cue, occupied gap, or unknown last end', () => {
  const original = cues([[0, 1200], [500, 600], [700, 900], [2000, 2100]])
  const nested = session(original)
  const occupied = nested.review(2, defaults)
  assert.deepEqual(occupied, { reason: 'occupied', extra: 800, earlier: 1 })
  assert.equal(nested.confirm(occupied), false)
  const trimmed = retime(original, { trim: true })
  const afterTrim = session(trimmed.cues)
  assert.equal(afterTrim.review(0, defaults).reason, 'noGap')
  assert.equal(afterTrim.confirm(afterTrim.review(2, defaults)), true)
  assert.equal(afterTrim.cues[2].b, 1700)
  assert.equal(trimmed.changes[0].cut, 700)
  assert.equal(trimmed.cues[2].b, 900)
  for (const end of [400, 401]) {
    const source = cues([[0, end], [400, 650]])
    const edits = session(source)
    const proposal = edits.review(0, defaults)
    assert.equal(proposal.reason, 'noGap')
    assert.equal(edits.confirm(proposal), false)
    assert.deepEqual(edits.cues, source)
  }
  const tail = session(cues([[MAX_TIME - 1, MAX_TIME]]))
  const last = tail.review(0, defaults)
  assert.deepEqual(last, { reason: 'lastCue', extra: 999 })
  assert.equal(tail.confirm(last), false)
  assert.equal(tail.cues[0].b, MAX_TIME)
})

test('several edits after two-point sync undo in reverse order, including repeat edits', () => {
  const source = cues([[1000, 1200], [3000, 3500], [5500, 6501]])
  const sync = { first: 1, last: 2, firstTime: '00:00:01,500', lastTime: '00:00:02,500' }
  const timed = retime(source, { sync, trim: true })
  const edits = session(timed.cues)
  const original = serializeSrt(timed.cues)
  const first = edits.review(0, defaults)
  assert.equal(first.from, 1600)
  assert.equal(first.to, 2500)
  assert.equal(edits.confirm(first), true)
  const remaining = checkReading(edits.cues, counts(source), defaults).flagged
  assert.equal(stepIssue(remaining, first.index, 1), 1)
  const second = edits.review(1, defaults)
  assert.equal(edits.confirm(second), true)
  assert.equal(edits.cues[1].b, 3500)
  const stricter = edits.review(1, readingLimits('12', '1200'))
  assert.equal(stricter.from, 3500)
  assert.equal(stricter.to, 3700)
  assert.equal(edits.confirm(stricter), true)
  assert.equal(edits.undo(), stricter)
  assert.equal(edits.cues[1].b, 3500)
  assert.equal(edits.last, second)
  assert.equal(edits.undo(), second)
  assert.equal(edits.cues[0].b, 2500)
  assert.equal(edits.cues[1].b, 2750)
  assert.equal(edits.undo(), first)
  assert.equal(serializeSrt(edits.cues), original)
})

test('reviews expire when navigating, changing limits, undoing or rebuilding the timeline', () => {
  const source = cues([[0, 10], [2000, 2200], [4000, 4800]])
  const edits = session(source)
  const stale = edits.review(0, defaults)
  const other = edits.review(1, defaults)
  assert.equal(edits.confirm(stale), false)
  assert.equal(edits.confirm(other), true)
  const oldLimits = edits.review(0, defaults)
  assert.equal(edits.review(0, null), null)
  assert.equal(edits.confirm(oldLimits), false)
  assert.equal(edits.last, other)
  const stricter = edits.review(0, readingLimits('12', '1800'))
  assert.equal(edits.confirm(oldLimits), false)
  assert.equal(edits.undo(), other)
  assert.equal(edits.confirm(stricter), false)
  const old = edits.review(0, defaults)
  for (const replacement of [
    retime(source, { ms: 300 }).cues,
    cues([[0, 10, 'new'], [2000, 2200], [4000, 4800]]),
  ]) {
    const updated = session(replacement)
    const fresh = updated.review(0, defaults)
    assert.equal(updated.confirm(old), false)
    assert.equal(updated.undo(), null)
    assert.deepEqual(updated.cues, replacement)
    assert.equal(updated.confirm(fresh), true)
    assert.equal(updated.cues[0].b, replacement[0].a + 1000)
  }
})

test('all six locales include each duration message with matching placeholders', () => {
  const expected = {
    reviewHint: [], withinLimits: [], suggestedEnd: [], freeGap: ['gap'],
    applyFix: ['extra'], fixApplied: ['extra', 'n'], undoFix: [], fixExpiry: [],
    fixCleared: [], fixUndone: [], lastCue: ['extra'], noGap: ['extra'],
    smallGap: ['extra', 'gap'], occupied: ['earlier', 'extra'],
  }
  for (const locale of i18n.languages) {
    for (const [name, slots] of Object.entries(expected)) {
      const label = i18n.messages[locale][name]
      assert.ok(label?.trim(), locale + ' ' + name)
      const placeholders = [...label.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort()
      assert.deepEqual(placeholders, slots, locale + ' ' + name)
    }
  }
})
