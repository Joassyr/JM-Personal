// Simula audio-separator: <input> --model_filename M --output_dir D → dos WAV «base_(Etiqueta)_M.wav»
const fs = require('fs'), path = require('path');
const a = process.argv.slice(2); if (a.includes('--help')) process.exit(0);
const input = a[0], model = a[a.indexOf('--model_filename') + 1], out = a[a.indexOf('--output_dir') + 1];
const base = path.basename(input).replace(/\.[^.]+$/, ''), m = model.replace(/\.[^.]+$/, '');
const [t, r] = /KARA/i.test(model) ? ['Vocals', 'Instrumental'] : /Wind/i.test(model) ? ['Woodwinds', 'No Woodwinds'] : ['Strings', 'Other'];
fs.mkdirSync(out, { recursive: true });
process.stderr.write(' 50%|██ \n 100%|████\n');
const wav = require('./fake-wav.js');
fs.writeFileSync(path.join(out, `${base}_(${r})_${m}.wav`), wav(330)); fs.writeFileSync(path.join(out, `${base}_(${t})_${m}.wav`), wav(440));
