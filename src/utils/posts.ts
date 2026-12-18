import { getCollection, type CollectionEntry } from 'astro:content'

export type Post = CollectionEntry<'blog'>

// All posts, newest first.
export async function getSortedPosts(): Promise<Post[]> {
    return (await getCollection('blog')).sort(
        (a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf()
    )
}

export function postURL(post: Post, site: URL): string {
    return new URL(`/blog/${post.slug}/`, site).href
}

// Minutes to read, at 230 words per minute. HTML tags (figures) are not words.
export function readingTime(post: Post): number {
    const words = post.body.replace(/<[^>]+>/g, ' ').split(/\s+/).filter(Boolean).length
    return Math.max(1, Math.round(words / 230))
}

// Up to `count` other posts: same category first, then the most recent.
export function relatedPosts(post: Post, sortedPosts: Post[], count = 3): Post[] {
    const others = sortedPosts.filter((other) => other.slug !== post.slug)
    const sameCategory = others.filter((other) => other.data.category === post.data.category)
    const rest = others.filter((other) => other.data.category !== post.data.category)
    return [...sameCategory, ...rest].slice(0, count)
}
