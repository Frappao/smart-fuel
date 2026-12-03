#!/bin/zsh
# Installa (o rimuove con --uninstall) gli agenti launchd che importano i dati
# MIMIT dal Mac: il MIMIT non risponde ai datacenter cloud.
#
# Senza opzioni: import giornaliero dei CSV. Pianificazione: ogni 30 minuti e
# all'avvio/login; ogni giro controlla la data dei CSV MIMIT e importa solo se
# sono più recenti dell'ultimo import CSV riuscito, quindi l'import vero
# avviene una volta al giorno (dopo le ~8:45), appena il Mac è acceso.
#   Log: ~/Library/Logs/rifornio-import-mimit.log
#   Storico: public.import_runs (source = 'mimit-mac')
#
# Con --live: prezzi live dall'API del MIMIT ogni 10 minuti e all'avvio
# (docs/prezzi-live.md). Salva solo i prezzi comunicati dopo l'ultimo nel
# database.
#   Log: ~/Library/Logs/rifornio-import-mimit-live.log
#   Storico: public.import_runs (source = 'mimit-live')
#
# Se il Mac dorme, launchd esegue al risveglio. Il log viene ruotato oltre 1 MB.
# Uso: install-mimit-launchd.sh [--live] [--uninstall]

set -euo pipefail

MODE="csv"
UNINSTALL=0
for arg in "$@"; do
  case "$arg" in
    --live) MODE="live" ;;
    --uninstall) UNINSTALL=1 ;;
    *) echo "Opzione sconosciuta: $arg" >&2; exit 1 ;;
  esac
done

if [[ "$MODE" == "live" ]]; then
  LABEL="it.rifornio.import-mimit-live"
  LOG="$HOME/Library/Logs/rifornio-import-mimit-live.log"
  NPM_SCRIPT="import:mimit:live"
  INTERVAL=600
  DESCRIPTION="prezzi live ogni 10 minuti e all'avvio"
else
  LABEL="it.rifornio.import-mimit"
  LOG="$HOME/Library/Logs/rifornio-import-mimit.log"
  NPM_SCRIPT="import:mimit:local"
  INTERVAL=1800
  DESCRIPTION="controllo ogni 30 minuti e all'avvio (import solo se MIMIT ha file nuovi)"
fi
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
NPM="$(command -v npm)"
NODE_DIR="$(dirname "$(command -v node)")"
DOMAIN="gui/$(id -u)"

if [[ "$UNINSTALL" == 1 ]]; then
  launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "Agente $LABEL rimosso."
  exit 0
fi

mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"

cat > "$PLIST" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>
  <string>$LABEL</string>
  <key>ProgramArguments</key>
  <array>
    <string>/bin/zsh</string>
    <string>-c</string>
    <string>if [ -f "$LOG" ] &amp;&amp; [ \$(stat -f%z "$LOG") -gt 1000000 ]; then mv -f "$LOG" "$LOG.1"; fi; echo "=== \$(date '+%Y-%m-%d %H:%M:%S') ==="; cd "$REPO" &amp;&amp; "$NPM" run --silent $NPM_SCRIPT</string>
  </array>
  <key>EnvironmentVariables</key>
  <dict>
    <key>PATH</key>
    <string>$NODE_DIR:/usr/bin:/bin:/usr/sbin:/sbin</string>
  </dict>
  <key>StartInterval</key>
  <integer>$INTERVAL</integer>
  <key>RunAtLoad</key>
  <true/>
  <key>StandardOutPath</key>
  <string>$LOG</string>
  <key>StandardErrorPath</key>
  <string>$LOG</string>
</dict>
</plist>
PLIST

plutil -lint "$PLIST" >/dev/null
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
launchctl bootstrap "$DOMAIN" "$PLIST"

echo "Agente $LABEL installato: $DESCRIPTION."
echo "Prova subito:   launchctl kickstart $DOMAIN/$LABEL"
echo "Log:            $LOG"
