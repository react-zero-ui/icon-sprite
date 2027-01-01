import { BUILT_IN_PRESENTATION_ATTRIBUTES } from "../sprite-contract.js"

/** Provider-independent input; source is included in malformed-SVG diagnostics. */
export interface SpriteSymbol {
  id: string
  markup: string
  presentation: "authored" | "inherit"
  source: string
}

const instanceAttributes = new Set(["id", "width", "height"])
const builtInAttributes = new Set(["viewBox", "style", "size"])
const inherited = Object.values(BUILT_IN_PRESENTATION_ATTRIBUTES)
  .map((name) => ` ${name}="inherit"`)
  .join("")

// Match complete XML tokens so quoted '>', comments and CDATA cannot change
// element boundaries. A lone '<' signals an incomplete or unsupported tag.
const attribute = /([^\s=<>/"']+)\s*=\s*("[^"<]*"|'[^'<]*')/g
const openingTag = new RegExp(String.raw`<([^\s<>/!?="']+)((?:\s+${attribute.source})*)\s*/?>`)
const closingTag = /<\/([^\s<>/]+)\s*>/
const metadata =
  /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<!DOCTYPE\s+(?:[^>"'[]|"[^"]*"|'[^']*')*(?:\[[\s\S]*?\]\s*)?>/
const tokens = new RegExp(
  `${metadata.source}|${closingTag.source}|${openingTag.source}|[^<]+|<`,
  "g"
)

// Declarations are omitted from the sheet. Keep XML's predefined and numeric
// references, treating other ampersands as literal text.
const bareAmpersand = /&(?!(?:amp|quot|apos|lt|gt|#\d+|#x[\da-fA-F]+);)/g
const numericReference = /&#(x[\da-fA-F]+|\d+);/g
// XML 1.0 Char production, including supplementary Unicode characters.
const invalidCharacter = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u

function checkToken(source: string, token: string, attrs: string | undefined): void {
  if (invalidCharacter.test(token)) {
    throw new Error(`Invalid SVG in ${source}: invalid XML character.`)
  }
  if (token.startsWith("<!") || token.startsWith("<?")) {
    return
  }
  if (attrs) {
    const names = new Set<string>()
    for (const [, name] of attrs.matchAll(attribute)) {
      if (names.has(name)) {
        throw new Error(`Invalid SVG in ${source}: duplicate attribute ${name}.`)
      }
      names.add(name)
    }
  } else if (token.includes("]]>")) {
    throw new Error(`Invalid SVG in ${source}: unexpected ]]> in text.`)
  }
  for (const [reference, digits] of token.matchAll(numericReference)) {
    const value = digits.startsWith("x") ? Number.parseInt(digits.slice(1), 16) : Number(digits)
    if (value > 0x10ffff || invalidCharacter.test(String.fromCodePoint(value))) {
      throw new Error(`Invalid SVG in ${source}: invalid character reference ${reference}.`)
    }
  }
}

function symbolStart(symbol: SpriteSymbol, rawAttributes: string, empty: boolean): string {
  const builtIn = symbol.presentation === "inherit"
  let needsXlink = !builtIn && symbol.markup.includes("xlink:")
  const id = symbol.id.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;")
  let start = builtIn ? `<symbol id="${id}"` : "<symbol"
  for (const [, name, quoted] of rawAttributes
    .replace(bareAmpersand, "&amp;")
    .matchAll(attribute)) {
    if (name === "xmlns:xlink") {
      needsXlink = false
    }
    if (builtIn ? builtInAttributes.has(name) : !instanceAttributes.has(name)) {
      const value = quoted.slice(1, -1).replaceAll('"', "&quot;").replaceAll(">", "&gt;")
      start += ` ${name}="${value}"`
    }
  }
  if (needsXlink) {
    start += ' xmlns:xlink="http://www.w3.org/1999/xlink"'
  }
  return start + (builtIn ? inherited : ` id="${id}"`) + (empty ? "/>" : ">")
}

function isDocumentTrivia(token: string): boolean {
  return (
    !token.trim() ||
    token.startsWith("<!--") ||
    token.startsWith("<?") ||
    token.startsWith("<!DOCTYPE")
  )
}

/**
 * Transform only the outer SVG. Check element boundaries without building a DOM
 * or interpreting declarations. Trusted project XML only, no entity expansion.
 */
export function serializeSymbol(symbol: SpriteSymbol): string {
  const stack: string[] = []
  const parts: string[] = []
  for (const [token, closing, opening, attrs] of symbol.markup.matchAll(tokens)) {
    checkToken(symbol.source, token, attrs)
    if (closing) {
      if (stack.pop() !== closing) {
        throw new Error(`Invalid SVG in ${symbol.source}: unexpected ${token}`)
      }
      parts.push(stack.length ? token : "</symbol>")
      continue
    }

    const empty = token.endsWith("/>")
    if (stack.length) {
      parts.push(childMarkup(symbol, token))
    } else if (isDocumentTrivia(token)) {
      continue
    } else if (opening === "svg" && parts.length === 0) {
      parts.push(symbolStart(symbol, attrs, empty))
    } else {
      throw new Error(`Invalid SVG in ${symbol.source}: expected a single <svg> root.`)
    }
    if (opening && !empty) {
      stack.push(opening)
    }
  }
  if (!parts.length || stack.length) {
    throw new Error(`Invalid SVG in ${symbol.source}: missing or incomplete <svg> root.`)
  }
  return parts.join("")
}

function childMarkup(symbol: SpriteSymbol, token: string): string {
  if (token === "<" || token.startsWith("<!DOCTYPE")) {
    throw new Error(`Invalid SVG in ${symbol.source}: malformed markup.`)
  }
  if (token.startsWith("<!") || token.startsWith("<?")) {
    return token
  }
  const markup = token.replace(bareAmpersand, "&amp;")
  return symbol.presentation === "inherit" && markup.endsWith(" />")
    ? `${markup.slice(0, -3)}/>`
    : markup
}
