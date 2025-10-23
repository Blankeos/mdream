# Agent Guidelines for mdream/frontend

## Commands

- **Dev server**: `bunx --bun vike dev`
- **Build**: `bunx --bun vike build`
- **Type check**: `tsc --noemit`
- **Lint**: `biome check .`
- **Lint fix**: `biome check --write .`
- **No test runner configured**

## Code Style

- **Framework**: Solid.js with Vike + Hono
- **Backend**: Hono for SSR + API routing, vertically sliced modular controllers in `src/server/modules/` (anemic)
- **Client**: Type-safe Hono client (`honoClient`) in `@/lib/hono-client.ts` for API calls with SSR proxy support
- **Formatting**: Biome (2 spaces, 100 line width, trailing commas es5, semicolons asNeeded)
- **TypeScript**: Strict mode, ES2022 target, JSX preserve
- **Imports**: solid-js first, then vike/framework, then local imports with `@/` alias
- **Naming**: PascalCase components, camelCase functions/variables
- **Error handling**: Use `ApiError` class with HTTP status methods (NotFound, BadRequest, etc.)
- **Security**: CSRF protection enabled, centralized error handling with standard response shape
- **Path aliases**: `@/*` → `./src/*`
