import { describe, expect, it } from 'vitest'

import { docsVersionLabel } from '@/components/developers/docs-version-labels'
import { getDocsVersion, selectableVersions } from '@/lib/docs/versions'

const TRY = 'a'.repeat(40)
const LTS = 'b'.repeat(40)
const t = ((_key: string, fallback: string) => fallback) as never
const ids = (...args: Parameters<typeof selectableVersions>) => selectableVersions(...args).map((version) => version.id)

describe('docs versions', () => {
  it('offers TRY only when its docs are known and differ from the baked ones', () => {
    expect(ids({ sha: TRY, apiVersion: null }, LTS)).toEqual(['production', 'try'])
    expect(ids({ sha: LTS, apiVersion: null }, LTS)).toEqual(['production'])
    expect(ids(null, LTS)).toEqual(['production'])
    expect(ids(undefined, LTS)).toEqual(['production'])
  })

  it('opens TRY for the old stage id', () => {
    expect(getDocsVersion('stage')?.id).toBe('try')
  })

  it('puts the API version in the label only when it is a tag', () => {
    const [, tagged] = selectableVersions({ sha: TRY, apiVersion: 'v4.1.0' }, LTS)
    const [, untagged] = selectableVersions({ sha: TRY, apiVersion: LTS }, LTS)
    expect([docsVersionLabel(t, tagged), docsVersionLabel(t, untagged)]).toEqual(['v4.1.0 · TRY', 'TRY'])
  })
})
