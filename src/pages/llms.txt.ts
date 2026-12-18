// Site summary for AI assistants and crawlers, following https://llmstxt.org.
import type { APIRoute } from 'astro'
import { SITE_DESCRIPTION, SITE_NAME } from '@/consts'
import { CATEGORIES, CATEGORY_KEYS } from '@/data/categories'
import { featuredProjects, systemsProjects } from '@/data/projects'
import { getSortedPosts, postURL } from '@/utils/posts'

export const GET: APIRoute = async ({ site }) => {
    if (!site) {
        throw new Error('`site` must be set in astro.config.mjs')
    }
    const posts = await getSortedPosts()

    const blog = CATEGORY_KEYS.flatMap((key) => {
        const inCategory = posts.filter((post) => post.data.category === key)
        if (inCategory.length === 0) {
            return []
        }
        return [
            `### ${CATEGORIES[key].name}`,
            '',
            ...inCategory.map(
                (post) => `- [${post.data.title}](${postURL(post, site)}): ${post.data.description}`
            ),
            '',
        ]
    })

    const projects = [...featuredProjects, ...systemsProjects].map(
        (project) => `- [${project.name}](${project.live ?? project.github?.[0]}): ${project.summary}`
    )

    const body = [
        `# ${SITE_NAME}`,
        '',
        `> ${SITE_DESCRIPTION}`,
        '',
        'Long-form technical posts that explain how systems software and data structures work,',
        'with diagrams, math, and code excerpts taken from real implementations.',
        '',
        '## Blog',
        '',
        ...blog,
        '## Projects',
        '',
        ...projects,
        '',
        '## Optional',
        '',
        `- [Full text of every post](${new URL('/llms-full.txt', site).href}): all posts as Markdown`,
        `- [RSS feed](${new URL('/rss.xml', site).href})`,
        '',
    ].join('\n')

    return new Response(body, { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } })
}
