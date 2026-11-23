// Simula a Demucs: escribe WAV cortos en <out>/<modelo>/<nombre>/ ; con htdemucs_6s, 6 pistas
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2); if (a.includes('--help')) process.exit(0);
const model = a.includes('-n') ? a[a.indexOf('-n') + 1] : 'htdemucs';
const out = a[a.indexOf('-o') + 1], input = a[a.length - 1], dir = path.join(out, model, path.basename(input).replace(/\.[^.]+$/, ''));
fs.mkdirSync(dir, { recursive: true });
const wav = require('./fake-wav.js');
for (let p = 0; p <= 100; p += 25) process.stderr.write(` ${p}%|████| ${p}/100\n`);
const list = model.endsWith('6s') ? ['vocals', 'drums', 'bass', 'guitar', 'piano', 'other'] : ['vocals', 'drums', 'bass', 'other'];
list.forEach((s, i) => fs.writeFileSync(path.join(dir, s + '.wav'), wav(200 + i * 50)));
