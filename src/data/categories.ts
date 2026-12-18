// Blog categories. A post's folder under src/content/blog/ must match its
// `category` key. The order here is the section order on /blog.
export const CATEGORY_KEYS = ['low-level-system', 'software-design', 'dsa'] as const

export type Category = (typeof CATEGORY_KEYS)[number]

export const CATEGORIES: Record<Category, { name: string; badge: string }> = {
    'low-level-system': {
        name: 'Low-Level Systems',
        badge: 'bg-green-100 dark:bg-green-900 text-green-800 dark:text-green-200',
    },
    'software-design': {
        name: 'Software Design',
        badge: 'bg-purple-100 dark:bg-purple-900 text-purple-800 dark:text-purple-200',
    },
    dsa: {
        name: 'Data Structures & Algorithms',
        badge: 'bg-blue-100 dark:bg-blue-900 text-blue-800 dark:text-blue-200',
    },
}
