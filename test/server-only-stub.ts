// Stub for the "server-only" package when running under Vitest.
//
// "server-only" is a Next.js build-time guard: its real implementation
// throws only when Next.js's own bundler detects the importing module has
// been pulled into a client-side bundle. It has no meaningful runtime
// behavior otherwise, and isn't even a listed dependency in package.json —
// Next.js provides it implicitly during its own build. Vitest runs in a
// plain Node environment with no such bundler, so the bare import
// specifier "server-only" is aliased (see vitest.config.ts) to this empty
// module rather than left unresolvable.
export {};
