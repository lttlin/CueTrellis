'use strict'
const $ = (id) => document.getElementById(id)
const val = (id) => Number($(id).value)
let cn = navigator.language.toLowerCase().startsWith('zh')
const tr = (en, zh) => (cn ? zh : en)
function update() {
  document.documentElement.lang = tr('en', 'zh')
  $('lang').textContent = tr('中文', 'EN')
  document
    .querySelectorAll('input[type=range]')
    .forEach((el) => ($(el.id + 'Value').textContent = el.value))
  render()
}
function init() {
  $('lang').onclick = () => {
    cn = !cn
    update()
  }
  document.querySelector('main').addEventListener('input', (event) => {
    if (event.target.type !== 'file') update()
  })
  update()
}
function download(name, data, type) {
  const url = URL.createObjectURL(
    data instanceof Blob ? data : new Blob([data], { type }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = name
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

let result = ''
function render() {
  const issue = $('issues')
  $('save').disabled = true
  $('track').replaceChildren()
  $('count').textContent = ''
  $('status').textContent = ''
  let rows
  try {
    rows = parseSrt($('srt').value)
  } catch {
    issue.textContent = tr(
      'Check SRT numbering, timecodes and blank lines.',
      '请检查 SRT 序号、时间码和分隔空行。',
    )
    return
  }
  if (rows.some((r, i) => i > 0 && r.a <= rows[i - 1].a)) {
    issue.textContent = tr(
      'Start times must be in increasing order.',
      '开始时间必须依次递增。',
    )
    return
  }
  let list
  try {
    list = shift(rows, val('offset'), $('trim').checked)
  } catch {
    issue.textContent = tr(
      'Shift outside the valid time range.',
      '偏移后超出时间范围。',
    )
    return
  }
  const over = list.filter((r, i) => r.b > list[i + 1]?.a)
  $('count').textContent =
    list.length +
    tr(' cues', ' 条字幕') +
    ' / ' +
    over.length +
    tr(' overlaps', ' 处重叠')
  issue.textContent = over
    .slice(0, 4)
    .map(
      (r) =>
        '#' + r.n + ' → #' + (r.n + 1) + '   ' + (r.b - list[r.n].a) + ' ms',
    )
    .join('\n')
  const max = Math.max(...list.map((r) => r.b)),
    min = list[0].a,
    scale = 780 / (max - min)
  let marks = ''
  for (let i = 0; i < 6; i++)
    marks +=
      '<text x="' +
      (16 + 156 * i) +
      '" y="26" fill="#ccc" font-size="13" text-anchor="' +
      (i === 5 ? 'end' : 'start') +
      '">' +
      ((min + ((max - min) * i) / 5) / 1000).toFixed(2) +
      's</text>'
  list.forEach((r, i) => {
    const x = 16 + (r.a - min) * scale,
      y = 44 + (i % 3) * 37,
      w = Math.max(0.5, (r.b - r.a) * scale)
    marks +=
      '<rect rx="4" x="' +
      x +
      '" y="' +
      y +
      '" width="' +
      w +
      '" height="30" fill="' +
      (r.b > list[i + 1]?.a ? '#ff846f' : '#efb859') +
      '"/>' +
      (w < 27
        ? ''
        : '<text x="' +
          (x + 7) +
          '" y="' +
          (y + 20) +
          '" fill="#151719" font-size="15">' +
          r.n +
          '</text>')
  })
  $('track').innerHTML = '<svg viewBox="0 0 812 166">' + marks + '</svg>'
  result =
    list
      .map(
        (r) => r.n + '\n' + stamp(r.a) + ' --> ' + stamp(r.b) + '\n' + r.text,
      )
      .join('\n\n') + '\n'
  $('save').disabled = false
  $('status').textContent = stamp(min) + ' → ' + stamp(max)
}
$('file').onchange = async (e) => {
  const f = e.target.files[0]
  if (!f) return
  if (f.size > 500000) {
    $('issues').textContent = tr(
      'Use an SRT under 500 KB.',
      '请选择 500 KB 以内的 SRT。',
    )
    return
  }
  $('srt').value = await f.text()
  $('trim').checked = false
  $('offset').value = 0
  update()
}
$('demo').onclick = () => {
  $('file').value = ''
  $('trim').checked = false
  $('offset').value = 0
  const lines = cn
    ? [
        '渡船鸣了两声。',
        '我抬起头。',
        '岸边的灯已经亮了。',
        '等下一班吧。',
        '今晚还早。',
      ]
    : [
        'Two short whistles.',
        'I look up.',
        'The lights on shore are on.',
        'Let’s wait for the next one.',
        'It’s still early.',
      ]
  $('srt').value = [
    [650, 2540],
    [2260, 3610],
    [4150, 6240],
    [5930, 7700],
    [8250, 9500],
  ]
    .map(
      ([a, b], i) =>
        i + 1 + '\n' + stamp(a) + ' --> ' + stamp(b) + '\n' + lines[i],
    )
    .join('\n\n')
  update()
}
$('save').onclick = () =>
  download('retimed.srt', result, 'application/x-subrip;charset=utf-8')
$('demo').onclick()

init()
