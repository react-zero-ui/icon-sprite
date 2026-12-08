---
summary: "Change canonical icons safely: additive upgrades, validation before copying, and reproducible component generation."
paths:
  - packages/icon-library/package.json
  - packages/icon-library/src/
  - packages/icon-library/assets/
  - packages/icon-sprite/src/build/icon-data-format.ts
  - packages/icon-sprite/src/sprite-contract.ts
---

# Icon Library

## Canonical state

[catalog.ts](../../packages/icon-library/src/catalog.ts) owns the committed name-to-asset catalog, archive reads, and packaged SVG generation. Existing public identities survive upstream releases. Several component names may reference one SVG; packaged data stores its bytes once.

Canonical inputs live only under `packages/icon-library/assets/`. Generated copies under `packages/icon-sprite/assets/` are disposable package inputs. The producer imports the product's [data-format contract](../../packages/icon-sprite/src/build/icon-data-format.ts); published code has no import back to this workspace.

Tabler filled assets live under `assets/tabler/filled/`. Sync maps `filled/heart.svg` to `IconHeartFilled` and `tabler-filled-heart`. The existing catalog fields identify the nested asset; its SVG owns presentation. Preserve existing outline filenames, exports, and IDs.

Material Sharp assets live under `assets/material-sharp/`. The [manual importer](../../packages/icon-library/src/import-material-sharp.ts) reads `src/*/*/materialiconssharp/24px.svg` from a local [Google Material Icons checkout](https://github.com/google/material-design-icons). Initial import uses commit `10ecc14790612ca8fd164e3f4ffe9c16fc50d5b7`. Run `node packages/icon-library/src/import-material-sharp.ts /path/to/checkout` from the repository root. `arrow_forward` maps to `SharpArrowForward` and `material-sharp-arrow-forward`. The distinct `addchart` asset uses `SharpAddChartLegacy` to avoid a case-insensitive collision with `SharpAddChart`. The importer retains prior identities, validates before writing, and copies the Apache 2.0 license with modification attribution. It gives roots `fill="currentColor"` and adds `stroke="none"` to transparent shapes; no geometry changes. Ordinary generation and npm sync require no Material or MUI dependency or network access.

## Upstream updates

[syncUpstreamIcons](../../packages/icon-library/src/upstream-sync.ts) reads upstream dependencies owned by this private workspace. It adds new identities and refreshes SVG bytes while retaining entries and files absent from upstream. When a component keeps its name but its SVG filename changes, the historical filename receives the new bytes and its sprite ID stays stable. Case-insensitive name collisions are skipped and counted; cross-pack identity changes fail.

[validateUpstreamIcon](../../packages/icon-library/src/upstream-validation.ts) checks incoming SVGs before copying begins and returns their authored root presentation for generation. Root presentation styles and descendant stroke widths are rejected because they bypass the product [presentation contract](react/rendering.md). Intentional descendant paint values remain authored. Run `npm run sync:icons` from repository root to update Lucide and Tabler; Material Sharp uses the manual importer above.

Synchronization has two phases. Planning reads and validates both packs, resolves declarations and identities, and snapshots SVG/license bytes in memory. Application writes that snapshot and then the catalog. Input or identity failures leave canonical files unchanged; filesystem failures during application can require Git recovery. Retained historical files are never scheduled for deletion.

## Generated components

[generateIconPackage](../../packages/icon-library/src/component-generation.ts) writes generated React components, package-ready catalog/licenses, and the deduplicated SVG bundle into `packages/icon-sprite`. Generation never synchronizes upstream. `packages/icon-sprite/scripts/build.ts` removes old compiled output, invokes this generator, then compiles the published package.

Follow [workflow](development/workflow.md) for compilation order and [validation](development/validation.md) for compatibility and repeatability checks.
