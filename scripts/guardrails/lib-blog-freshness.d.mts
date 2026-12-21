export interface BlogFileParsed {
  updatedDate: string | undefined
  body: string
}

export function normalizeBody(text: string): string
export function countWords(text: string): number
export function countChangedWords(textA: string, textB: string): number
export function parseBlogFile(content: string): BlogFileParsed
