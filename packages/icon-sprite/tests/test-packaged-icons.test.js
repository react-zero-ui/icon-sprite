import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { openPackagedIcons } from "../dist/build/packaged-icons.js"
import { createProject, svg } from "./cli-fixtures.js"

test("packaged data resolves all three icon packs without canonical SVG archives", (t) => {
  const directory = createProject(t)
  const sharpSvg = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M0 0h24v24H0z"/></svg>'
  const catalog = {
    Check: { pack: "lucide", spriteId: "check", svgFile: "check.svg" },
    IconCheck: { pack: "tabler", spriteId: "tabler-check", svgFile: "check.svg" },
    SharpCheck: { pack: "material-sharp", spriteId: "material-sharp-check", svgFile: "check.svg" },
  }
  fs.mkdirSync(path.join(directory, "assets"), { recursive: true })
  fs.mkdirSync(path.join(directory, "dist"), { recursive: true })
  fs.writeFileSync(path.join(directory, "assets/catalog.json"), JSON.stringify(catalog))
  fs.writeFileSync(
    path.join(directory, "dist/icon-assets.json"),
    JSON.stringify({
      "lucide/check.svg": svg,
      "tabler/check.svg": svg,
      "material-sharp/check.svg": sharpSvg,
    })
  )

  const resolve = openPackagedIcons(directory)
  assert.equal(resolve("Check").svg, svg)
  assert.equal(resolve("IconCheck").id, "tabler-check")
  assert.equal(resolve("IconCheck").svg, svg)
  assert.equal(resolve("SharpCheck").id, "material-sharp-check")
  assert.equal(resolve("SharpCheck").svg, sharpSvg)
  assert.equal(resolve("MyLogo").svg, undefined)
  assert.equal(resolve("constructor").description, "unknown icon: constructor")
})

test("corrupt catalog entries fail at the storage boundary with useful paths", (t) => {
  const directory = createProject(t)
  fs.mkdirSync(path.join(directory, "assets"), { recursive: true })
  fs.mkdirSync(path.join(directory, "dist"), { recursive: true })
  fs.writeFileSync(path.join(directory, "dist/icon-assets.json"), "{}")
  const catalogFile = path.join(directory, "assets/catalog.json")
  fs.writeFileSync(catalogFile, JSON.stringify({ Bad: { pack: "unknown", spriteId: 1 } }))
  assert.throws(
    () => openPackagedIcons(directory),
    (error) => error instanceof Error && error.message.includes("assets/catalog.json#Bad")
  )
})
