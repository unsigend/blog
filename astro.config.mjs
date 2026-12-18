import { readdirSync } from "node:fs";
import { defineConfig } from "astro/config";
import tailwindcss from "@tailwindcss/vite";
import sitemap from "@astrojs/sitemap";
import icon from "astro-icon";
import rehypeKatex from "rehype-katex";
import remarkMath from "remark-math";
import { remarkModifiedTime } from "./src/plugins/remark-modified-time.mjs";
import { gitLastModified } from "./src/plugins/last-modified.mjs";

const SITE = "https://yixiangqiu.dev";

// Post URL -> last commit date, so the sitemap tells crawlers when a post changed.
const BLOG_DIR = "src/content/blog";
const postLastModified = new Map(
    readdirSync(BLOG_DIR, { recursive: true })
        .filter((file) => file.endsWith(".md"))
        .map((file) => [
            `${SITE}/blog/${file.replace(/\.md$/, "")}/`,
            gitLastModified(`${BLOG_DIR}/${file}`),
        ]),
);

// https://astro.build/config
export default defineConfig({
    site: SITE,
    integrations: [
        sitemap({
            serialize(item) {
                const lastmod = postLastModified.get(item.url);
                return lastmod ? { ...item, lastmod } : item;
            },
        }),
        icon(),
    ],
    vite: {
        plugins: [tailwindcss()],
    },
    markdown: {
        remarkPlugins: [remarkModifiedTime, remarkMath],
        rehypePlugins: [rehypeKatex],
    },
});
