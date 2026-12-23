#!/bin/sh
# Build every SQLite architecture figure: TikZ -> PDF (tectonic) -> PNG,
# then copy the PNGs into public/blogimages/low-level-system/sqlite-architecture/.
# pdftocairo at 440 dpi keeps equal lines equal. pdftoppm snaps them to whole pixels.
# The cover is not built here: cover.svg is the diagram from https://sqlite.org/arch.html
# (public domain), rendered on a white 16:9 canvas.
set -e
cd "$(dirname "$0")"
out=../../../public/blogimages/low-level-system/sqlite-architecture
mkdir -p "$out"
for f in ${@:-layers frontend vm btree file page record pager locks commit wal trace}; do
    tectonic -X compile "$f.tex" >/dev/null
    pdftocairo -png -r 440 -singlefile "$f.pdf" "$f"
    cp "$f.png" "$out/$f.png"
done
rm -f ./*.pdf
