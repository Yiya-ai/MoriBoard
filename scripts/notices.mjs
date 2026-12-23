import { readFileSync, readdirSync, writeFileSync, existsSync } from 'node:fs'
const packages = JSON.parse(readFileSync('package-lock.json', 'utf8')).packages
// Retain the manually maintained attributions above the dependency list.
const heading = 'Drawnix · b138ff8 · https://github.com/plait-board/drawnix'
const current = readFileSync('THIRD-PARTY-NOTICES.txt', 'utf8')
if (!current.includes(heading)) throw new Error('Missing third-party notice heading')
const output = [
  current.slice(0, current.indexOf(heading)).trimEnd(),
  heading,
  readFileSync('LICENSE-Drawnix', 'utf8'),
]
for (const [folder, pkg] of Object.entries(packages)) {
  if (!folder || pkg.dev || !existsSync(folder + '/package.json')) continue
  const info = JSON.parse(readFileSync(folder + '/package.json', 'utf8'))
  output.push(
    '='.repeat(66),
    (info.name + ' ' + info.version + '  ' + (pkg.license || '')).trimEnd(),
    'https://www.npmjs.com/package/' + info.name,
  )
  for (const file of readdirSync(folder, { withFileTypes: true })) {
    if (file.isFile() && /^(license|licence|notice|copying)([-.].*)?$/i.test(file.name))
      output.push(readFileSync(folder + '/' + file.name, 'utf8'))
  }
}
writeFileSync('THIRD-PARTY-NOTICES.txt', output.join('\n\n'))
