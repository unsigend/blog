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
