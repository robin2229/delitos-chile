#!/bin/bash
# Actualización semanal del dashboard: descarga → ETL → tests → build → publica en Cloudflare Pages.
#
# Corre en un Mac con IP chilena porque el CEAD bloquea los servidores de GitHub (HTTP 403).
# La lanza launchd (ver scripts/instalar_actualizador.sh) sobre una copia del repo fuera del
# Escritorio, que macOS no deja leer a las tareas programadas.
#
# Uso: scripts/actualizar.sh [--forzar | --solo-sitio]
#   (sin opciones)  la corrida de los lunes: revisa las fuentes y publica solo si hay datos sin publicar.
#   --solo-sitio    para publicar cambios de código: no consulta las fuentes (unos 30 min menos) y usa
#                   los datos que ya están en esta copia. Si el cambio agrega una fuente nueva, usar --forzar.
#   --forzar        revisa las fuentes y publica aunque no haya datos nuevos.
#
# Si algo falla (fuente caída, test que no pasa) no se publica: el sitio queda como estaba
# y aparece una notificación de macOS. Los datos descargados quedan pendientes y la corrida
# siguiente los publica aunque las fuentes no hayan vuelto a cambiar (ver etl/download/publicado.py).
set -euo pipefail

RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
PROYECTO_CF="${PROYECTO_CF:-delitos-chile}"
export PATH="/usr/local/bin:/opt/homebrew/bin:/usr/bin:/bin:/usr/sbin:/sbin"
export WRANGLER_HIDE_BANNER=true CI=1
export PYTHONUNBUFFERED=1 # que el progreso de la descarga se vea en el log mientras corre

cd "$RAIZ"
mkdir -p logs
LOG="logs/actualizar-$(date +%Y-%m-%d).log"
exec > >(tee -a "$LOG") 2>&1
echo "=== $(date '+%Y-%m-%d %H:%M:%S') inicio"

avisar() { osascript -e "display notification \"$1\" with title \"Delitos Chile\"" >/dev/null 2>&1 || true; }

# Evita dos corridas a la vez (p. ej. una manual mientras corre la programada).
CANDADO="$RAIZ/logs/.corriendo"
if ! mkdir "$CANDADO" 2>/dev/null; then
  echo "Ya hay una actualización en curso; se omite."; exit 0
fi
trap 'rc=$?; rmdir "$CANDADO"; if [ $rc -ne 0 ]; then echo "=== FALLÓ (código $rc)"; avisar "La actualización falló. Revisa $RAIZ/$LOG"; fi' EXIT

FORZAR=0
SOLO_SITIO=0
case "${1:-}" in
  "") ;;
  --forzar) FORZAR=1 ;;
  --solo-sitio) SOLO_SITIO=1 ;;
  *) echo "Opción desconocida: $1 (usar --forzar o --solo-sitio)"; exit 2 ;;
esac

# 1. Código al día con GitHub (esta copia no se edita a mano). --rebase por si quedó un
#    commit de manifest sin subir de una corrida anterior.
git pull --rebase --autostash --quiet

# 2. Dependencias (solo hacen algo si cambió requirements.txt o package-lock.json).
.venv/bin/pip install -q -r requirements.txt
[ web/node_modules/.package-lock.json -nt web/package-lock.json ] || npm ci --prefix web --silent

# 3. Descarga. data/raw/ persiste entre corridas: solo baja lo que cambió.
if [ $SOLO_SITIO -eq 1 ]; then
  echo "Solo el sitio: se usan los datos ya descargados."
else
  .venv/bin/python etl/download/run_all.py
fi
# Se compara con lo último publicado, no con la descarga anterior: así no se pierde lo que una corrida
# fallida alcanzó a bajar.
NUEVOS=$(.venv/bin/python etl/download/publicado.py contar)
echo "Fuentes con datos sin publicar: $NUEVOS"
if [ "$NUEVOS" = "0" ] && [ $FORZAR -eq 0 ] && [ $SOLO_SITIO -eq 0 ]; then
  echo "=== $(date '+%H:%M:%S') sin datos nuevos; no se publica"; exit 0
fi

# 4. ETL + tests + build.
.venv/bin/python etl/run_all.py
.venv/bin/python -m pytest tests -q
npm test --prefix web --silent
npm run build --prefix web --silent

# 5. Publicar.
npx --yes wrangler@4 pages deploy web/dist --project-name="$PROYECTO_CF" --branch=main --commit-dirty=true
.venv/bin/python etl/download/publicado.py marcar

# 6. Registrar en git qué versión de cada fuente quedó publicada.
if [ "$NUEVOS" != "0" ]; then
  git add data/raw/*/manifest.json
  if ! git diff --cached --quiet; then
    git commit -q -m "Datos: actualizar manifest de fuentes" -- data/raw/*/manifest.json
    # Si entró código a main mientras corría, rebasa el commit de datos encima antes de subir.
    if git pull --rebase --autostash -q; then
      git push -q || echo "Aviso: no se pudo subir el manifest a GitHub (el sitio sí quedó publicado)."
    else
      git rebase --abort 2>/dev/null || true
      echo "Aviso: conflicto al traer cambios de GitHub; el manifest queda en un commit local."
    fi
  fi
fi

echo "=== $(date '+%H:%M:%S') publicado"
avisar "Sitio actualizado y publicado."
