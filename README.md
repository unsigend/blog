# yixiangqiu.dev

Personal site and blog of Yixiang Qiu: projects, and long-form posts on
low-level systems, software design, and data structures and algorithms.

Built with [Astro](https://astro.build) and [Tailwind CSS](https://tailwindcss.com).
Posts are Markdown with KaTeX math. Figures are drawn in TikZ.

<p align="center">
  <img src="docs/screenshots/home.png" alt="Home page" width="49%" />
  <img src="docs/screenshots/blog.png" alt="Blog index" width="49%" />
</p>

## Develop

```sh
npm install
npm run dev       # http://localhost:4321
npm run build     # type-check, then build into dist/
npm run preview   # serve dist/
npm run lint
```

## Figures

Figures need `tectonic` and `pdftoppm` (`brew install tectonic poppler`):

```sh
diagrams/dsa/deque/build.sh            # all figures of a post
diagrams/dsa/deque/build.sh growth     # one figure
```

Each script renders TikZ to PNG and copies the result into `public/blogimages/`.

## Deploy

Cloudflare Pages builds `main` with `npm run build` and serves `dist/` at
[yixiangqiu.dev](https://yixiangqiu.dev). `public/_redirects` holds Pages redirects.
`vercel.json` permanently redirects the old Vercel URL to the custom domain.

## License

[MIT](LICENSE)
