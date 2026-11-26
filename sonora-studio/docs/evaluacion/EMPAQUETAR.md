# Regenerar el archivo único del repositorio (Repomix)

Desde `sonora-studio/`:

```bash
npx -y repomix@1.19.0 --style xml --output docs/evaluacion/SOLI_repomix.xml --include-full-directory-structure \
  --ignore "**/node_modules/**,vendor/**,fonts/**,icons/**,docs/evaluacion/**,**/*.png,**/*.jpg,**/*.jpeg,**/*.gif,**/*.webp,**/*.wav,**/*.mp3,**/*.ogg,**/*.flac,**/*.m4a,**/*.mid,**/*.sf2,**/*.zip,**/package-lock.json,server/data/**,**/*.woff,**/*.woff2,**/*.ttf"
```

Resultado de la última corrida (0.15.2): 127 archivos, ~624 000 tokens, ~1,9 MB. Es más grande que la ventana de contexto de casi cualquier modelo: para evaluar, dar los volúmenes `CODIGO_01…07` por subsistema o usar `--include "js/live.js,js/keypads.js,..."` para generar un paquete parcial.
Excluidos a propósito: `node_modules`, Verovio (`vendor/`), fuentes, iconos, imágenes, audio, `server/data/` (claves de API) y los propios volúmenes de `docs/evaluacion/` (duplicarían el código).
