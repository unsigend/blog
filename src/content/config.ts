import { defineCollection, z } from "astro:content";
import { CATEGORY_KEYS } from "../data/categories";

const blog = defineCollection({
    // Type-check frontmatter using a schema
    schema: z.object({
        title: z.string(),
        description: z.string(),
        pubDate: z.coerce.date(),
        updatedDate: z.coerce.date().optional(),
        coverImageCredit: z.string().optional(),
        coverImage: z.string().optional(),
        category: z.enum(CATEGORY_KEYS),
        // Search keywords: used for meta keywords, article:tag, and JSON-LD
        tags: z.array(z.string()).default([]),
    }),
});

export const collections = { blog };
