import { globSync, mkdirSync, readFileSync, writeFileSync } from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import type { IconInfo } from "../../icon-sprite/src/build/icon-data-format.ts"
import { readCanonicalCatalog, writeCanonicalCatalog } from "./catalog.ts"
import { validateUpstreamIcon } from "./upstream-validation.ts"

const packageDirectory = fileURLToPath(new URL("../", import.meta.url))
const sourcePattern = "src/*/*/materialiconssharp/24px.svg"
const stemPattern = /^[a-z0-9]+(?:_[a-z0-9]+)*$/
const strokePattern = /\bstroke\s*=/
const modificationNotice =
  "Material Icons (Apache-2.0). Modified for React Zero UI: currentColor fill and invisible canvas stroke."

function normalizeSvg(svg: string, source: string): string {
  const presentation = validateUpstreamIcon(svg, source)
  if (Object.keys(presentation).length > 0 || strokePattern.test(svg) || !svg.startsWith("<svg ")) {
    throw new Error(`Unexpected Material Sharp presentation in ${source}; review normalization.`)
  }
  const normalized = svg
    .replace("<svg ", '<svg fill="currentColor" ')
    .replaceAll('fill="none"', 'fill="none" stroke="none"')
  validateUpstreamIcon(normalized, source)
  return `<!-- ${modificationNotice} -->\n${normalized}`
}

/** Import the official 24px Sharp assets from a local material-design-icons checkout. */
export function importMaterialSharp(checkout: string, directory = packageDirectory) {
  const files = globSync(sourcePattern, { cwd: checkout }).sort((a, b) => a.localeCompare(b))
  if (files.length === 0) {
    throw new Error(`No Material Sharp SVGs found in ${checkout}.`)
  }
  const license = readFileSync(path.join(checkout, "LICENSE"), "utf8")
  const catalog = readCanonicalCatalog(directory)
  const namesByCase = new Map(Object.keys(catalog).map((name) => [name.toLowerCase(), name]))
  const svgs = new Map<string, string>()
  let added = 0
  for (const file of files) {
    const stem = path.basename(path.dirname(path.dirname(file)))
    if (!stemPattern.test(stem)) {
      throw new Error(`Unexpected Material Sharp filename: ${file}`)
    }
    const name =
      stem === "addchart"
        ? "SharpAddChartLegacy"
        : `Sharp${stem
            .split("_")
            .map((word) => word[0].toUpperCase() + word.slice(1))
            .join("")}`
    const slug = stem.replaceAll("_", "-")
    const info: IconInfo = {
      pack: "material-sharp",
      spriteId: `material-sharp-${slug}`,
      svgFile: `${slug}.svg`,
    }
    const existingName = namesByCase.get(name.toLowerCase())
    if (existingName) {
      const existing = catalog[existingName]
      if (
        existingName !== name ||
        existing.pack !== info.pack ||
        existing.svgFile !== info.svgFile ||
        existing.spriteId !== info.spriteId
      ) {
        throw new Error(`Material Sharp name collision: ${name} and ${existingName}.`)
      }
    } else {
      added += 1
    }
    if (svgs.has(info.svgFile)) {
      throw new Error(`Duplicate Material Sharp source: ${file}`)
    }
    const svg = readFileSync(path.join(checkout, file), "utf8")
    svgs.set(info.svgFile, normalizeSvg(svg, file))
    catalog[name] = info
    namesByCase.set(name.toLowerCase(), name)
  }

  // Validate the complete input snapshot before updating any canonical files.
  const archive = path.join(directory, "assets/material-sharp")
  mkdirSync(archive, { recursive: true })
  for (const [file, svg] of svgs) {
    writeFileSync(path.join(archive, file), svg)
  }
  const licenses = path.join(directory, "assets/licenses")
  mkdirSync(licenses, { recursive: true })
  writeFileSync(
    path.join(licenses, "material-sharp.txt"),
    `${license.trimEnd()}\n\nSource: https://github.com/google/material-design-icons\n${modificationNotice}\n`
  )
  writeCanonicalCatalog(directory, catalog)
  return { added, copied: svgs.size }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const checkout = process.argv[2]
  if (!checkout) {
    throw new Error("Usage: node src/import-material-sharp.ts /path/to/material-design-icons")
  }
  const result = importMaterialSharp(checkout)
  console.log(`Imported ${result.copied} Material Sharp SVGs; added ${result.added} public icons.`)
}
