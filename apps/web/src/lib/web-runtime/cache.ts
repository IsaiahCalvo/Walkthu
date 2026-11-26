// In the Vite SPA architecture, client state/events refresh data directly rather
// than relying on Next.js server cache invalidation.
export function revalidatePath(_path: string, _type?: "layout" | "page"): void {
  // Intentional no-op in SPA runtime.
}

export function revalidateTag(_tag: string): void {
  // Intentional no-op in SPA runtime.
}
