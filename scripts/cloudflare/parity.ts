// Checks a running site against the parity cases: `pnpm cf:parity <baseUrl> [--target cloudflare|netlify] [--noindex]`.
// Read-only GETs with redirects left unfollowed, at most 4 in flight, so production sees a light load.
import { pathToFileURL } from 'node:url'

import { buildParityCases, type ParityCase, type ParityTarget } from './parity-cases.ts'

const CONCURRENCY = 4
const USER_AGENT = 'vocdoni-parity-check'
const REQUEST_TIMEOUT_MS = 15_000
export const USAGE = 'usage: parity.ts <baseUrl> [--target cloudflare|netlify] [--noindex]'

/** The reasons a response misses a case; empty when it matches. */
export async function checkResponse(parityCase: ParityCase, response: Response, baseUrl: string): Promise<string[]> {
  const problems: string[] = []

  if (response.status !== parityCase.status) problems.push(`status ${parityCase.status}, got ${response.status}`)

  if (parityCase.location !== undefined) {
    const raw = response.headers.get('location')
    const resolved = raw === null ? null : new URL(raw, baseUrl)
    const got = resolved ? resolved.pathname + resolved.search : '(absent)'
    if (got !== parityCase.location) problems.push(`location ${parityCase.location}, got ${got}`)
    // A path-only check would pass a preview answering for production, so the host is compared too.
    const origin = new URL(baseUrl).origin
    if (resolved && resolved.origin !== origin) problems.push(`origin ${origin}, got ${resolved.origin}`)
  }

  for (const [name, want] of Object.entries(parityCase.headers ?? {})) {
    const got = response.headers.get(name)
    if (want === null ? got !== null : typeof want === 'string' ? got !== want : !want.test(got ?? ''))
      problems.push(`${name} ${want === null ? 'absent' : want}, got ${got ?? '(absent)'}`)
  }

  if (parityCase.bodyIncludes !== undefined) {
    const body = await response.text()
    if (!body.includes(parityCase.bodyIncludes)) problems.push(`body without ${parityCase.bodyIncludes}`)
  } else {
    await response.body?.cancel()
  }

  return problems
}

async function runCase(baseUrl: string, parityCase: ParityCase): Promise<string[]> {
  try {
    const response = await fetch(new URL(parityCase.path, baseUrl), {
      redirect: 'manual',
      headers: { 'user-agent': USER_AGENT, ...parityCase.requestHeaders },
      // The signal also aborts a stalled body read, so it fails the case instead of hanging the run.
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    })
    return await checkResponse(parityCase, response, baseUrl)
  } catch (error) {
    return [`request failed: ${error instanceof Error ? error.message : String(error)}`]
  }
}

export async function runParity(
  baseUrl: string,
  cases: ParityCase[]
): Promise<{ parityCase: ParityCase; problems: string[] }[]> {
  const results: { parityCase: ParityCase; problems: string[] }[] = new Array(cases.length)
  let next = 0
  const worker = async () => {
    while (next < cases.length) {
      const index = next++
      results[index] = { parityCase: cases[index], problems: await runCase(baseUrl, cases[index]) }
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker))
  return results
}

export function parseArgs(argv: string[]): { baseUrl: string; target: ParityTarget; noindex: boolean } {
  let baseUrl: string | undefined
  let target: ParityTarget = 'cloudflare'
  let noindex = false
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--noindex') noindex = true
    else if (arg === '--target') {
      const value = argv[++i]
      if (value !== 'cloudflare' && value !== 'netlify')
        throw new Error(`--target takes cloudflare or netlify\n${USAGE}`)
      target = value
    } else if (arg.startsWith('-') || baseUrl !== undefined) throw new Error(`unexpected argument ${arg}\n${USAGE}`)
    else baseUrl = arg
  }
  if (baseUrl === undefined) throw new Error(`missing base URL\n${USAGE}`)
  try {
    new URL(baseUrl)
  } catch {
    throw new Error(`invalid base URL ${baseUrl}\n${USAGE}`)
  }
  return { baseUrl, target, noindex }
}

async function main() {
  const { baseUrl, target, noindex } = parseArgs(process.argv.slice(2))
  const workersDev = new URL(baseUrl).hostname.endsWith('.workers.dev')
  const cases = buildParityCases({ target, noindex, workersDev })
  const results = await runParity(baseUrl, cases)
  const failed = results.filter((result) => result.problems.length > 0)

  for (const { parityCase, problems } of failed)
    console.log(`FAIL ${parityCase.name} (${parityCase.path}): ${problems.join('; ')}`)
  console.log(`${cases.length - failed.length}/${cases.length} cases match ${baseUrl} (target ${target})`)
  process.exitCode = failed.length > 0 ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exitCode = 2
  })
}
