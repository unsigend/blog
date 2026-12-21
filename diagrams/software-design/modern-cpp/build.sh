#!/bin/sh
# Build every modern-cpp figure: TikZ -> PDF (tectonic) -> PNG (pdftoppm),
# then copy the PNGs into public/blogimages/software-design/modern-cpp/.
set -e
cd "$(dirname "$0")"
out=../../../public/blogimages/software-design/modern-cpp
mkdir -p "$out"
for f in ${@:-cover ownership views endian errors variant row-layout}; do
    tectonic -X compile "$f.tex" >/dev/null
    pdftoppm -png -r 220 -singlefile "$f.pdf" "$f"
    cp "$f.png" "$out/$f.png"
done
rm -f ./*.pdf
