# Prueba 6: mide en el WAV congelado por Soli el inicio de la nota 1, el de la nota 2 y el final.
# A = pieza; B = la misma sin la nota 2; L = la misma con la nota 2 más larga.
# A − B deja solo la nota 2 (su primera muestra = su inicio); A − L empieza donde la nota 2 deja de sonar (su final).
import sys, wave, json
import numpy as np
def read(path):
    w = wave.open(path, 'rb'); n = w.getnframes(); ch = w.getnchannels(); sw = w.getsampwidth(); sr = w.getframerate(); raw = w.readframes(n); w.close()
    a = np.frombuffer(raw, dtype=np.uint8).reshape(-1, 3)
    v = (a[:, 0].astype(np.int32) | (a[:, 1].astype(np.int32) << 8) | (a[:, 2].astype(np.int32) << 16))
    v = np.where(v >= 1 << 23, v - (1 << 24), v) / float(1 << 23)
    return v.reshape(-1, ch)[:, 0], sr
def first(x, sr, thr):
    idx = np.nonzero(np.abs(x) > thr)[0]
    return float(idx[0]) / sr if len(idx) else -1.0
A, sr = read(sys.argv[1]); B, _ = read(sys.argv[2]); L, _ = read(sys.argv[3])
n = min(len(A), len(B), len(L))
print(json.dumps({'sr': sr, 'n1': first(A, sr, 1e-4), 'n2': first(A[:n] - B[:n], sr, 1e-4), 'fin': first(A[:n] - L[:n], sr, 1e-4)}))
