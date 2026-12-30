/** A vX.Y.Z tag of vocdoni-docs: its date, its message and the changelog files its commit has. */
export type DocsTag = { date: string; message: string; files: string[] }

/** `files` maps `changelog/<slug>.md` paths to their source; `tags` go oldest first. */
export function changelogDoc(files: Record<string, string>, tags?: DocsTag[], apiVersion?: string | null): string
