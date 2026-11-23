# Prueba 2 (comparación externa): music21 lee el MIDI original y el que exporta Soli; deben coincidir
import sys, json
from music21 import converter, tempo
def notes(path):
    s = converter.parse(path, quantizePost=False)
    out = []
    for n in s.flatten().notes:
        for p in (n.pitches if n.isChord else [n.pitch]):
            out.append([p.midi, float(n.offset), float(n.quarterLength), n.volume.velocity])
    bpm = [m.number for m in s.flatten().getElementsByClass(tempo.MetronomeMark)]
    return sorted(out), bpm[:1]
a = notes(sys.argv[1]); b = notes(sys.argv[2])
print(json.dumps({'original': a, 'soli': b, 'igual': a == b}))
