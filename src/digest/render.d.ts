export type Diagram = { mermaid?: string; svg?: string; width?: number; height?: number; caption?: string }
export type Story = {
  id: string; title: string; source: string; published?: string; minutes?: number; url: string; tags: string[]
  practical?: number; interview?: number; tldr: string; problem: string; how: string; diagram?: Diagram
  takeaways: string[]; question?: string; answer?: string; tryIt?: string
  /** Earlier digest that covered the same link. Filled in by scripts/digest-index.mjs. */ before?: string
}
export type Digest = {
  date: string; title: string; summary: string; items: Story[]
  concept?: { title: string; body: string; diagram?: Diagram }; cards: { q: string; a: string }[]
}
export const TAGS: Record<string, string>
export const longDate: (ymd: string) => string
export function blocks(text: string): string
export function renderDigest(d: Digest, opt?: { open?: boolean }): string
