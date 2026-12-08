import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import os from "node:os"
import path from "node:path"
import test from "node:test"
import { importMaterialSharp } from "../src/import-material-sharp.ts"

const sourceSvg =
  '<svg viewBox="0 0 24 24"><path fill="none" d="M0 0h24v24H0z"/><path d="M2 2h4v4H2z"/></svg>'

function write(root, relative, content) {
  const file = path.join(root, relative)
  mkdirSync(path.dirname(file), { recursive: true })
  writeFileSync(file, content)
}

test("Material Sharp import preserves catalog identities and normalizes only 24px Sharp assets", (t) => {
  const directory = mkdtempSync(path.join(os.tmpdir(), "zero-icons-sharp-"))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const checkout = path.join(directory, "upstream")
  const library = path.join(directory, "library")
  const existing = { Check: { pack: "lucide", spriteId: "check", svgFile: "check.svg" } }
  write(library, "assets/catalog.json", JSON.stringify(existing))
  write(checkout, "LICENSE", "Apache License fixture")
  for (const stem of ["home", "add_chart", "addchart", "3d_rotation"]) {
    write(checkout, `src/action/${stem}/materialiconssharp/24px.svg`, sourceSvg)
  }
  write(checkout, "src/action/ignored/materialicons/24px.svg", sourceSvg)
  write(checkout, "src/action/ignored/materialiconssharp/48px.svg", sourceSvg)

  assert.deepEqual(importMaterialSharp(checkout, library), { added: 4, copied: 4 })
  const catalogFile = path.join(library, "assets/catalog.json")
  const before = readFileSync(catalogFile, "utf8")
  const catalog = JSON.parse(before)
  assert.deepEqual(catalog.Check, existing.Check)
  assert.deepEqual(catalog.SharpHome, {
    pack: "material-sharp",
    spriteId: "material-sharp-home",
    svgFile: "home.svg",
  })
  assert.equal(catalog.SharpAddChart.svgFile, "add-chart.svg")
  assert.equal(catalog.SharpAddChartLegacy.svgFile, "addchart.svg")
  assert.equal(catalog.Sharp3dRotation.svgFile, "3d-rotation.svg")
  assert.equal(Object.keys(catalog).length, 5)
  const archived = path.join(library, "assets/material-sharp/home.svg")
  const normalized = readFileSync(archived, "utf8")
  assert.ok(normalized.includes('fill="currentColor"'))
  assert.ok(normalized.includes('fill="none" stroke="none"'))
  assert.ok(normalized.includes('<path d="M2 2h4v4H2z"/>'))
  assert.ok(normalized.includes("Modified for React Zero UI"))
  assert.ok(
    readFileSync(path.join(library, "assets/licenses/material-sharp.txt"), "utf8").includes(
      "Apache License fixture"
    )
  )
  assert.deepEqual(importMaterialSharp(checkout, library), { added: 0, copied: 4 })
  assert.equal(readFileSync(catalogFile, "utf8"), before)

  write(checkout, "src/action/home/materialiconssharp/24px.svg", sourceSvg.replace("M2 2", "M3 3"))
  write(checkout, "src/action/zzz/materialiconssharp/24px.svg", "invalid SVG")
  assert.throws(() => importMaterialSharp(checkout, library))
  assert.equal(readFileSync(catalogFile, "utf8"), before)
  assert.equal(readFileSync(archived, "utf8"), normalized)
})
