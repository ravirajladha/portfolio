// Puts the committed version of the DSA book (its own project, ../dsa-book) into public/dsa/ (not kept in git).
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs'
const book = '../dsa-book', out = 'public/dsa'
if (!existsSync(`${book}/.git`)) { console.log('dsa: no ../dsa-book here, keeping what is in public/dsa'); process.exit(0) }
if (!existsSync(`${book}/vendor/pyodide/pyodide.js`)) throw Error('dsa: run "npm install && npm run vendor" in ../dsa-book first')
rmSync(out, { recursive: true, force: true }); mkdirSync(out, { recursive: true })
const tar = execFileSync('git', ['-C', book, '-c', 'core.autocrlf=false', 'archive', 'HEAD', 'index.html', 'icon.svg', 'share.jpg', 'sw.js', 'css', 'js', 'lessons'], { maxBuffer: 5e7 })
execFileSync('tar', ['-xf', '-', '-C', out], { input: tar }); cpSync(`${book}/vendor`, `${out}/vendor`, { recursive: true })
console.log('dsa: copied', execFileSync('git', ['-C', book, 'log', '-1', '--format=%h %s']).toString().trim())
