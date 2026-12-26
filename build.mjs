import { mkdirSync, copyFileSync } from 'node:fs'
mkdirSync('dist', { recursive: true })
for (const file of ['index.html', 'style.css', 'app.js', 'core.js', 'reading.js', 'i18n.js', 'mark.svg'])
  copyFileSync(file, 'dist/' + file)
