import { randomUUID } from "node:crypto"
import fs from "node:fs"
import path from "node:path"
import { type SpriteSymbol, serializeSymbol } from "./serialize-symbol.js"

export type { SpriteSymbol } from "./serialize-symbol.js"

const sheetStart =
  '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><defs/>'

/**
 * Assemble XML and atomically replace one sprite; return the distinct symbol count.
 * SVG is trusted project content. Root checking validates the expected container;
 * callers accepting untrusted SVG need a separate sanitization boundary.
 * Serialization finishes before writing a sibling temp file. Failure preserves the
 * existing target; concurrent writers to the same path remain last-writer-wins.
 * Duplicate symbol IDs fail with both sources before any output is replaced.
 */
export function writeSpriteSheet(outputFile: string, symbols: readonly SpriteSymbol[]): number {
  const parts = [sheetStart]
  const sources = new Map<string, string>()
  for (const symbol of symbols) {
    const previousSource = sources.get(symbol.id)
    if (previousSource !== undefined) {
      throw new Error(
        `Duplicate sprite ID "${symbol.id}" in ${previousSource} and ${symbol.source}. Each icon must have a unique symbol ID.`
      )
    }
    sources.set(symbol.id, symbol.source)
    parts.push(serializeSymbol(symbol))
  }
  parts.push("</svg>")
  const markup = parts.join("")
  fs.mkdirSync(path.dirname(outputFile), { recursive: true })
  const temporaryFile = `${outputFile}.${randomUUID()}.tmp`
  try {
    fs.writeFileSync(temporaryFile, markup, { encoding: "utf8", flag: "wx" })
    fs.renameSync(temporaryFile, outputFile)
  } finally {
    fs.rmSync(temporaryFile, { force: true })
  }
  return sources.size
}
