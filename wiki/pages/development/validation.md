---
summary: "Select checks and interpret their evidence: unit contracts, isolated installation, three-browser parity, and remaining gaps."
paths:
  - package.json
  - packages/icon-library/tests/
  - packages/icon-sprite/tests/
  - scripts/test-integration.ts
  - fixtures/next-app/app/presentation-parity/page.tsx
  - fixtures/next-app/app/client-icons/page.tsx
  - fixtures/next-app/package.json
  - fixtures/next-app/next.config.ts
  - .github/workflows/check.yml
---

# Validation

## Select checks

`npm run check` prepares compiled output, runs lint and TypeScript checks, and executes package tests. `build:fixture` additionally builds the local Next application. Packaging, React, dependency, and CLI changes require `test:integration`.

Focused tests follow ownership: canonical generation/sync tests live in [packages/icon-library/tests](../../../packages/icon-library/tests/); product tests live in [packages/icon-sprite/tests](../../../packages/icon-sprite/tests/).

| Contract | Tests |
| --- | --- |
| Canonical upgrades and generated exports | `test-upstream-sync`, `test-material-sharp`, `test-component-generation` |
| Input discovery and config | `test-icon-usage`, `test-build-config` |
| Installed lookup, sprite output, and CLI | `test-packaged-icons`, `test-sprite-sheet` |
| React props, identities, and import boundaries | `test-react`, `test-sprite-id-match`, `test-react-boundary`, `test-accessibility-props` |

`icon-props.types.ts` is checked by the Node TypeScript configuration against emitted declarations. It accepts the explicit instance API and rejects upstream conveniences and geometry/children props. Sync regressions cover every Tabler filled asset, additive identities, repeatability, and failures before canonical writes. Every packaged SVG is checked for production React paint, symbol viewport and inherited presentation. Sprite tests cover filled aliases, unused filled exclusion, duplicate IDs, and namespace imports. Custom-source tests cover inline literals, closing tags and aliases, variable/expression rejection, path-based IDs, regular-file requirements, source/output overlap through the API and CLI, failure preservation, and unused public SVG exclusion. Serializer regressions cover XML declarations, quoted attributes, CDATA, nested viewports, legacy xlink references and malformed XML that could break the whole sheet.

## Installed-package validation

[test-integration.ts](../../../scripts/test-integration.ts) packs existing output with lifecycle scripts disabled, checks the artifact, and installs it into a temporary copy of the fixture. It rejects workspace symlinks and omits the local sprite so the installed `/build` API must create one. Direct harness execution requires a current build.

Direct fixture dependencies follow root-lock versions; transitive versions resolve during installation and can vary from `npm ci`. The harness needs registry access and loopback listeners. Preserve its ownership of temporary servers, process groups, and cleanup when extending it.

HTTP checks validate production references against served symbol IDs and reject inline paths on sprite routes. Custom references must resolve to `customIconId(src)` symbols for used public SVGs, with unused files absent. Development checks require inline geometry fetched from the source URL. Production checks inspect browser scripts loaded by each Server Component sprite route, plus the full client chunk tree for used and unused Sharp IDs and leaked development geometry.

## Browser parity and limits

Install the matching Playwright engines with `npx playwright install chromium firefox webkit`. Each engine renders [presentation-parity](../../../fixtures/next-app/app/presentation-parity/page.tsx) against production and development servers. Checks compare structure, ARIA defaults/overrides, computed outer-SVG styles, and decoded screenshot pixels. Integer-aligned grid cells avoid fractional viewport rounding; screenshot dimensions must match, with at most two intensity levels of difference per RGBA channel. Filled cases exercise default paint, text color, fill/stroke overrides, omitted-attribute inheritance, explicit undefined fill, and accessibility alongside existing outline/custom cases. Sharp cases cover filled paint, accessibility, nested groups, rectangles, polygons, circles, ellipses, distinct legacy assets, and invisible canvas strokes. The [client fixture](../../../fixtures/next-app/app/client-icons/page.tsx) switches between Sharp icons after hydration and verifies symbol identity, nonzero geometry, dimensions, color, and accessibility in both modes. Custom captures wait for the fetched SVG to replace its sprite fallback. Comparisons stay within each engine.

Tailwind cases assert computed fill, stroke, and stroke width on Lucide, Tabler outline/filled, Material Sharp, and custom icons. They verify utility precedence over SVG presentation props, `fill-current`/`stroke-current`, numeric and arbitrary stroke widths, and preservation of authored fixed custom paint.

Failures write paired PNGs under `test-results/presentation-parity/<browser>/`. Keep screenshots serialized on their shared page for deterministic capture.

Coverage includes external `<use>` visual behavior in Chromium, Firefox, and WebKit plus initial custom payload loading. The nested-viewport fixture uses solid paint; unit tests separately verify preservation of local SVG definitions. External gradients have a known [custom rendering limit](../react/custom-icons.md#authored-presentation-and-trust) in the tested WebKit engine. Vite and other bundlers, every SVG/prop combination, cache refresh/remount behavior, and accessibility-tree semantics need separate evidence. Bundle isolation has regression checks; byte-size thresholds do not.

The [check workflow](../../../.github/workflows/check.yml) runs `check`, installs engines with system dependencies, then runs the harness. Release-specific requirements belong to [publishing](publishing.md#release-gate).
