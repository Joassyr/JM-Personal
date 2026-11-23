# n8n gratis en tu computador (Docker + Gemini gratis)

Todo corre en TU PC. Costo: $0.

## Paso 1: Instalar Docker Desktop
- Windows / Mac: https://www.docker.com/products/docker-desktop/ (descarga, instala, ábrelo y espera a que diga "Running").
- Windows: si te pide WSL2, acepta e instálalo, luego reinicia.
- Linux: `curl -fsSL https://get.docker.com | sh`

Comprueba que funciona (en terminal / PowerShell):

```bash
docker --version
docker compose version
```

## Paso 2: Arrancar n8n
Abre la terminal dentro de esta carpeta `n8n/` y ejecuta:

```bash
docker compose up -d
```

Abre http://localhost:5678 y crea tu cuenta de dueño (es local, solo tuya).

Comandos útiles:

```bash
docker compose logs -f     # ver qué pasa
docker compose stop        # apagar
docker compose up -d       # encender de nuevo
docker compose pull && docker compose up -d   # actualizar n8n
```

Tu trabajo queda guardado en el volumen `n8n_data`, aunque apagues o actualices.

## Paso 3: Conectar Gemini gratis
1. Entra a https://aistudio.google.com/apikey e inicia sesión con tu cuenta Google.
2. Pulsa "Create API key" y copia la clave. No la compartas ni la subas a GitHub.
3. En n8n: Credentials -> Create -> "Google Gemini (PaLM) API" -> pega la clave.
4. Crea un workflow con el nodo "AI Agent" y como modelo "Google Gemini Chat Model".

Ojo con el plan gratis de Gemini:
- Tiene límites de peticiones por minuto y por día. Si ves error 429, espera un poco.
- En el plan gratis, Google puede usar lo que envías para mejorar sus productos. No pases datos sensibles ni de clientes.

## Límite importante
n8n en tu PC solo funciona mientras el PC y Docker estén encendidos. Para practicar es perfecto. Para automatizaciones 24/7 más adelante necesitarás un servidor pequeño (unos 5 $/mes) o n8n Cloud.

## Primer ejercicio (15 min)
Manual Trigger -> AI Agent (Gemini) con el prompt:
"Resume este texto en 3 puntos para un niño de 10 años" -> verás el resultado en el nodo.
