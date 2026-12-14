#!/bin/bash
# Instala (o reinstala) la actualización semanal en este Mac.
#
# - Clona el repo en ~/delitos-chile-auto (fuera del Escritorio: macOS no deja que launchd lo lea).
# - Crea su .venv e instala dependencias; copia data/raw/ desde ORIGEN para no bajar todo de nuevo.
# - Registra una tarea de launchd que corre scripts/actualizar.sh los lunes a las 9:00.
#   Si el Mac estaba dormido a esa hora, corre al despertar; si estaba apagado, espera al lunes siguiente.
#
# Requisitos: python3 ≥ 3.9, Node ≥ 20, sesión de wrangler (`npx wrangler login`).
# Desinstalar: launchctl bootout gui/$(id -u)/cl.protonproducciones.delitos-chile && rm ~/Library/LaunchAgents/cl.protonproducciones.delitos-chile.plist
set -euo pipefail

ORIGEN="$(cd "$(dirname "$0")/.." && pwd)"
DESTINO="${DESTINO:-$HOME/delitos-chile-auto}"
ETIQUETA="cl.protonproducciones.delitos-chile"
PLIST="$HOME/Library/LaunchAgents/$ETIQUETA.plist"
REPO="$(git -C "$ORIGEN" remote get-url origin)"

if [ ! -d "$DESTINO/.git" ]; then
  git clone --quiet "$REPO" "$DESTINO"
else
  git -C "$DESTINO" pull --ff-only --quiet
fi

cd "$DESTINO"
[ -x .venv/bin/python ] || python3 -m venv .venv
.venv/bin/pip install -q --upgrade pip
.venv/bin/pip install -q -r requirements.txt
npm ci --prefix web --silent

# Archivos ya descargados: rsync no pisa los manifest versionados que vienen de git si son iguales.
if [ -d "$ORIGEN/data/raw" ] && [ "$ORIGEN" != "$DESTINO" ]; then
  rsync -a --exclude manifest.json "$ORIGEN/data/raw/" "$DESTINO/data/raw/"
fi

mkdir -p "$HOME/Library/LaunchAgents" "$DESTINO/logs"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$ETIQUETA</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$DESTINO/scripts/actualizar.sh</string></array>
  <key>StartCalendarInterval</key>
  <dict><key>Weekday</key><integer>1</integer><key>Hour</key><integer>9</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$DESTINO/logs/launchd.log</string>
  <key>StandardErrorPath</key><string>$DESTINO/logs/launchd.log</string>
</dict>
</plist>
EOF

launchctl bootout "gui/$(id -u)/$ETIQUETA" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "Instalado en $DESTINO. Tarea: $ETIQUETA (lunes 9:00)."
echo "Correr ahora: launchctl kickstart gui/$(id -u)/$ETIQUETA   (o: $DESTINO/scripts/actualizar.sh --forzar)"
