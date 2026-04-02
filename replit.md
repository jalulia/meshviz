# Workspace

## Overview

pnpm workspace monorepo using TypeScript. Each package manages its own dependencies.

## Stack

- **Monorepo tool**: pnpm workspaces
- **Node.js version**: 24
- **Package manager**: pnpm
- **TypeScript version**: 5.9
- **API framework**: Express 5
- **Database**: PostgreSQL + Drizzle ORM
- **Validation**: Zod (`zod/v4`), `drizzle-zod`
- **API codegen**: Orval (from OpenAPI spec)
- **Build**: esbuild (CJS bundle)

## Structure

```text
artifacts-monorepo/
├── artifacts/              # Deployable applications
│   ├── api-server/         # Express API server
│   ├── mockup-sandbox/     # Design mockup sandbox
│   └── wireframe-tool/     # Wireframe diagram tool (React + Vite, no backend)
├── lib/                    # Shared libraries
│   ├── api-spec/           # OpenAPI spec + Orval codegen config
│   ├── api-client-react/   # Generated React Query hooks
│   ├── api-zod/            # Generated Zod schemas from OpenAPI
│   └── db/                 # Drizzle ORM schema + DB connection
├── scripts/                # Utility scripts (single workspace package)
│   └── src/                # Individual .ts scripts
├── pnpm-workspace.yaml     # pnpm workspace
├── tsconfig.base.json      # Shared TS options
├── tsconfig.json           # Root TS project references
└── package.json            # Root package
```

## Wireframe Tool (`artifacts/wireframe-tool`)

A pure client-side single-page tool for generating stylized wireframe diagrams from 3D mesh (STL) files.

**Key dependencies:** Three.js, Zustand, React

**Architecture:**
- `src/lib/store.ts` — Zustand store with localStorage persistence (style presets, camera presets, all settings)
- `src/lib/types.ts` — All TypeScript types
- `src/lib/edgeExtraction.ts` — Edge extraction from geometry (silhouette + feature edges via dihedral angles)
- `src/lib/exportUtils.ts` — PNG and SVG export, canvas dimensions
- `src/components/Viewport.tsx` — Three.js 3D viewport with OrbitControls, STL loading, WebGL guard
- `src/components/PreviewCanvas.tsx` — 2D canvas preview of extracted edges
- `src/components/DropZone.tsx` — STL file drop zone
- `src/components/StylePanel.tsx` — Line weights, edge types, color/fill controls + style presets
- `src/components/CompositionPanel.tsx` — Camera presets, projection, aspect ratio
- `src/components/ExportPanel.tsx` — PNG (1x/2x/4x), SVG export, copy to clipboard

**Features:**
- STL drag-and-drop upload with auto-center and scale normalization
- Interactive 3D viewport (orbit/pan/zoom via OrbitControls)
- Perspective / orthographic camera toggle
- 4 built-in camera presets: Isometric, Front, Side, Top
- Silhouette + feature edge extraction by dihedral angle threshold
- Style presets (4 built-in + user-saveable) persisted to localStorage
- Flat fill / none face fill
- PNG export at 1x/2x/4x with configurable margin
- Clean SVG export with edges grouped by type (silhouette/feature)
- Copy SVG to clipboard
- Transparent background option
- Focus mode (hides chrome)
- Monospace, charcoal, no-rounded-corners UI aesthetic

## TypeScript & Composite Projects

Every package extends `tsconfig.base.json` which sets `composite: true`. The root `tsconfig.json` lists all packages as project references.

## Root Scripts

- `pnpm run build` — runs `typecheck` first, then recursively runs `build` in all packages
- `pnpm run typecheck` — runs `tsc --build --emitDeclarationOnly` using project references

## Packages

### `artifacts/api-server` (`@workspace/api-server`)

Express 5 API server. Routes live in `src/routes/`.

### `lib/db` (`@workspace/db`)

Database layer using Drizzle ORM with PostgreSQL.

### `lib/api-spec` (`@workspace/api-spec`)

Owns the OpenAPI 3.1 spec and Orval config.

### `scripts` (`@workspace/scripts`)

Utility scripts package.
