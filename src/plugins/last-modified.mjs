import { execFileSync } from "node:child_process";

// ISO date of the last commit touching `path`, or "" if the file is uncommitted
// or git is unavailable.
export function gitLastModified(path) {
    try {
        return execFileSync("git", ["log", "-1", "--format=%cI", "--", path])
            .toString()
            .trim();
    } catch {
        return "";
    }
}
