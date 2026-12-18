// "17 Dec 2026". Always UTC: frontmatter dates are UTC midnight, so formatting
// in the build machine's local timezone could show the previous day.
export function formatDate(date: Date): string {
    return date.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
    })
}
