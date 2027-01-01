---
summary: "Change consumer sprite construction: packaged lookup, referenced custom SVG selection, symbol presentation policy, and atomic output."
paths:
  - packages/icon-sprite/src/build/build-sprite-sheet.ts
  - packages/icon-sprite/src/build/collect-sprite-symbols.ts
  - packages/icon-sprite/src/build/write-sprite-sheet.ts
  - packages/icon-sprite/src/build/serialize-symbol.ts
  - packages/icon-sprite/src/build/packaged-icons.ts
---

# Sprite Output

[buildSpriteSheet](../../../packages/icon-sprite/src/build/build-sprite-sheet.ts) resolves config, scans usage, collects symbols, and writes the file. It returns file/count/warnings without console reporting. Calls own their state and leave cwd and installed package files unchanged. [Configuration](configuration.md) and [scanning](source-scanning.md) own input discovery.

## Symbol selection

[collectSpriteSymbols](../../../packages/icon-sprite/src/build/collect-sprite-symbols.ts) resolves built-in icon names through [packaged-icons.ts](../../../packages/icon-sprite/src/build/packaged-icons.ts) using installed JSON data. Unknown built-in names produce missing-icon diagnostics; custom artwork is resolved through explicit `CustomIcon src` references.

Built-ins deduplicate by ID. Only statically referenced custom SVGs are loaded from the application's public tree, including nested paths such as `public/brand/logo.svg` for `src="/brand/logo.svg"`. Unreferenced SVG files are excluded. [`customIconId(src)`](../../../packages/icon-sprite/src/sprite-contract.ts) derives stable path-based IDs shared by React and the build. The writer rejects duplicate symbol IDs with both sources before replacing output. Custom definition IDs and local references remain as authored. Reusing a definition ID across files can cause a collision in the shared sheet.

Custom assets must be regular files. Before reading a source, collection rejects its resolved absolute path when it equals the configured sprite output path, including the default `/icons.svg`. This keeps the generator from consuming and overwriting its own input. Symlink aliases are outside the supported contract; comparison uses normalized paths without filesystem-identity resolution.

## Serialization and failure contract

[writeSpriteSheet](../../../packages/icon-sprite/src/build/write-sprite-sheet.ts) owns the sheet container and file replacement. [serializeSymbol](../../../packages/icon-sprite/src/build/serialize-symbol.ts) converts each selected SVG without third-party dependencies. Built-ins retain viewport, style and size, then inherit the [five presentation attributes](../react/rendering.md#instance-props). Custom roots retain authored attributes except ID, width and height, which belong to the instance.

Convert only the outer SVG. Keep nested viewports, local definitions, namespaces and fixed paint intact. Legacy xlink references receive the standard namespace if the root lacks a binding. The serializer checks for one SVG root, balanced elements, duplicate attribute names, illegal XML characters and invalid numeric character references. Quoted attributes, comments and CDATA can contain tag delimiters. Document declarations stay outside the sheet and custom entities never expand. Input must be trusted project SVG. The serializer neither sanitizes content nor performs full XML validation.

Serialization finishes before creating a unique temporary sibling. Rename replaces the target; cleanup removes failed temporary output. Parse, data, missing referenced custom SVGs, and write errors preserve an existing sprite. Missing built-in definitions remain warnings and can produce partial successful output.

Concurrent writes to the same target are last-writer-wins. There is no locking or fsync guarantee. See [validation](../development/validation.md) for regression coverage.
