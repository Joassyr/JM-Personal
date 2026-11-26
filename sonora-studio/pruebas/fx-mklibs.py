# Librerías de prueba: SFZ, Decent Sampler y SF2 (con tonos de frecuencia conocida)
import os, struct, math, wave, sys
OUT = sys.argv[1]
def tone(path, freq, secs=1.5, sr=44100, loop=None):
    n = int(secs * sr)
    data = b''.join(struct.pack('<h', int(12000 * math.sin(2 * math.pi * freq * i / sr))) for i in range(n))
    with wave.open(path, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(sr); w.writeframes(data)
    if loop:  # añade un chunk smpl con un lazo
        raw = open(path, 'rb').read()
        smpl = struct.pack('<9I', 0, 0, int(1e9 / sr), 60, 0, 0, 0, 1, 0) + struct.pack('<6I', 0, 0, loop[0], loop[1] - 1, 0, 0)
        chunk = b'smpl' + struct.pack('<I', len(smpl)) + smpl
        raw = raw[:4] + struct.pack('<I', len(raw) - 8 + len(chunk)) + raw[8:] + chunk
        open(path, 'wb').write(raw)
mtof = lambda m: 440 * 2 ** ((m - 69) / 12)
# --- SFZ: Mi piano/samples/C3.wav (48), C5.wav (72); C5 con lazo en el WAV ---
d = os.path.join(OUT, 'Mi piano'); os.makedirs(os.path.join(d, 'samples'), exist_ok=True)
tone(os.path.join(d, 'samples', 'C3.wav'), mtof(48))
tone(os.path.join(d, 'samples', 'C5.wav'), mtof(72), loop=(4410, 44100))
open(os.path.join(d, 'Mi piano.sfz'), 'w').write("""// piano de prueba
<control> default_path=samples/
<global> ampeg_release=0.4
<group> volume=-3
<region> sample=C3.wav lokey=c0 hikey=b3 pitch_keycenter=c3
<region> sample=C5.wav lokey=c4 hikey=127 pitch_keycenter=72 loop_mode=loop_continuous
""")
open(os.path.join(d, 'leeme.txt'), 'w').write('hola')
# --- Decent Sampler ---
d2 = os.path.join(OUT, 'Cuerdas DS'); os.makedirs(os.path.join(d2, 'Samples'), exist_ok=True)
tone(os.path.join(d2, 'Samples', 'A3.wav'), mtof(57))
open(os.path.join(d2, 'Cuerdas.dspreset'), 'w').write("""<?xml version="1.0"?>
<DecentSampler minVersion="1.0.0" title="Cuerdas de prueba">
  <groups attack="0.05" release="0.6" volume="-2dB">
    <group>
      <sample path="Samples/A3.wav" rootNote="57" loNote="0" hiNote="127" loVel="1" hiVel="127"/>
    </group>
  </groups>
</DecentSampler>""")
# --- SF2: un preset, un instrumento, dos zonas (agudo / grave) ---
sr = 22050
def sine(freq, n): return [int(10000 * math.sin(2 * math.pi * freq * i / sr)) for i in range(n)]
s1, s2 = sine(mtof(60), sr), sine(mtof(36), sr)
pad = [0] * 46
smpl_data = s1 + pad + s2 + pad
smpl = struct.pack('<%dh' % len(smpl_data), *smpl_data)
def chunk(cid, data): return cid + struct.pack('<I', len(data)) + data + (b'\0' if len(data) % 2 else b'')
def lst(kind, data): return chunk(b'LIST', kind + data)
info = lst(b'INFO', chunk(b'ifil', struct.pack('<HH', 2, 1)) + chunk(b'INAM', b'Prueba SF2\0\0'))
sdta = lst(b'sdta', chunk(b'smpl', smpl))
name = lambda s: s.encode().ljust(20, b'\0')
phdr = struct.pack('<20sHHHIII', name('Piano GM'), 0, 0, 0, 0, 0, 0) + struct.pack('<20sHHHIII', name('EOP'), 0, 0, 1, 0, 0, 0)
pbag = struct.pack('<HH', 0, 0) + struct.pack('<HH', 1, 0)
pmod = b'\0' * 10
pgen = struct.pack('<Hh', 41, 0) + struct.pack('<Hh', 0, 0)
inst = struct.pack('<20sH', name('Piano'), 0) + struct.pack('<20sH', name('EOI'), 2)
ibag = struct.pack('<HH', 0, 0) + struct.pack('<HH', 3, 0) + struct.pack('<HH', 6, 0)
imod = b'\0' * 10
kr = lambda lo, hi: struct.pack('<HBB', 43, lo, hi)
igen = kr(60, 127) + struct.pack('<HH', 54, 1) + struct.pack('<HH', 53, 0) + kr(0, 59) + struct.pack('<Hh', 48, 60) + struct.pack('<HH', 53, 1) + struct.pack('<Hh', 0, 0)
L1 = len(s1); st2 = L1 + 46
shdr = struct.pack('<20sIIIIIBbHH', name('agudo'), 0, L1, 1000, L1 - 1000, sr, 60, 0, 0, 1) + struct.pack('<20sIIIIIBbHH', name('grave'), st2, st2 + len(s2), st2 + 1000, st2 + len(s2) - 1000, sr, 36, 0, 0, 1) + struct.pack('<20sIIIIIBbHH', name('EOS'), 0, 0, 0, 0, 0, 0, 0, 0, 0)
pdta = lst(b'pdta', chunk(b'phdr', phdr) + chunk(b'pbag', pbag) + chunk(b'pmod', pmod) + chunk(b'pgen', pgen) + chunk(b'inst', inst) + chunk(b'ibag', ibag) + chunk(b'imod', imod) + chunk(b'igen', igen) + chunk(b'shdr', shdr))
body = b'sfbk' + info + sdta + pdta
open(os.path.join(OUT, 'Prueba.sf2'), 'wb').write(b'RIFF' + struct.pack('<I', len(body)) + body)
print('ok')
