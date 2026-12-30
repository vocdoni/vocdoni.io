import path from 'node:path'
import type { Plugin } from 'vite'

import { docsTags, markdownFromDir, writeDocs } from '../scripts/docs-fetch.mjs'

/**
 * With DOCS_DIR, copies a vocdoni-docs checkout into content/developers/ again whenever it changes, so an edit there
 * reloads the dev server. The first copy is made by scripts/docs-fetch.mjs, before Vite starts.
 */
export function docsSourcePlugin(): Plugin {
  return {
    name: 'docs-source-plugin',
    apply: 'serve',
    configureServer(server) {
      if (!process.env.DOCS_DIR) return
      const dir = path.resolve(process.env.DOCS_DIR)
      const sources = ['docs', 'changelog'].map((name) => path.join(dir, name))
      const sync = (file: string) => {
        if (!sources.some((source) => file.startsWith(source + path.sep))) return
        try {
          const source = { docs_sha: null, api_version: null, tags: docsTags(dir) }
          writeDocs(markdownFromDir(dir), source, server.config.root)
        } catch (error) {
          // A file saved halfway through an edit must not stop the server.
          server.config.logger.error(`docs-source: ${(error as Error).message}`)
        }
      }
      server.watcher.add(sources)
      server.watcher.on('add', sync).on('change', sync).on('unlink', sync)
    },
  }
}
