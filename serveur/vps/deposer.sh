#!/bin/sh
# Dépose le site BeyaBear's sur le serveur (VPS). À lancer depuis la racine du dépôt : sh serveur/vps/deposer.sh
# N'efface rien sur le serveur : les fichiers sont ajoutés ou remplacés.
set -eu
SERVEUR="${BEYA_VPS:-root@srv2187348.hstgr.cloud}"
rsync -az --human-readable --exclude '.DS_Store' beyabears/ "$SERVEUR:/var/www/beyabears/"
scp -q serveur/vps/Caddyfile "$SERVEUR:/etc/caddy/Caddyfile"
ssh "$SERVEUR" 'caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 && systemctl reload caddy && echo "site déposé, serveur rechargé"'
