import { createHash } from 'node:crypto'
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const assets = ['index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', ...readdirSync('dist/assets').map(name => 'assets/' + name)]
const version = createHash('sha256')
for (const path of assets) version.update(readFileSync('dist/' + path))
version.update(readFileSync('scripts/sw.js'))
writeFileSync('dist/sw.js', readFileSync('scripts/sw.js', 'utf8')
  .replace('CACHE_VERSION', version.digest('hex').slice(0, 16))
  .replace("'PRECACHE_LIST'", JSON.stringify(assets)))
