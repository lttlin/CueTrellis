'use strict'

const $ = (id) => document.getElementById(id)
let strings
let source = []
let sourceError = ''
let fileState = ''
let fileVersion = 0
let result = null

function translate() {
  const preference = $('lang').value
  const language = preference === 'auto'
    ? detectLanguage(navigator.languages, navigator.language)
    : preference
  document.documentElement.lang = language
  strings = messages[language]
  for (const el of document.querySelectorAll('[data-i18n]'))
    el.textContent = strings[el.dataset.i18n]
  for (const el of document.querySelectorAll('[data-label]'))
    el.setAttribute('aria-label', strings[el.dataset.label])
}

$('lang').value = readPreference()
$('lang').onchange = () => {
  savePreference($('lang').value)
  translate()
  render()
}
window.addEventListener('languagechange', () => {
  if ($('lang').value === 'auto') {
    translate()
    render()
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

function setSource(cues) {
  const changedStarts = source.length !== cues.length ||
    cues.some((cue, i) => cue.a !== source[i].a)
  source = cues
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

function loadSource(text, cues) {
  fileVersion++
  fileState = ''
  $('srt').value = text
  setSource(cues)
  resetTiming()
  render()
}

$('srt').oninput = () => {
  fileVersion++
  fileState = ''
  try {
    setSource(parseSrt($('srt').value))
  } catch (error) {
    sourceError = error.message
  }
  render()
}

$('open').onclick = () => $('file').click()
$('file').onchange = async () => {
  const file = $('file').files[0]
  if (!file) return
  $('file').value = ''
  const version = ++fileVersion
  fileState = 'loading'
  render()
  try {
    if (!/\.srt$/i.test(file.name)) throw Error('fileError')
    if (file.size > MAX_BYTES) throw Error('tooLarge')
    const bytes = await file.arrayBuffer()
    if (version !== fileVersion) return
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    loadSource(text, parseSrt(text))
  } catch (error) {
    if (version !== fileVersion) return
    fileState = Object.hasOwn(strings, error.message) ? error.message : 'fileError'
    render()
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
  loadSource(serializeSrt(example), example)
}
$('reset').onclick = () => {
  fileVersion++
  fileState = ''
  resetTiming()
  render()
}

$('offset').oninput = () => {
  $('offsetValue').value = $('offset').value
  render()
}
for (const id of ['modeShift', 'modeSync', 'offsetValue', 'trim', 'targetA', 'targetB'])
  $(id).oninput = render
for (const side of ['A', 'B']) {
  const anchor = $('anchor' + side)
  anchor.onchange = () => {
    const cue = source[anchor.selectedIndex]
    $('target' + side).value = cue ? stamp(cue.a) : ''
    render()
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
  title.append(number, dialogue)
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

function render() {
  const pair = $('modeSync').checked
  const blocked = !!(sourceError || fileState)
  $('single').hidden = pair
  $('pair').hidden = !pair
  $('needPair').hidden = blocked || source.length > 1
  $('modeSync').disabled = blocked || source.length < 2
  for (const id of ['modeShift', 'trim', 'offset', 'offsetValue', 'anchorA', 'anchorB', 'targetA', 'targetB'])
    $(id).disabled = blocked
  for (const el of document.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid')

  result = null
  let problem = fileState || sourceError
  if (!problem) {
    try {
      result = retime(source, { ...currentAdjustment(pair), trim: $('trim').checked })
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
