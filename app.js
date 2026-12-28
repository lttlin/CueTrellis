'use strict'

const $ = (id) => document.getElementById(id)
let strings
let source = []
let sourceError = ''
let fileState = ''
let fileVersion = 0
let result = null
let ranges = []
let characterCounts = []
let readingReport = null
let readingCursor = -1
let rateFormat
let edits = null
let fixNotice = ''

function translate() {
  const preference = $('lang').value
  const language = preference === 'auto'
    ? detectLanguage(navigator.languages, navigator.language)
    : preference
  document.documentElement.lang = language
  strings = messages[language]
  rateFormat = new Intl.NumberFormat(language, {
    minimumFractionDigits: 1, maximumFractionDigits: 1, useGrouping: false,
  })
  for (const el of document.querySelectorAll('[data-i18n]'))
    el.textContent = strings[el.dataset.i18n]
  for (const el of document.querySelectorAll('[data-label]'))
    el.setAttribute('aria-label', strings[el.dataset.label])
}

$('lang').value = readPreference()
$('lang').onchange = () => {
  savePreference($('lang').value)
  translate()
  renderView()
}
window.addEventListener('languagechange', () => {
  if ($('lang').value === 'auto') {
    translate()
    renderView()
  }
})

function resetAnchors() {
  if (!source.length) return
  $('anchorA').value = 1
  $('anchorB').value = source.length
  $('targetA').value = stamp(source[0].a)
  $('targetB').value = stamp(source[source.length - 1].a)
}

function resetTiming() {
  $('trim').checked = false
  $('modeShift').checked = true
  $('offsetValue').value = $('offset').value = 0
  resetAnchors()
}

function setSource({ cues, ranges: positions }) {
  const changedStarts = source.length !== cues.length ||
    cues.some((cue, i) => cue.a !== source[i].a)
  characterCounts = cues.map(({ text }, i) =>
    text === source[i]?.text ? characterCounts[i] : countCharacters(text))
  source = cues
  ranges = positions
  sourceError = ''
  if (source.length === 1) $('modeShift').checked = true
  if (changedStarts) {
    const options = document.createDocumentFragment()
    for (const cue of cues)
      options.append(new Option('#' + cue.n + ' ' + stamp(cue.a), cue.n))
    $('anchorA').replaceChildren(options.cloneNode(true))
    $('anchorB').replaceChildren(options)
    resetAnchors()
  }
  $('rows').replaceChildren()
  document.querySelector('.table-wrap').scrollTop = 0
}

function loadSource(text) {
  const parsed = parseDocument(text)
  fileVersion++
  fileState = ''
  $('srt').value = text
  setSource(parsed)
  resetTiming()
  resetTimeline()
}

$('srt').oninput = () => {
  fileVersion++
  fileState = ''
  try {
    setSource(parseDocument($('srt').value))
  } catch (error) {
    sourceError = error.message
  }
  resetTimeline()
}

$('open').onclick = () => $('file').click()
$('file').onchange = async () => {
  const file = $('file').files[0]
  if (!file) return
  $('file').value = ''
  const version = ++fileVersion
  fileState = 'loading'
  resetTimeline()
  try {
    if (!/\.srt$/i.test(file.name)) throw Error('fileError')
    if (file.size > MAX_BYTES) throw Error('tooLarge')
    const bytes = await file.arrayBuffer()
    if (version !== fileVersion) return
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    loadSource(text)
  } catch (error) {
    if (version !== fileVersion) return
    fileState = Object.hasOwn(strings, error.message) ? error.message : 'fileError'
    resetTimeline()
  }
}

$('demo').onclick = () => {
  const example = [
    [650, 2540],
    [2260, 3610],
    [4150, 6240],
    [5930, 7700],
    [8250, 9500],
  ].map(([a, b], i) => ({ a, b, n: i + 1, text: strings.lines[i] }))
  loadSource(serializeSrt(example))
}
$('reset').onclick = () => {
  fileVersion++
  fileState = ''
  resetTiming()
  resetTimeline()
}

$('offset').oninput = () => {
  $('offsetValue').value = $('offset').value
  resetTimeline()
}
for (const id of ['modeShift', 'modeSync', 'offsetValue', 'trim', 'targetA', 'targetB'])
  $(id).oninput = resetTimeline
for (const side of ['A', 'B']) {
  const anchor = $('anchor' + side)
  anchor.onchange = () => {
    const cue = source[anchor.selectedIndex]
    $('target' + side).value = cue ? stamp(cue.a) : ''
    resetTimeline()
  }
}

function drawTrack(cues, changes) {
  const min = cues[0].a
  const max = Math.max(...cues.map((cue) => cue.b))
  const scale = 100 / (max - min)
  $('status').textContent = stamp(min) + ' → ' + stamp(max)
  // Only numbers and formatted timecodes enter the SVG. Dialogue stays text.
  const ticks = max - min < 4 ? [0, 100] : [0, 25, 50, 75, 100]
  const marks = ticks.map((percent) => {
    const i = percent / 25
    const time = stamp(min + Math.round((max - min) * percent / 100))
    const anchor = i === 0 ? 'start' : i === 4 ? 'end' : 'middle'
    return `<text class="tick tick-${i}" x="${percent}%" y="16" text-anchor="${anchor}">${time}</text>`
  })
  for (const [i, cue] of cues.entries()) {
    const x = (cue.a - min) * scale
    const width = Math.max(0.1, (cue.b - cue.a) * scale)
    const y = 34 + (i % 3) * 37
    const color = changes[i].after ? '#ff846f' : '#efb859'
    marks.push(`<rect x="${x}%" y="${y}" width="${width}%" height="29" rx="4" fill="${color}"/>`)
    if (width >= 3 + String(cue.n).length * 3)
      marks.push(`<text x="${x}%" dx="6" y="${y + 20}" class="cue-number">${cue.n}</text>`)
  }
  $('track').innerHTML = '<svg aria-hidden="true">' + marks.join('') + '</svg>'
}

function makeRow(cue) {
  const row = document.createElement('tr')
  row.dataset.cue = cue.n
  const title = document.createElement('th')
  title.scope = 'row'
  const number = document.createElement('span')
  number.textContent = '#' + cue.n
  const dialogue = document.createElement('span')
  dialogue.textContent = cue.text
  const metric = document.createElement('small')
  metric.className = 'reading-metric'
  title.append(number, dialogue, metric)
  row.append(title)
  for (const name of ['start', 'end', 'overlaps', 'cut']) {
    const cell = row.insertCell()
    cell.className = name
    if (name !== 'cut') {
      const original = document.createElement('span')
      original.className = 'original'
      cell.append(original)
    }
    const adjusted = document.createElement('span')
    adjusted.className = 'adjusted'
    cell.append(adjusted)
  }
  return row
}

function updateCell(cell, value, original) {
  cell.dataset.heading = strings[cell.classList[0]]
  const adjusted = cell.lastElementChild
  if (original !== undefined) {
    const before = cell.firstElementChild
    if (before.textContent !== original) before.textContent = original
    before.hidden = original === value
  }
  if (adjusted.textContent !== value) adjusted.textContent = value
  adjusted.classList.toggle('changed', original === undefined ? value !== '—' : value !== original)
}

function drawPreview(cues, changes) {
  const body = $('rows')
  if (!body.children.length) body.replaceChildren(...source.map(makeRow))
  const duration = (ms) => ms + strings.ms
  for (const [i, cue] of cues.entries()) {
    const { before, after, cut } = changes[i]
    const cells = body.children[i].cells
    updateCell(cells[1], stamp(cue.a), stamp(source[i].a))
    updateCell(cells[2], stamp(cue.b), stamp(source[i].b))
    const hasOverlap = before || after
    updateCell(cells[3], hasOverlap ? duration(after) : '—', hasOverlap ? duration(before) : '—')
    updateCell(cells[4], cut ? duration(cut) : '—')
    cells[3].classList.toggle('warn', after > 0)
  }
}

function readingText({ characters, duration, cps, fast, short }, maxCps) {
  let speed = rateFormat.format(cps)
  // A rounded display value can coincide with the limit even when the exact
  // rate is over it. Keep that distinction visible.
  if (fast && speed === rateFormat.format(maxCps)) speed = '>' + speed
  if (cps > 0 && speed === rateFormat.format(0)) speed = '<' + rateFormat.format(0.1)
  const unit = Array.isArray(strings.chars) ? strings.chars[characters === 1 ? 0 : 1] : strings.chars
  const parts = [characters + unit, duration + strings.ms, speed + strings.cps]
  if (fast) parts.push(strings.fast)
  if (short) parts.push(strings.short)
  return parts.join(' · ')
}

function showReadingPosition() {
  const current = $('rows').querySelector('[aria-current]')
  if (current) current.removeAttribute('aria-current')
  const position = readingReport?.flagged.indexOf(readingCursor) ?? -1
  showDurationFix()
  if (position < 0) {
    $('readingPosition').textContent = ''
    if (edits?.last?.index === readingCursor)
      $('rows').children[readingCursor].setAttribute('aria-current', 'true')
    return
  }
  const row = $('rows').children[readingCursor]
  row.setAttribute('aria-current', 'true')
  $('readingPosition').textContent = '#' + (readingCursor + 1) +
    ' (' + (position + 1) + '/' + readingReport.flagged.length + ') · ' +
    row.querySelector('.reading-metric').textContent
}

function fixMessage(key, values) {
  return strings[key].replace(/\{(\w+)\}/g, (_, name) => values[name])
}

function showDurationFix() {
  const limits = readingReport?.limits
  const plan = edits?.review(readingCursor, limits)
  const last = edits?.last
  const available = plan && !plan.reason
  const ms = (value) => value + strings.ms
  let hint = fixNotice
  if (!hint && readingReport && !plan && !last)
    hint = readingReport.flagged.length ? 'reviewHint' : 'withinLimits'
  $('fixHint').textContent = hint ? strings[hint] : ''
  $('fixOffer').hidden = $('applyFix').disabled = !available
  $('fixReason').textContent = plan?.reason ? fixMessage(plan.reason, {
    extra: ms(plan.extra), gap: ms(plan.gap), earlier: plan.earlier,
  }) : ''
  $('fixFrom').textContent = available ? stamp(plan.from) : ''
  $('fixTo').textContent = available ? stamp(plan.to) : ''
  $('fixDetails').textContent = available ? readingText({
    characters: plan.characters,
    duration: plan.duration,
    cps: plan.characters * 1000 / plan.duration,
  }, limits.maxCps) + ' · ' + fixMessage('freeGap', { gap: ms(plan.gap) }) : ''
  $('applyFix').textContent = available ? fixMessage('applyFix', { extra: ms(plan.extra) }) : ''
  $('applyFix').onclick = available ? () => {
    if (!edits?.confirm(plan)) return
    fixNotice = ''
    renderView()
    $('undoFix').focus()
  } : null
  $('fixHistory').hidden = $('undoFix').disabled = !last
  $('fixApplied').textContent = last ? fixMessage('fixApplied', {
    n: last.index + 1, extra: ms(last.extra),
  }) + ' · ' + stamp(last.from) + ' → ' + stamp(last.to) : ''
}

$('undoFix').onclick = () => {
  const restored = edits?.undo()
  if (!restored) return
  readingCursor = restored.index
  fixNotice = 'fixUndone'
  renderView()
  revealCue()
}

function renderReading() {
  readingReport = null
  $('reading').hidden = !result
  $('cpsLimit').removeAttribute('aria-invalid')
  $('minDuration').removeAttribute('aria-invalid')
  let limits
  if (result) {
    try {
      limits = readingLimits($('cpsLimit').value, $('minDuration').value)
    } catch (error) {
      $(error.message === 'badRate' ? 'cpsLimit' : 'minDuration').setAttribute('aria-invalid', 'true')
      $('limitError').textContent = strings[error.message]
      $('limitSummary').textContent = strings.checkLimits
    }
  }
  if (limits) {
    $('limitError').textContent = ''
    $('limitSummary').textContent = '≤ ' + limits.maxCps + strings.cps + ' · ≥ ' + limits.minMs + strings.ms
    readingReport = { limits, ...checkReading(result.cues, characterCounts, limits) }
  }
  for (const id of ['fastCount', 'shortCount']) {
    const value = readingReport?.[id]
    const display = value === undefined ? '—' : String(value)
    if ($(id).textContent !== display) $(id).textContent = display
    $(id).classList.toggle('warn', value > 0)
  }
  $('prevIssue').disabled = $('nextIssue').disabled = !readingReport?.flagged.length
  const rows = $('rows').children
  for (let i = 0; i < rows.length; i++) {
    const entry = readingReport?.entries[i]
    const metric = rows[i].cells[0].lastElementChild
    const text = entry ? readingText(entry, limits.maxCps) : ''
    if (metric.textContent !== text) metric.textContent = text
    rows[i].toggleAttribute('data-fast', !!entry?.fast)
    rows[i].toggleAttribute('data-short', !!entry?.short)
  }
  showReadingPosition()
}

// A textarea has no DOM ranges for its soft-wrapped lines. Measure the prefix
// at the actual text width, then reveal the selected dialogue and its timecode.
function selectDialogue({ start, end }) {
  const editor = $('srt')
  editor.focus({ preventScroll: true })
  editor.setSelectionRange(start, end, 'backward')
  const mirror = document.createElement('div')
  mirror.className = 'source-measure'
  mirror.style.width = editor.clientWidth + 'px'
  mirror.textContent = editor.value.slice(0, start) + '\u200b'
  editor.after(mirror)
  const lineHeight = parseFloat(getComputedStyle(editor).lineHeight)
  editor.scrollTop = mirror.clientHeight - 3 * lineHeight
  mirror.remove()
  editor.scrollIntoView({ block: 'nearest' })
}

function jumpIssue(direction) {
  if (!readingReport?.flagged.length) return
  fixNotice = ''
  readingCursor = stepIssue(readingReport.flagged, readingCursor, direction)
  showReadingPosition()
  revealCue()
}

function revealCue() {
  const row = $('rows').children[readingCursor]
  const container = document.querySelector('.table-wrap')
  container.scrollTop += row.getBoundingClientRect().top -
    container.getBoundingClientRect().top - container.querySelector('thead').offsetHeight - 2
  selectDialogue(ranges[readingCursor])
}

function updateLimits() {
  fixNotice = ''
  renderReading()
}
$('cpsLimit').oninput = $('minDuration').oninput = updateLimits
$('resetLimits').onclick = () => {
  for (const id of ['cpsLimit', 'minDuration']) $(id).value = $(id).defaultValue
  updateLimits()
}
$('prevIssue').onclick = () => jumpIssue(-1)
$('nextIssue').onclick = () => jumpIssue(1)
$('srt').onkeydown = $('reading').onkeydown = (event) => {
  if (event.key !== 'F8' || event.ctrlKey || event.metaKey || event.altKey ||
      event.isComposing || !readingReport?.flagged.length) return
  event.preventDefault()
  jumpIssue(event.shiftKey ? -1 : 1)
}

const invalidFields = {
  badOffset: ['offsetValue'],
  badFirst: ['targetA'],
  badLast: ['targetB'],
  anchorOrder: ['anchorA', 'anchorB'],
  targetOrder: ['targetA', 'targetB'],
  collapsed: ['targetA', 'targetB'],
}

function currentAdjustment(pair) {
  if (pair) {
    return {
      sync: {
        first: Number($('anchorA').value),
        last: Number($('anchorB').value),
        firstTime: $('targetA').value,
        lastTime: $('targetB').value,
      },
    }
  }
  const ms = readOffset($('offsetValue').value)
  $('offset').value = ms
  return { ms }
}

function resetTimeline() {
  // Editing the source or any timing control starts a fresh timeline, including
  // incomplete/invalid edits. Language and limit changes keep confirmed ends.
  if (edits?.last) fixNotice = 'fixCleared'
  else if (fixNotice === 'fixUndone') fixNotice = ''
  readingCursor = -1
  result = null
  edits = null
  renderView()
}

function renderView() {
  const pair = $('modeSync').checked
  const blocked = !!(sourceError || fileState)
  $('single').hidden = pair
  $('pair').hidden = !pair
  $('needPair').hidden = blocked || source.length > 1
  $('modeSync').disabled = blocked || source.length < 2
  for (const id of ['modeShift', 'trim', 'offset', 'offsetValue', 'anchorA', 'anchorB', 'targetA', 'targetB'])
    $(id).disabled = blocked
  for (const el of document.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid')

  let problem = fileState || sourceError
  if (!problem && !result) {
    try {
      const timed = retime(source, { ...currentAdjustment(pair), trim: $('trim').checked })
      edits = createDurationEdits(timed.cues, characterCounts)
      // A permitted extension only consumes empty time, so all overlap and
      // trim measurements still hold. Track, preview, checks and save share cues.
      result = { cues: edits.cues, changes: timed.changes }
    } catch (error) {
      problem = error.message
    }
  }
  $('offset').setAttribute('aria-valuetext', $('offset').value + strings.ms)
  $('save').disabled = !result
  $('count').hidden = $('preview').hidden = !result
  if (!result) {
    const location = blocked ? $('srt') : $('needPair')
    if (location.nextElementSibling !== $('issues')) location.after($('issues'))
    $('rows').replaceChildren()
    $('track').replaceChildren()
    $('track').setAttribute('aria-hidden', 'true')
    $('track').dataset.message = fileState === 'loading' ? strings.loading : strings.paused
    $('status').textContent = ''
    let fields = invalidFields[problem] || []
    if (sourceError && !fileState) fields = ['srt']
    if (problem === 'outOfRange') fields = pair ? ['targetA', 'targetB'] : ['offsetValue']
    for (const field of fields) $(field).setAttribute('aria-invalid', 'true')
    $('issues').textContent = (strings[problem] || strings.badSrt) +
      (fileState && fileState !== 'loading' ? ' ' + strings.kept : '')
    renderReading()
    return
  }

  const { cues, changes } = result
  $('issues').textContent = ''
  $('track').removeAttribute('aria-hidden')
  $('total').textContent = cues.length
  $('overlaps').textContent = changes.filter((change) => change.after).length
  $('overlaps').classList.toggle('warn', $('overlaps').textContent !== '0')
  $('trimmed').textContent = changes.filter((change) => change.cut).length
  drawTrack(cues, changes)
  drawPreview(cues, changes)
  renderReading()
}

$('save').onclick = () => {
  if (!result) return
  const file = new Blob([serializeSrt(result.cues)], {
    type: 'application/x-subrip;charset=utf-8',
  })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = 'retimed.srt'
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
}

translate()
$('demo').click()
