#!/bin/sh
# BeyaBear's : installe ou met à jour le relais vidéo des appels (coturn) sur le serveur, et dépose sa clé chez
# BeyaBear's sans qu'elle passe par cet ordinateur. À lancer depuis la racine du dépôt.
#
#   sh serveur/vps/relais.sh installer
#       installe coturn, fabrique la clé sur le serveur si elle n'existe pas, démarre le relais, puis affiche
#       l'empreinte d'un passe à usage unique. Poser cette empreinte dans la base, dans les dix minutes :
#         update beya.relais set depot_empreinte = '<empreinte>', depot_le = now() where id = 1;
#   sh serveur/vps/relais.sh deposer
#       le serveur dépose sa clé dans la base avec ce passe, puis efface le passe. Affiche « true » si c'est fait.
#
# Rien d'autre n'est touché sur le serveur : ni le pare-feu, ni les réglages de connexion (SSH), ni Caddy.
set -eu
SERVEUR="${SERVEUR:-root@srv2187348.hstgr.cloud}"
HOTE=srv2187348.hstgr.cloud
BASE=https://bhvnhgyutxtbfydersda.supabase.co
CLE_PUBLIQUE=sb_publishable_fQan965S462Bf8FpnAzE1A_AMsAXEfH # la clé publique, déjà dans le site

case "${1:-}" in
installer)
  scp -q serveur/vps/turnserver.conf "$SERVEUR:/root/turnserver.modele"
  ssh "$SERVEUR" 'set -eu
    export DEBIAN_FRONTEND=noninteractive
    command -v turnserver >/dev/null || { apt-get update -qq && apt-get install -y -qq coturn >/dev/null; }
    umask 077
    [ -s /etc/beyabears-relais.cle ] || openssl rand -hex 32 > /etc/beyabears-relais.cle
    sed "s/@CLE@/$(cat /etc/beyabears-relais.cle)/" /root/turnserver.modele > /etc/turnserver.conf
    rm -f /root/turnserver.modele
    chown root:turnserver /etc/turnserver.conf && chmod 640 /etc/turnserver.conf
    systemctl enable -q coturn && systemctl restart coturn
    sleep 2
    systemctl is-active coturn
    openssl rand -hex 32 > /root/.beyabears-passe
    printf "empreinte du passe : %s\n" "$(printf %s "$(cat /root/.beyabears-passe)" | sha256sum | cut -d" " -f1)"'
  ;;
deposer)
  ssh "$SERVEUR" "set -eu
    [ -s /root/.beyabears-passe ] || { echo 'pas de passe : relancer « installer »'; exit 1; }
    printf '{\"p_passe\":\"%s\",\"p_hote\":\"$HOTE\",\"p_secret\":\"%s\"}' \"\$(cat /root/.beyabears-passe)\" \"\$(cat /etc/beyabears-relais.cle)\" \
      | curl -s -X POST '$BASE/rest/v1/rpc/relais_enregistrer' -H 'apikey: $CLE_PUBLIQUE' -H 'Authorization: Bearer $CLE_PUBLIQUE' -H 'Content-Type: application/json' --data-binary @-
    echo
    rm -f /root/.beyabears-passe"
  ;;
*)
  echo "Usage : sh serveur/vps/relais.sh installer | deposer"; exit 2 ;;
esac
