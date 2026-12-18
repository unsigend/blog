#!/bin/sh
# Build every deque figure: TikZ -> PDF (tectonic) -> PNG (pdftoppm),
# then copy the PNGs into public/blogimages/algorithm/deque/.
set -e
cd "$(dirname "$0")"
out=../../../public/blogimages/algorithm/deque
mkdir -p "$out"
for f in ${@:-cover ring-layout layout-cases growth flatten shift}; do
    tectonic -X compile "$f.tex" >/dev/null
    pdftoppm -png -r 220 -singlefile "$f.pdf" "$f"
    cp "$f.png" "$out/$f.png"
done
rm -f ./*.pdf
