import { createHash } from 'node:crypto'
import { join } from 'node:path'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const output = process.argv[2] ?? 'dist'
const assets = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', ...readdirSync(join(output, 'assets')).map(name => 'assets/' + name)]
const version = createHash('sha256')
for (const path of assets) version.update(readFileSync(join(output, path)))
version.update(readFileSync('scripts/sw.js'))
writeFileSync(join(output, 'sw.js'), readFileSync('scripts/sw.js', 'utf8')
  .replace('CACHE_VERSION', version.digest('hex').slice(0, 16))
  .replace("'PRECACHE_LIST'", JSON.stringify(assets)))
