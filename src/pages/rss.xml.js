import rss from "@astrojs/rss";
import { CATEGORIES } from "../data/categories";
import { getSortedPosts } from "../utils/posts";

export async function GET(context) {
    const posts = await getSortedPosts();
    return rss({
        title: "Yixiang Qiu",
        description:
            "Writing on low-level systems, software design, and data structures and algorithms by Yixiang Qiu.",
        site: context.site,
        items: posts.map((post) => ({
            title: post.data.title,
            pubDate: post.data.pubDate,
            description: post.data.description,
            link: `/blog/${post.slug}/`,
            categories: [CATEGORIES[post.data.category].name, ...post.data.tags],
        })),
        customData: "<language>en-ca</language>",
    });
}
