/**
 * Rewrites the Netlify `_headers` and `_redirects` files in a build output into the Cloudflare
 * Workers Static Assets form, in place, and checks the file limits Cloudflare enforces and that no redirect
 * hides a file.
 *
 * Usage:
 *   pnpm exec tsx scripts/cloudflare/prepare-assets.ts            # default: dist/client
 *   pnpm exec tsx scripts/cloudflare/prepare-assets.ts some/dir
 *
 * Run after `pnpm build`. The Netlify deploy never calls it.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  checkRedirectsShadowNoFile,
  CLOUDFLARE_LIMITS,
  toCloudflareHeaders,
  toCloudflareRedirects,
} from '../../lib/cloudflare-assets.ts'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')
const dir = path.resolve(process.argv[2] ?? path.join(root, 'dist/client'))

interface FileEntry {
  file: string
  size: number
}

async function listFiles(current: string): Promise<FileEntry[]> {
  const entries: FileEntry[] = []
  for (const entry of await fs.readdir(current, { withFileTypes: true })) {
    const full = path.join(current, entry.name)
    if (entry.isDirectory()) entries.push(...(await listFiles(full)))
    else if (entry.isFile()) entries.push({ file: full, size: (await fs.stat(full)).size })
  }
  return entries
}

/** Transforms one file in place and returns the text it wrote, so the caller can count its rules. */
async function adapt(file: string, transform: (text: string) => string): Promise<string> {
  const name = path.relative(process.cwd(), file) || file
  const before = await fs.readFile(file, 'utf8')
  let after: string
  try {
    after = transform(before)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`${name}: ${message}`)
  }
  await fs.writeFile(file, after, 'utf8')
  return after
}

// The redirect rules: every line that is neither blank nor a comment.
const ruleLines = (text: string) => text.split('\n').filter((line) => line.trim() !== '' && !line.startsWith('#'))

async function main() {
  const files = await listFiles(dir)
  if (files.length > CLOUDFLARE_LIMITS.files) {
    throw new Error(`${files.length} files in ${dir}, Cloudflare allows ${CLOUDFLARE_LIMITS.files}`)
  }
  const oversized = files.find((entry) => entry.size > CLOUDFLARE_LIMITS.fileBytes)
  if (oversized) {
    throw new Error(`${oversized.file} is over ${CLOUDFLARE_LIMITS.fileBytes} bytes, Cloudflare's per-file limit`)
  }

  const headers = await adapt(path.join(dir, '_headers'), toCloudflareHeaders)
  const names = files.map((entry) => path.relative(dir, entry.file).split(path.sep).join('/'))
  const redirects = await adapt(path.join(dir, '_redirects'), (text) => {
    const out = toCloudflareRedirects(text)
    checkRedirectsShadowNoFile(out, names)
    return out
  })

  console.log(`${files.length} files in ${dir}`)
  // Path lines are the non-indented ones; each header rule starts with one.
  const headerRules = headers.split('\n').filter((line) => line !== '' && !/^[\s#]/.test(line)).length
  console.log(`_headers: ${headerRules} rules`)
  console.log(`_redirects: ${ruleLines(redirects).length} redirects`)
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error)
  process.exit(1)
})
