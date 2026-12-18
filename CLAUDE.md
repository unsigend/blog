# Blog: Agent Rules

Astro site (`yixiangqiu.dev`). Posts are Markdown with KaTeX math. Reference posts for format:
`src/content/blog/low-level-system/malloc-impl.md` and `src/content/blog/algorithm/deque.md`.

## Layout
- Post: `src/content/blog/<category>/<slug>.md`. Categories: `low-level-system`,
  `software-design`, `algorithm` (enum in `src/content/config.ts`).
- Images: `public/blogimages/<category>/<slug>/`. The cover is `cover.png` there.
- Figure sources: `diagrams/<category>/<slug>/*.tex` with a `build.sh`.
  Shared TikZ style: `diagrams/style.tex`. Copy `diagrams/algorithm/deque/build.sh` for a new post.

## Frontmatter
```yaml
---
title: "Deque Implementation"
description: "One sentence: what the post covers."
pubDate: 2026-12-17
category: algorithm
coverImage: cover.png
---
```
Add `updatedDate` only when revising a published post.

## Structure
1. `## Introduction`: what is built and why, in one or two paragraphs. Then optional
   `**NOTE:**` lines (scope, work in progress) and
   `**Image credits:** All images in this blog are created using [TikZ](https://www.overleaf.com/learn/latex/TikZ_package).`
2. `## Design`: concepts, trade-offs, invariants, with figures and math.
3. `## Implementation`: `###` per component. Short lead-in, then a code excerpt, then the reasoning.
4. Optional sections for parts in progress: concepts only, marked with `**NOTE:**`.
5. `## References`: author or project, title, then the URL on its own line.

## Writing style
- Professional and technical. Short declarative sentences. No marketing tone, no emoji.
- Avoid `;` in prose. Split the sentence or use a colon.
- Bold for defined terms and list labels (`**Flat:**`). Inline code for identifiers.
- Explain why, not only what: trade-offs, failure behavior, complexity.
- Keep derivations short. One worked example beats a long proof.

## Math
- KaTeX: `$...$` inline, `$$...$$` on its own lines for display.
- Use symbols consistently and define them once (e.g. $c$ capacity, $n$ length, $h$ head).
- Operators: `\bmod`, `\mathbin{\&}`, `\operatorname{clz}`, `\lceil \cdot \rceil`, `\leftarrow` for updates.
- Binary literals as `1001_2`. Complexity as `$O(\min(i,\ n - i))$`.
- Tables may contain math. Never put `|` inside math in a table cell.

## Code
- Excerpts from the real implementation only, copied verbatim. Never invent code.
- Show the interesting part (a function or a few lines), not whole files. Skip trivial helpers.
- Fenced blocks with a language tag (` ```c `).
- For a project in progress (e.g. qds): unimplemented parts get concepts, figures, and tables,
  never solution code. Update snippets when the code changes.

## Figures
Embed and caption every figure the same way:
```md
<img src="/blogimages/<category>/<slug>/<name>.png" alt="Short description" width="560" />

_Figure: One or two sentences on what the figure shows._
```
- Width 520 to 640 for full figures. The in-image caption is lettered `(a)`, `(b)`, ... in
  order of appearance across the post. The italic Markdown caption explains the point.

TikZ conventions (`diagrams/style.tex`):
- Document: `\documentclass[tikz, border=8pt]{standalone}` then `\input{../../style.tex}`.
- Font: Latin Modern sans with `sansmath`. Black lines, 0.6pt. No color except light gray fills.
- Memory slots: `\buf[width]{y}{e_0, e_1, ., ...}{name}`. `.` draws a free slot (hatched).
  Nodes are `name-0`, `name-1`, ... `\slotidx{name}{last}` adds gray slot numbers above.
- Styles: `free` (hatched), `ptr` (pointer arrow, e.g. head/tail from below), `move` (element
  moves, gentle curves), `brace` with `decoration={mirror}` for segments below a row,
  `lbl` for row labels on the left, `caption` for the bottom caption.
- Row labels on the left (`before`, `after`, `step 1`). Conditions or notes on the right.
  Panel titles in `\bfseries` above the panel. Keep 1.4 to 2.0cm between rows.
- Define every node before referencing it. Avoid crossing arrows and overlapping labels.
- Cover: no caption. Pad to exactly 16:9 (see `diagrams/algorithm/deque/cover.tex`), because
  the blog list crops covers with `aspect-video object-cover`.

## Build and verify
- Tools: `tectonic` and `pdftoppm` (Homebrew `tectonic`, `poppler`).
- `diagrams/<category>/<slug>/build.sh [names...]`: TikZ to PNG at 220 dpi, copied into
  `public/blogimages/...`. PDFs and local PNGs are git-ignored.
- After building, view every PNG: alignment, spacing, no clipped or overlapping text.
- `npx astro build`, then check the post for `katex-error` in
  `dist/blog/<category>/<slug>/index.html`.
- Visual check: `npx astro preview`, then a headless Chrome screenshot of the post and of `/blog/`.
- Do not commit, push, or deploy unless asked.
