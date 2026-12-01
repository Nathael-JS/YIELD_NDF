#!/usr/bin/env bash
# Etiquetas de git por versión (v0.1.0 … la actual): cada versión va en su último commit en main, el anterior al que sube la
# siguiente versión en package.json; la versión actual, en la punta de main. Uso, desde la raíz del repo:
#   bash scripts/etiquetas.sh && git push origin --tags
set -euo pipefail
git fetch -q origin main
mapfile -t L < <(for c in $(git log --reverse --format=%H origin/main -- package.json); do
  echo "$(git show "$c:package.json" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).version))') $c"
done | awk '!visto[$1]++')
for ((i = 0; i < ${#L[@]}; i++)); do
  v=${L[i]%% *}
  if ((i + 1 < ${#L[@]})); then c=$(git rev-parse "${L[i+1]##* }^"); else c=$(git rev-parse origin/main); fi
  git tag -f "v$v" "$c" > /dev/null
done
echo "$(git tag -l 'v*' | wc -l) etiquetas listas. Súbelas con: git push origin --tags"
