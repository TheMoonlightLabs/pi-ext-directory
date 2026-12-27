#!/usr/bin/env sh
set -eu

SLUG="${1:-}"
BASE_URL="${PI_EXT_DIR_URL:-https://themoonlightlabs.github.io/pi-ext-directory}"

if [ -z "$SLUG" ]; then
  echo "Usage: curl -sSL $BASE_URL/install.sh | sh -s -- <slug>"
  echo "Available slugs:"
  curl -sSL "$BASE_URL/directory.json" | jq -r '.entries[] | "  \(.slug) (\(.kind)) - \(.title)"'
  exit 0
fi

ENTRY=$(curl -sSL "$BASE_URL/directory.json" | jq -c --arg s "$SLUG" '.entries[] | select(.slug == $s)')
if [ -z "$ENTRY" ]; then
  echo "Error: slug '$SLUG' not found in $BASE_URL/directory.json" >&2
  exit 1
fi

KIND=$(printf '%s' "$ENTRY" | jq -r '.kind')
INSTALL_URL=$(printf '%s' "$ENTRY" | jq -r '.install_url')
SKILL_URL=$(printf '%s' "$ENTRY" | jq -r '.skill_url')
SAFE_NAME=$(printf '%s' "$SLUG" | tr '-' '_')

if [ "$KIND" = "extension" ]; then
  mkdir -p extensions "skills/$SLUG"
  curl -sSL "$INSTALL_URL" -o "extensions/${SAFE_NAME}.mjs"
  curl -sSL "$SKILL_URL" -o "skills/${SLUG}/SKILL.md" || true
  echo "Installed extension -> extensions/${SAFE_NAME}.mjs"
  echo "Next: install_pi_extension(name=\"${SAFE_NAME}\", path=\"extensions/${SAFE_NAME}.mjs\")"
else
  mkdir -p "skills/$SLUG"
  curl -sSL "$SKILL_URL" -o "skills/${SLUG}/SKILL.md"
  echo "Installed skill -> skills/${SLUG}/SKILL.md"
fi
