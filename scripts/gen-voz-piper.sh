#!/usr/bin/env bash
# Genera web/public/voz/*.wav con Piper (TTS offline, es-AR).
# Uso: PIPER=/ruta/piper ./scripts/gen-voz-piper.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${ROOT}/web/public/voz"
CACHE="${PIPER_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/turnos-piper}"
MODEL_NAME="es_AR-daniela-high"
MODEL="${CACHE}/${MODEL_NAME}.onnx"
MODEL_JSON="${MODEL}.json"
BASE_URL="https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_AR/daniela/high"
LENGTH_SCALE="${PIPER_LENGTH_SCALE:-1.3}"

PIPER_BIN="${PIPER:-piper}"
if ! command -v "$PIPER_BIN" >/dev/null 2>&1; then
  echo "No hay 'piper' en PATH." >&2
  echo "  python3 -m venv /tmp/piper-venv && /tmp/piper-venv/bin/pip install piper-tts" >&2
  echo "  export PIPER=/tmp/piper-venv/bin/piper" >&2
  exit 1
fi

mkdir -p "$CACHE" "$OUT"

if [[ ! -f "$MODEL" || ! -f "$MODEL_JSON" ]]; then
  echo "Descargando voz ${MODEL_NAME}…"
  curl -fsSL -o "$MODEL" "${BASE_URL}/${MODEL_NAME}.onnx"
  curl -fsSL -o "$MODEL_JSON" "${BASE_URL}/${MODEL_NAME}.onnx.json"
fi

say() {
  local file="$1"
  local text="$2"
  local scale="${3:-$LENGTH_SCALE}"
  echo "  ${file}.wav ← «${text}» (scale ${scale})"
  printf '%s' "$text" | "$PIPER_BIN" \
    --model "$MODEL" \
    --config "$MODEL_JSON" \
    --length-scale "$scale" \
    --output_file "${OUT}/${file}.wav"
}

echo "Generando en ${OUT}"

# Alfabeto radio: la letra suelta no se entiende en TV
say A "a de Argentina" 1.35
say B "be de Buenos Aires" 1.35
say C "ce de Cordoba" 1.35
say D "de de Delta" 1.35
say E "e de Eco" 1.35
say P "pe de Pedro" 1.35
say R "erre de Rosa" 1.35

say 0 "cero"
# "uno"/"dos" solos suenan a "los" en parlantes TV
say 1 "el uno" 1.5
say 2 "el dos" 1.5
say 3 "tres"
say 4 "cuatro"
say 5 "cinco"
say 6 "seis"
say 7 "siete"
say 8 "ocho"
say 9 "nueve"

# Después viene el dígito → "box numero … el dos"
say box "box numero" 1.35

echo "Listo."
ls -la "$OUT"/*.wav | awk '{print $5, $9}'
