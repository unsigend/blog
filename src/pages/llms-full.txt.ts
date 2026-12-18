// Every post as Markdown in one file, for AI assistants (https://llmstxt.org).
import type { APIRoute } from 'astro'
import { SITE_NAME } from '@/consts'
import { CATEGORIES } from '@/data/categories'
import { getSortedPosts, postURL } from '@/utils/posts'

export const GET: APIRoute = async ({ site }) => {
    if (!site) {
        throw new Error('`site` must be set in astro.config.mjs')
    }
    const posts = await getSortedPosts()

    const sections = posts.map((post) =>
        [
            `# ${post.data.title}`,
            '',
            `- URL: ${postURL(post, site)}`,
            `- Author: ${SITE_NAME}`,
            `- Published: ${post.data.pubDate.toISOString().slice(0, 10)}`,
            `- Category: ${CATEGORIES[post.data.category].name}`,
            `- Summary: ${post.data.description}`,
            '',
            post.body.trim(),
        ].join('\n')
    )

    return new Response(`${sections.join('\n\n---\n\n')}\n`, {
        headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
    })
}
