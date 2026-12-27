import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'

const WORKFLOWS = join(dirname(fileURLToPath(import.meta.url)), '../../.github/workflows')

type Step = { name?: string; uses?: string; run?: string; if?: string; env?: Record<string, string>; with?: unknown }
type Job = {
  if?: string
  needs?: string
  permissions?: Record<string, string>
  environment?: { name: string; url: string } | string
  steps: Step[]
}
type Workflow = { on?: unknown; jobs: Record<string, Job> }

const read = (file: string): Workflow => load(readFileSync(join(WORKFLOWS, file), 'utf8')) as Workflow
// YAML 1.1 readers parse a bare `on` key as the boolean true.
const triggers = (doc: Workflow) => doc.on ?? (doc as Record<string, unknown>)[String(true)]
const stepNamed = (steps: Step[], name: string) => {
  const step = steps.find((candidate) => candidate.name === name)
  if (!step) throw new Error(`no step named ${name}`)
  return step
}

const cloudflare = read('cloudflare.yml')
const site = read('site.yml')
const deploy = cloudflare.jobs.deploy
const comment = cloudflare.jobs.comment

describe('cloudflare.yml', () => {
  it('is started by workflow_dispatch only', () => {
    expect(Object.keys(triggers(cloudflare) as object)).toEqual(['workflow_dispatch'])
  })

  it('is guarded by the CLOUDFLARE_DEPLOY variable', () => {
    expect(deploy.if).toContain("vars.CLOUDFLARE_DEPLOY == 'true'")
  })

  it('gives the build every env key of the site.yml build', () => {
    const want = Object.keys(stepNamed(site.jobs.deploy.steps, 'Build').env ?? {})
    const got = Object.keys(stepNamed(deploy.steps, 'Build').env ?? {})
    expect(got).toEqual(expect.arrayContaining(want))
  })

  it('never runs anything for Netlify or IndexNow', () => {
    for (const step of deploy.steps) expect(step.run ?? '').not.toMatch(/indexnow|netlify/i)
  })

  it('pins every third-party action to a full commit SHA', () => {
    for (const job of Object.values(cloudflare.jobs)) {
      for (const step of job.steps) {
        if (!step.uses || step.uses.startsWith('./')) continue
        expect(step.uses).toMatch(/@[0-9a-f]{40}$/)
      }
    }
  })

  it('never interpolates inputs into a run script', () => {
    for (const job of Object.values(cloudflare.jobs)) {
      for (const step of job.steps) expect(step.run ?? '').not.toContain('inputs.')
    }
  })

  it('reads the Cloudflare secrets in the deploy step, and in the target step only as presence checks', () => {
    const names = (step: Step) => Object.values(step.env ?? {}).filter((value) => value.includes('secrets.CLOUDFLARE_'))
    const target = stepNamed(deploy.steps, 'Resolve the target')
    for (const value of names(target)) expect(value).toMatch(/^\$\{\{ secrets\.CLOUDFLARE_\w+ != '' \}\}$/)
    expect(names(stepNamed(deploy.steps, 'Deploy to Cloudflare')).length).toBe(2)
    const others = [...deploy.steps, ...comment.steps].filter(
      (step) => !['Resolve the target', 'Deploy to Cloudflare'].includes(step.name ?? '')
    )
    for (const step of others) expect(names(step)).toEqual([])
  })

  it('gives the deploy job read access only, and the comment job the one write it needs', () => {
    expect(deploy.permissions).toEqual({ contents: 'read', 'pull-requests': 'read' })
    expect(comment.permissions).toEqual({ 'pull-requests': 'write' })
  })

  it('runs the comment only after a successful preview deploy, with no checkout', () => {
    expect(comment.needs).toBe('deploy')
    expect(comment.if).toContain("inputs.env == 'preview'")
    expect(comment.if).toContain("needs.deploy.result == 'success'")
    expect(comment.steps.some((step) => step.uses?.startsWith('actions/checkout'))).toBe(false)
    expect(comment.steps.some((step) => step.uses?.includes('setup-site'))).toBe(false)
  })

  it('takes the preview URL of the comment from the deploy outputs', () => {
    expect(comment.steps.find((step) => step.name === 'Comment the preview URL')?.env?.URL).toBe(
      '${{ needs.deploy.outputs.serve_url }}'
    )
  })

  it('records the URL it serves as the environment URL, not the production domain', () => {
    expect(deploy.environment).toEqual({ name: expect.any(String), url: '${{ steps.target.outputs.serve_url }}' })
  })

  it('deploys the commit the checkout has, not the GITHUB_SHA of the run', () => {
    const run = stepNamed(deploy.steps, 'Deploy to Cloudflare').run ?? ''
    expect(run).toContain('git rev-parse HEAD')
    expect(run).not.toContain('GITHUB_SHA')
  })

  it('fails a run whose docs have no version to take, and says what to pass', () => {
    const stop = stepNamed(deploy.steps, 'Stop when the docs have no version to take')
    expect(stop.if).toBe("steps.docs.outputs.skip == 'true'")
    expect(stop.run).toContain('exit 1')
    expect(stop.run).toContain('docs_sha and api_version')
  })

  it('builds the test merge commit of the reviewed head, and refuses head_sha outside a preview', () => {
    const inputs = (triggers(cloudflare) as { workflow_dispatch: { inputs: Record<string, unknown> } })
      .workflow_dispatch.inputs
    expect(inputs.head_sha).toMatchObject({ type: 'string', default: '' })
    const ref = stepNamed(deploy.steps, 'Resolve the ref')
    expect(ref.env).toMatchObject({ HEAD_SHA: '${{ inputs.head_sha }}' })
    expect(ref.run).toContain('head_sha is only for a preview')
    expect(ref.run).toContain('.head.sha')
    expect(ref.run).toContain('merge_commit_sha')
    expect(ref.run).toContain('.parents[1].sha')
    expect(ref.run).not.toContain('refs/pull/')
    const checkout = deploy.steps.find((step) => step.uses?.startsWith('actions/checkout'))
    expect(checkout?.with).toMatchObject({ ref: '${{ steps.ref.outputs.ref }}' })
  })

  it('takes the docs version from the docs_sha and api_version inputs through env only', () => {
    const inputs = (triggers(cloudflare) as { workflow_dispatch: { inputs: Record<string, unknown> } })
      .workflow_dispatch.inputs
    expect(inputs.docs_sha).toMatchObject({ type: 'string', default: '' })
    expect(inputs.api_version).toMatchObject({ type: 'string', default: '' })
    const docs = stepNamed(deploy.steps, 'Resolve the docs')
    expect(docs.env).toMatchObject({
      DOCS_SHA: '${{ inputs.docs_sha }}',
      API_VERSION: '${{ inputs.api_version }}',
    })
  })

  it('passes PostHog to the Worker only for lts, as only the production Netlify site logs crawlers', () => {
    const env = stepNamed(deploy.steps, 'Deploy to Cloudflare').env ?? {}
    expect(env.POSTHOG_KEY).toContain("inputs.env == 'lts'")
    expect(env.POSTHOG_HOST).toContain("inputs.env == 'lts'")
  })
})
