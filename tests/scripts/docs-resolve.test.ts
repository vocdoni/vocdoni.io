import { describe, expect, it } from 'vitest'

import { resolveDocs } from '@/scripts/docs-resolve.mjs'

const SHA = 'a'.repeat(40)
const HEAD = 'b'.repeat(40)
const live = () => Response.json({ schema: 1, docs_sha: SHA, api_version: 'v4.1.0' })
const missing = () => new Response('', { status: 404 })
const web =
  (site: () => Response, status = 'behind', hotfix: string[] = []) =>
  async (url: string) => {
    if (url.endsWith('/version.json')) return site()
    if (url.includes('/matching-refs/')) return Response.json(hotfix.map((sha) => ({ object: { sha } })))
    if (hotfix.some((sha) => url.includes(`/compare/${sha}...`))) return Response.json({ status: 'identical' })
    if (url.includes('/compare/')) return Response.json({ status })
    return new Response(HEAD)
  }

describe('resolveDocs', () => {
  it('keeps the docs a released site serves on a push', async () => {
    const want = { docs_ref: SHA, api_version: 'v4.1.0', skip: false }
    expect(await resolveDocs({ siteEnv: 'lts' }, web(live))).toEqual(want)
  })

  it('skips a released site apply never deployed, and fails on a broken one', async () => {
    expect((await resolveDocs({ siteEnv: 'lts' }, web(missing))).skip).toBe(true)
    await expect(
      resolveDocs(
        { siteEnv: 'stg' },
        web(() => new Response('', { status: 500 }))
      )
    ).rejects.toThrow('500')
  })

  it('takes the head of vocdoni-docs for dev, and the docs of a site for a preview', async () => {
    expect((await resolveDocs({ siteEnv: 'dev' }, web(live))).docs_ref).toBe(HEAD)
    await expect(resolveDocs({ siteEnv: 'preview', from: 'lts' }, web(missing))).rejects.toThrow('no version.json')
    expect((await resolveDocs({ siteEnv: 'preview', from: 'stg' }, web(live))).docs_ref).toBe(SHA)
  })

  it('deploys to a released site only commits of vocdoni-docs main or a hotfix branch, with a valid version', async () => {
    const dispatch = { siteEnv: 'stg', docsSha: SHA, apiVersion: 'v4.1.0' }
    expect((await resolveDocs(dispatch, web(missing))).docs_ref).toBe(SHA)
    await expect(resolveDocs(dispatch, web(missing, 'diverged'))).rejects.toThrow('not on')
    expect((await resolveDocs(dispatch, web(missing, 'diverged', [SHA]))).docs_ref).toBe(SHA)
    await expect(resolveDocs({ ...dispatch, apiVersion: '$(id)' }, web(missing))).rejects.toThrow('api_version')
    await expect(resolveDocs({ ...dispatch, docsSha: 'main' }, web(missing))).rejects.toThrow('docs_sha')
  })

  it('previews the commit of a vocdoni-docs PR, which is not on main', async () => {
    expect((await resolveDocs({ siteEnv: 'preview', docsSha: SHA }, web(missing, 'diverged'))).docs_ref).toBe(SHA)
    const unsafe = { siteEnv: 'preview', docsSha: SHA, apiVersion: 'v1.0.0\nskip=true' }
    await expect(resolveDocs(unsafe, web(missing))).rejects.toThrow('api_version')
  })
})
