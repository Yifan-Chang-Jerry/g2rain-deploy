// Preserve notices inside the deliverable, even when only the single HTML is copied.
import { readFileSync, writeFileSync } from 'node:fs'
const text = (file) => readFileSync(file, 'utf8')
const licenses = JSON.parse(text('dist/.vite/licenses.json'))
for (const name of ['@e965/xlsx', 'cfb', 'adler-32', 'crc-32', 'pdfjs-dist']) {
  if (licenses.some((entry) => entry.name === name)) continue
  const root = 'node_modules/' + name + '/'
  const { license: identifier, version } = JSON.parse(text(root + 'package.json'))
  licenses.push({ name, identifier, version, text: text(root + 'LICENSE') })
}
const notices = [
  'G2rain AI Studio Demo · G2rain logo from g2rain/g2rain-main-shell, revision f9668f61.',
  text('../LICENSE'),
  'Adobe CMaps in PDF.js',
  text('node_modules/pdfjs-dist/cmaps/LICENSE'),
  ...licenses.map(
    (dep) => dep.name + ' ' + dep.version + ' (' + dep.identifier + ')\n' + (dep.text ?? ''),
  ),
].join('\n\n')
const html = text('dist/index.html')
const tail = html.lastIndexOf('</body>')
if (tail < 0) throw Error('Missing HTML body')
writeFileSync(
  'dist/index.html',
  html.slice(0, tail) +
    '<script type="text/plain" id="licenses">' +
    notices.replaceAll('<', '\\u003c') +
    '</script>' +
    html.slice(tail),
)
