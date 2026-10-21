// Stand-in for lib/showcase in normal builds (next.config.ts resolveAlias), so
// neither the showcase code nor its fake data ships with the real panel.
export function showcaseRequest<T>(): Promise<T> {
  throw new Error("showcase disabled")
}
