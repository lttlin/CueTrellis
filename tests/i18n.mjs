import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import i18n from '../i18n.js'

const { languages, messages, detectLanguage, languageKey } = i18n

test('automatic language follows supported preferences, then language, then English', () => {
  const cases = [
    [['fr-FR', 'es-MX', 'ja-JP'], 'zh', 'es'],
    [['EN_GB', 'ko'], 'ja', 'en'],
    [['ja-JP'], 'ko', 'ja'],
    [['Ko-kr'], 'fr', 'ko'],
    [['fr'], 'zh-SG', 'zh-Hans'],
    [['zh-Hans-HK'], 'en', 'zh-Hans'],
    [['ZH-hant-CN'], 'en', 'zh-Hant'],
    [['zh_Hans_TW'], 'ja', 'zh-Hans'],
    [['zh-Hant'], '', 'zh-Hant'],
    [['zh'], 'zh-Hant', 'zh-Hans'],
    [['zh-HK'], 'en', 'zh-Hant'],
    [['zh-MO'], 'en', 'zh-Hant'],
    [['zh-TW-u-ca-chinese'], 'en', 'zh-Hant'],
    [[], 'es-419', 'es'],
    [undefined, 'ja-JP', 'ja'],
    [['fr-FR'], 'de-DE', 'en'],
    [undefined, undefined, 'en'],
  ]
  for (const [list, fallback, expected] of cases)
    assert.equal(detectLanguage(list, fallback), expected)
})

test('native language picker and every label, dynamic message and example cover six languages', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8')
  assert.match(html, /<select id="lang"/)
  assert.deepEqual([...html.matchAll(/<option value="([^"]+)"/g)].map((m) => m[1]),
    ['auto', 'en', 'zh-Hans', 'zh-Hant', 'ja', 'ko', 'es'])
  assert.deepEqual(Object.keys(messages), languages)
  const keys = Object.keys(messages.en).sort()
  for (const language of languages) {
    const labels = messages[language]
    assert.deepEqual(Object.keys(labels).sort(), keys)
    for (const [, key] of html.matchAll(/data-(?:i18n|label)="([^"]+)"/g))
      assert.ok(labels[key]?.trim(), language + ' ' + key)
    assert.equal(labels.lines.length, 5)
    for (const text of Object.values(labels).flat()) assert.ok(text.trim().length)
  }
})

test('only the project language preference is read, set or removed, even without storage', () => {
  const code = readFileSync(new URL('../i18n.js', import.meta.url), 'utf8')
  const store = new Map([['other', 'es'], [languageKey, 'unsupported']])
  const sandbox = { module: {}, localStorage: {
    getItem: (key) => store.get(key),
    setItem: (key, value) => store.set(key, value),
    removeItem: (key) => store.delete(key),
  } }
  vm.runInNewContext(code, sandbox)
  const { readPreference, savePreference } = sandbox.module.exports
  assert.match(languageKey, /cuetrellis/i)
  assert.equal(readPreference(), 'auto')
  savePreference('zh-Hant')
  assert.equal(readPreference(), 'zh-Hant')
  savePreference('auto')
  assert.deepEqual([...store], [['other', 'es']])
  Object.defineProperty(sandbox, 'localStorage', { get() { throw Error('unavailable') } })
  assert.equal(readPreference(), 'auto')
  assert.doesNotThrow(() => savePreference('ja'))
  assert.doesNotThrow(() => savePreference('auto'))
})
