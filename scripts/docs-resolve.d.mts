export function resolveDocs(
  options: { siteEnv?: string; docsSha?: string; apiVersion?: string; from?: string },
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>
): Promise<{ docs_ref: string; api_version: string; skip: boolean }>
