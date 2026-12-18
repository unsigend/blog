import { gitLastModified } from "./last-modified.mjs";

// Exposes the post's last commit date as `remarkPluginFrontmatter.lastModified`.
export function remarkModifiedTime() {
    return function (_tree, file) {
        file.data.astro.frontmatter.lastModified = gitLastModified(file.history[0]);
    };
}
