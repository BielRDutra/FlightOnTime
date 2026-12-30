#!/bin/bash
# Cria a chave que assina o APK (uma única vez) e ajuda a cadastrá-la no GitHub.
# A chave e a senha ficam fora do repositório e nunca aparecem na tela.
#
# Uso:  tools/create-android-key.sh           cria a chave
#       tools/create-android-key.sh chave     copia o valor de ANDROID_KEYSTORE_BASE64
#       tools/create-android-key.sh senha     copia o valor de ANDROID_KEYSTORE_PASSWORD
set -euo pipefail

KEY_DIR="${FLIGHT_KEY_DIR:-$HOME/FlightOnTime-chave}"
KEYSTORE="$KEY_DIR/flight-on-time.p12"
PASSWORD_FILE="$KEY_DIR/senha.txt"
ALIAS="flightontime" # o mesmo de android/app/build.gradle.kts

require_key() {
  [ -f "$KEYSTORE" ] && [ -f "$PASSWORD_FILE" ] || { echo "Chave não encontrada. Rode primeiro: $0" >&2; exit 1; }
}

create_key() {
  if [ -e "$KEYSTORE" ] || [ -e "$PASSWORD_FILE" ]; then
    echo "Já existe uma chave em $KEY_DIR. Nada foi alterado: trocar a chave obrigaria a desinstalar o app." >&2
    exit 1
  fi
  umask 077
  mkdir -p "$KEY_DIR"
  tmp="$(mktemp -d)"
  trap 'rm -rf "$tmp"' EXIT # apaga a chave sem senha, mesmo se algo falhar

  openssl rand -hex 24 | tr -d '\n' > "$tmp/senha.txt"
  openssl req -x509 -newkey rsa:4096 -sha256 -nodes -days 10950 -subj "/CN=Flight on time" \
    -keyout "$tmp/key.pem" -out "$tmp/cert.pem" 2>/dev/null
  openssl pkcs12 -export -name "$ALIAS" -inkey "$tmp/key.pem" -in "$tmp/cert.pem" \
    -keypbe PBE-SHA1-3DES -certpbe PBE-SHA1-3DES -out "$tmp/key.p12" -passout "file:$tmp/senha.txt"
  openssl pkcs12 -in "$tmp/key.p12" -passin "file:$tmp/senha.txt" -noout 2>/dev/null

  mv "$tmp/senha.txt" "$PASSWORD_FILE"
  mv "$tmp/key.p12" "$KEYSTORE"
  echo "Chave criada em $KEY_DIR"
  echo "Guarde uma cópia dessa pasta em lugar seguro. Sem ela, não dá para atualizar o app sem desinstalar."
}

case "${1:-criar}" in
  criar) create_key ;;
  chave) require_key; base64 < "$KEYSTORE" | tr -d '\n' | pbcopy; echo "Copiado. Cole no segredo ANDROID_KEYSTORE_BASE64." ;;
  senha) require_key; pbcopy < "$PASSWORD_FILE"; echo "Copiado. Cole no segredo ANDROID_KEYSTORE_PASSWORD." ;;
  *) echo "Opção desconhecida: $1 (use: criar, chave ou senha)" >&2; exit 1 ;;
esac
