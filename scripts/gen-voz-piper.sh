#!/usr/bin/env bash
# Genera web/public/voz/*.wav con Piper (TTS offline, es-AR).
# Uso (en PC de desarrollo, no hace falta en el POS día a día):
#   ./scripts/gen-voz-piper.sh
# Requiere: piper en PATH (pipx/venv) o PIPER=/ruta/al/piper
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${ROOT}/web/public/voz"
CACHE="${PIPER_CACHE:-${XDG_CACHE_HOME:-$HOME/.cache}/turnos-piper}"
MODEL_NAME="es_AR-daniela-high"
MODEL="${CACHE}/${MODEL_NAME}.onnx"
MODEL_JSON="${MODEL}.json"
BASE_URL="https://huggingface.co/rhasspy/piper-voices/resolve/v1.0.0/es/es_AR/daniela/high"
# Más lento = letras cortas más inteligibles en TV
LENGTH_SCALE="${PIPER_LENGTH_SCALE:-1.35}"

PIPER_BIN="${PIPER:-piper}"
if ! command -v "$PIPER_BIN" >/dev/null 2>&1; then
  echo "No hay 'piper' en PATH. Instalación rápida:" >&2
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

# "letra X" evita monosílabos ininteligibles (sobre todo A/E)
say A "letra a" 1.45
say B "letra be" 1.4
say C "letra ce" 1.4
say D "letra de" 1.4
say E "letra e" 1.45
say P "letra pe" 1.4
say R "letra erre" 1.4

# Dígitos (ya se entienden; un poco más lento en TV)
say 0 "cero"
say 1 "uno"
say 2 "dos"
say 3 "tres"
say 4 "cuatro"
say 5 "cinco"
say 6 "seis"
say 7 "siete"
say 8 "ocho"
say 9 "nueve"

say box "pase a box" 1.25

echo "Listo. Fragmentos:"
ls -la "$OUT"/*.wav | awk '{print $5, $9}'
echo
echo "Tip: bump CACHE en web/public/sw-sala.js si la TV cacheó WAV viejos."
