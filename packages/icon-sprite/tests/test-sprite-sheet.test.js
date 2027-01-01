import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"
import { buildSpriteSheet, generateSprite } from "@react-zero-ui/icon-sprite/build"
import { customIconId } from "../dist/sprite-contract.js"
import { createProject, svg, writeProject } from "./cli-fixtures.js"

const cli = fileURLToPath(new URL("../dist/command.js", import.meta.url))
const compareText = (left, right) => left.localeCompare(right)
const builtInCheckSymbolPattern = /<symbol\b[^>]*id="check"[^>]*>/
const symbolIdPattern = /<symbol\b[^>]*\bid="([^"]+)"/g
const tablerCheckSymbolPattern = /<symbol\b[^>]*id="tabler-check"[^>]*>/
const invalidSvgError = /Invalid SVG.*broken\.svg/
const namespaceImportError = /Namespace icon imports/
const nestedCustomSvgPattern =
  /<svg x="4" y="4" width="8" height="8" viewBox="0 0 10 10"><path fill="url\(#paint\)" d="M0 0h10v10z"\/><\/svg>/
const filledHeartSymbolPattern = /<symbol\b[^>]*id="tabler-filled-heart"[^>]*>[\s\S]*?<\/symbol>/
const sharpArrowSymbolPattern =
  /<symbol\b[^>]*id="material-sharp-arrow-forward"[^>]*>[\s\S]*?<\/symbol>/
const pathTagPattern = /<path\b[^>]*>/g
const transparentCanvasPattern = /<path[^>]*stroke="none"[^>]*fill="none"[^>]*\/>/
const sourceOutputOverlapError = /CustomIcon source.*sprite output file/
const regularSvgFileError = /CustomIcon source.*existing regular SVG file/

function symbolIds(file) {
  return [...fs.readFileSync(file, "utf8").matchAll(symbolIdPattern)]
    .map((match) => match[1])
    .sort(compareText)
}

test("the existing generateSprite name aliases the consumer sprite-sheet build operation", () => {
  assert.equal(generateSprite, buildSpriteSheet)
})

test("the public build API returns config diagnostics without console side effects", async (t) => {
  const root = createProject(t, {
    "zero-ui.config.ts": "export default { invalid",
    "src/view.js": "export const value = 1;",
  })
  const log = t.mock.method(console, "log", () => undefined)
  const warn = t.mock.method(console, "warn", () => undefined)
  const result = await buildSpriteSheet(root)
  assert.equal(result.iconCount, 0)
  assert.equal(result.outputFile, path.join(root, "public/icons.svg"))
  assert.equal(result.warnings.length, 1)
  assert.ok(result.warnings[0].includes("zero-ui.config.ts"))
  assert.equal(log.mock.callCount(), 0)
  assert.equal(warn.mock.callCount(), 0)
})

test("built-in symbols inherit root presentation while custom SVGs stay authored", async (t) => {
  const root = createProject(t, {
    "src/view.tsx": `import { Check, IconCheck, CustomIcon } from "@react-zero-ui/icon-sprite";
      export const icons = <><Check/><Check/><IconCheck/><CustomIcon src="/brand/CaseSensitive.svg"/><CustomIcon src="/brand/CaseSensitive.svg"/></>;`,
    "public/brand/CaseSensitive.svg": svg,
    "public/brand/unused.svg": svg,
    "public/brand/notes.txt": "not an SVG",
  })
  const result = await buildSpriteSheet(root)
  assert.deepEqual(
    symbolIds(result.outputFile),
    ["check", customIconId("/brand/CaseSensitive.svg"), "tabler-check"].sort(compareText)
  )
  assert.equal(result.iconCount, 3)
  assert.deepEqual(result.warnings, [])
  const output = fs.readFileSync(result.outputFile, "utf8")
  assert.ok(output.includes('viewBox="0 0 16 16"'))
  assert.ok(output.includes('fill="none"'))
  assert.ok(output.includes('stroke="currentColor"'))
  const builtInSymbol = output.match(builtInCheckSymbolPattern)?.[0]
  const tablerSymbol = output.match(tablerCheckSymbolPattern)?.[0]
  const customSymbol = output.match(
    new RegExp(`<symbol\\b[^>]*id="${customIconId("/brand/CaseSensitive.svg")}"[^>]*>`)
  )?.[0]
  for (const symbol of [builtInSymbol, tablerSymbol]) {
    assert.ok(symbol?.includes('fill="inherit"'))
    assert.ok(symbol?.includes('stroke="inherit"'))
    assert.ok(symbol?.includes('stroke-width="inherit"'))
    assert.ok(symbol?.includes('stroke-linecap="inherit"'))
    assert.ok(symbol?.includes('stroke-linejoin="inherit"'))
  }
  assert.ok(customSymbol?.includes('fill="none"'))
  assert.ok(customSymbol?.includes('stroke="currentColor"'))
  assert.ok(customSymbol?.includes('stroke-width="2"'))
  assert.ok(output.includes('aria-hidden="true"'))
})

test("nested sprite paths stay under the configured consumer output directory", async (t) => {
  const root = createProject(t, {
    "zero-ui.config.js":
      'export default { OUTPUT_DIR: "static", SPRITE_PATH: "/assets/icons/site.svg" };',
    "src/index.tsx":
      'import { CustomIcon } from "@react-zero-ui/icon-sprite"; export const icon = <CustomIcon src="/logos/only-custom.svg"/>;',
    "static/logos/only-custom.svg": svg,
  })
  const result = await buildSpriteSheet(root)
  assert.equal(result.outputFile, path.join(root, "static/assets/icons/site.svg"))
  assert.deepEqual(symbolIds(result.outputFile), [customIconId("/logos/only-custom.svg")])
})

test("custom sources cannot overwrite themselves at default or configured sprite output paths", async (t) => {
  const cases = [
    { config: {}, src: "/icons.svg", existing: true },
    { config: {}, src: "/icons.svg", existing: false },
    {
      config: { ROOT_DIR: "app", OUTPUT_DIR: "static", SPRITE_PATH: "/assets/site.svg" },
      src: "/assets/site.svg",
      existing: true,
    },
    {
      config: { SPRITE_PATH: "/assets/../icons.svg" },
      src: "/icons.svg",
      existing: true,
    },
  ]
  await Promise.all(
    cases.map(async ({ config, src, existing }) => {
      const outputDirectory = config.OUTPUT_DIR ?? "public"
      const sourceFile = path.join(outputDirectory, src.slice(1))
      const root = createProject(t, {
        "zero-ui.config.js": `export default ${JSON.stringify(config)};`,
        [`${config.ROOT_DIR ?? "src"}/view.tsx`]: `import { CustomIcon } from "@react-zero-ui/icon-sprite"; export const view = <CustomIcon src="${src}"/>;`,
        ...(existing ? { [sourceFile]: svg } : {}),
      })
      await assert.rejects(buildSpriteSheet(root), sourceOutputOverlapError)
      await assert.rejects(buildSpriteSheet(root), sourceOutputOverlapError)
      const result = spawnSync(process.execPath, [cli], { cwd: root, encoding: "utf8" })
      assert.equal(result.status, 1, result.stderr)
      assert.match(result.stderr, sourceOutputOverlapError)
      const file = path.join(root, sourceFile)
      if (existing) {
        assert.equal(fs.readFileSync(file, "utf8"), svg)
      } else {
        assert.equal(fs.existsSync(file), false)
      }
    })
  )
})

test("filled and outline named imports share one sprite and unused filled icons stay excluded", async (t) => {
  const root = createProject(t, {
    "src/view.tsx": `import { IconHeart, IconHeartFilled as Heart, IconStarFilled } from "@react-zero-ui/icon-sprite";
      export const icons = <><IconHeart/><Heart/><Heart/></>;`,
  })
  const result = await buildSpriteSheet(root)
  assert.equal(result.iconCount, 2)
  assert.deepEqual(result.warnings, [])
  assert.deepEqual(symbolIds(result.outputFile), ["tabler-filled-heart", "tabler-heart"])
  const symbol = fs.readFileSync(result.outputFile, "utf8").match(filledHeartSymbolPattern)?.[0]
  assert.ok(symbol)
  assert.ok(symbol.includes('fill="inherit"'))
  assert.ok(symbol.includes('stroke="inherit"'))
  assert.match(symbol, transparentCanvasPattern)
  assert.ok(symbol.includes('viewBox="0 0 24 24"'))
})

test("Sharp icons share a deduplicated sprite with existing packs and preserve canvas paint", async (t) => {
  const root = createProject(t, {
    "src/view.tsx": `import { ArrowRight, IconHeartFilled, SharpArrowForward as Forward, SharpFavorite, SharpHome, SharpAdd } from "@react-zero-ui/icon-sprite";
      export const icons = <><ArrowRight/><IconHeartFilled/><Forward/><Forward/><SharpFavorite/><SharpHome/></>;`,
  })
  const result = await buildSpriteSheet(root)
  assert.equal(result.iconCount, 5)
  assert.deepEqual(result.warnings, [])
  assert.deepEqual(symbolIds(result.outputFile), [
    "arrow-right",
    "material-sharp-arrow-forward",
    "material-sharp-favorite",
    "material-sharp-home",
    "tabler-filled-heart",
  ])
  const output = fs.readFileSync(result.outputFile, "utf8")
  const symbol = output.match(sharpArrowSymbolPattern)?.[0]
  assert.ok(symbol)
  const rootTag = symbol.slice(0, symbol.indexOf(">") + 1)
  for (const attribute of ["fill", "stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"]) {
    assert.ok(rootTag.includes(`${attribute}="inherit"`), attribute)
  }
  assert.ok(rootTag.includes('viewBox="0 0 24 24"'))
  const canvasPaths = [...symbol.matchAll(pathTagPattern)]
    .map(([markup]) => markup)
    .filter((markup) => markup.includes('fill="none"'))
  assert.ok(canvasPaths.length > 0)
  for (const markup of canvasPaths) {
    assert.ok(markup.includes('stroke="none"'), markup)
  }
})

test("custom paths with similar filenames receive distinct IDs", async (t) => {
  const root = createProject(t, {
    "src/icon.tsx": `import { CustomIcon } from "@react-zero-ui/icon-sprite";
      export const icons = <><CustomIcon src="/logos/a-b.svg"/><CustomIcon src="/logos/a_b.svg"/><CustomIcon src="/nested/a-b.svg"/></>;`,
    "public/logos/a-b.svg": svg,
    "public/logos/a_b.svg": svg,
    "public/nested/a-b.svg": svg,
  })
  const result = await buildSpriteSheet(root)
  assert.equal(result.iconCount, 3)
  assert.deepEqual(
    symbolIds(result.outputFile),
    [
      customIconId("/logos/a-b.svg"),
      customIconId("/logos/a_b.svg"),
      customIconId("/nested/a-b.svg"),
    ].sort(compareText)
  )
})

test("custom roots retain authored presentation, metadata, and namespaces", async (t) => {
  const custom =
    '<svg id="original" width="500" height="500" viewBox="0 0 24 24" class="artwork" opacity="0.4" fill-rule="evenodd" color="blue" fill="red" stroke="inherit" data-kind="logo" xmlns:xlink="http://www.w3.org/1999/xlink"><path fill="green" d="M0 0h10v10z"/></svg>'
  const root = createProject(t, {
    "src/index.tsx":
      'import { CustomIcon } from "@react-zero-ui/icon-sprite"; export const icon = <CustomIcon src="/brand/artwork.svg"/>;',
    "public/brand/artwork.svg": custom,
  })
  const result = await buildSpriteSheet(root)
  const output = fs.readFileSync(result.outputFile, "utf8")
  for (const attribute of [
    `id="${customIconId("/brand/artwork.svg")}"`,
    'class="artwork"',
    'opacity="0.4"',
    'fill-rule="evenodd"',
    'color="blue"',
    'fill="red"',
    'stroke="inherit"',
    'data-kind="logo"',
    'xmlns:xlink="http://www.w3.org/1999/xlink"',
    'fill="green"',
  ]) {
    assert.ok(output.includes(attribute), attribute)
  }
  assert.ok(!output.includes('id="original"'))
  assert.ok(!output.includes('width="500"'))
  assert.ok(!output.includes('height="500"'))
  assert.equal(fs.readFileSync(path.join(root, "public/brand/artwork.svg"), "utf8"), custom)
})

test("namespace imports fail a complete build and preserve the existing sprite", async (t) => {
  const root = createProject(t, {
    "src/view.tsx":
      'import * as Icons from "@react-zero-ui/icon-sprite"; const { Check } = Icons; export const icon = <Check/>;',
    "public/icons.svg": "previous sprite",
  })
  await assert.rejects(buildSpriteSheet(root), namespaceImportError)
  const cliResult = spawnSync(process.execPath, [cli], { cwd: root, encoding: "utf8" })
  assert.equal(cliResult.status, 1)
  assert.ok(cliResult.stderr.includes("named imports"))
  assert.equal(fs.readFileSync(path.join(root, "public/icons.svg"), "utf8"), "previous sprite")
})

test("custom serialization preserves nested SVG viewports and local definitions", async (t) => {
  const nested =
    '<svg viewBox="0 0 24 24"><defs><linearGradient id="paint"><stop stop-color="red"/></linearGradient></defs><svg x="4" y="4" width="8" height="8" viewBox="0 0 10 10"><path fill="url(#paint)" d="M0 0h10v10z"/></svg></svg>'
  const root = createProject(t, {
    "src/index.tsx":
      'import { CustomIcon } from "@react-zero-ui/icon-sprite"; export const icon = <CustomIcon src="/brand/nested.svg"/>;',
    "public/brand/nested.svg": nested,
    "public/brand/second.svg": svg,
  })
  const result = await buildSpriteSheet(root)
  const output = fs.readFileSync(result.outputFile, "utf8")
  assert.match(output, nestedCustomSvgPattern)
  const nestedSymbol = output
    .split("</symbol>")
    .find((part) => part.includes(`id="${customIconId("/brand/nested.svg")}"`))
  assert.ok(nestedSymbol?.includes("<defs>"))
  assert.deepEqual(symbolIds(result.outputFile), [customIconId("/brand/nested.svg")])
})

test("custom SVG document wrappers stay outside the sprite and XML content survives", async (t) => {
  const body =
    '<!-- </svg> --><title>A &amp; B &#x1F680; &#10;</title><style><![CDATA[/* </svg> & &#0; */]]></style><path data-label="a > b"/>'
  const root = createProject(t, {
    "src/index.tsx":
      'import { CustomIcon } from "@react-zero-ui/icon-sprite"; export const icons = <><CustomIcon src="/art.svg"/><CustomIcon src="/empty.svg"/></>;',
    "public/art.svg": `\uFEFF<?xml version="1.0"?>
      <!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">
      <!-- <svg id="decoy"/> -->
      <svg width='24' height="24" id='original' viewBox = '0 0 24 24'
        data-label='A > "B" &amp; C' xml:lang="en">${body}</svg><!-- end -->`,
    "public/empty.svg": "<svg viewBox='0 0 1 1' />",
  })
  const result = await buildSpriteSheet(root)
  const output = fs.readFileSync(result.outputFile, "utf8")
  assert.ok(
    output.startsWith(
      '<svg xmlns="http://www.w3.org/2000/svg" aria-hidden="true" focusable="false"><defs/>'
    )
  )
  assert.ok(
    output.includes(
      `<symbol viewBox="0 0 24 24" data-label="A &gt; &quot;B&quot; &amp; C" xml:lang="en" id="${customIconId("/art.svg")}">${body}</symbol>`
    )
  )
  assert.ok(output.includes(`<symbol viewBox="0 0 1 1" id="${customIconId("/empty.svg")}"/>`))
  for (const omitted of ["<?xml", "<!DOCTYPE", "decoy", "<!-- end -->"]) {
    assert.ok(!output.includes(omitted), omitted)
  }
})

test("legacy xlink references get a namespace when the custom root omits it", async (t) => {
  const root = createProject(t, {
    "src/index.tsx":
      'import { CustomIcon } from "@react-zero-ui/icon-sprite"; export const icon = <CustomIcon src="/legacy.svg"/>;',
    "public/legacy.svg":
      '<svg><defs><path id="line" d="M0 0L4 4"/></defs><use xlink:href="#line"/></svg>',
  })
  const result = await buildSpriteSheet(root)
  const output = fs.readFileSync(result.outputFile, "utf8")
  assert.ok(output.includes('xmlns:xlink="http://www.w3.org/1999/xlink"'))
  assert.ok(output.includes('<use xlink:href="#line"/>'))
})

test("malformed custom XML fails with the source and preserves the last sprite", async (t) => {
  const cases = [
    "<!-- <svg/> -->",
    "<svg><g></svg>",
    "<svg><path/>",
    '<svg title="broken><path/></svg>',
    "<svg/><svg/>",
    "<svg><svg></svg>",
    '<svg fill="red" fill="blue"/>',
    '<svg><path d="M0 0" d="M1 1"/></svg>',
    '<svg title="&#xD800;"/>',
    "<svg><title>&#0;</title></svg>",
    "<svg><title>&#x110000;</title></svg>",
    "<svg><title>]]></title></svg>",
    "<svg><title>\u0000</title></svg>",
  ]
  await Promise.all(
    cases.map(async (markup) => {
      const root = createProject(t, {
        "src/index.tsx":
          'import { CustomIcon } from "@react-zero-ui/icon-sprite"; export const icon = <CustomIcon src="/broken.svg"/>;',
        "public/icons.svg": "previous sprite",
        "public/broken.svg": markup,
      })
      await assert.rejects(buildSpriteSheet(root), invalidSvgError, markup)
      assert.equal(fs.readFileSync(path.join(root, "public/icons.svg"), "utf8"), "previous sprite")
    })
  )
})

test("repeated and concurrent consumers stay isolated and rescan changed sources", async (t) => {
  const cwd = process.cwd()
  const first = createProject(t, {
    "zero-ui.config.js": String.raw`import fs from "node:fs";
			fs.appendFileSync(new URL("./config-loads", import.meta.url), "loaded\n");
			export default { ROOT_DIR: "app" };`,
    "app/icon.js":
      'import { Check } from "@react-zero-ui/icon-sprite"; export const icons = [Check];',
  })
  const second = createProject(t, {
    "zero-ui.config.js": 'export default { OUTPUT_DIR: "static", SPRITE_PATH: "/other.svg" };',
    "src/icon.js":
      'import { Heart } from "@react-zero-ui/icon-sprite"; export const icons = [Heart];',
  })
  const [a, b] = await Promise.all([buildSpriteSheet(first), buildSpriteSheet(second)])
  assert.deepEqual(symbolIds(a.outputFile), ["check"])
  assert.deepEqual(symbolIds(b.outputFile), ["heart"])
  assert.equal(fs.readFileSync(path.join(first, "config-loads"), "utf8"), "loaded\n")
  writeProject(first, {
    "app/icon.js":
      'import { Star } from "@react-zero-ui/icon-sprite"; export const icons = [Star];',
  })
  const repeat = await buildSpriteSheet(first)
  assert.deepEqual(symbolIds(repeat.outputFile), ["star"])
  assert.deepEqual(symbolIds(b.outputFile), ["heart"])
  assert.equal(process.cwd(), cwd)
})

test("unknown built-ins remain warnings while missing custom paths fail", async (t) => {
  const root = createProject(t, {
    "src/view.jsx": `import { UnknownIcon, Check } from "@react-zero-ui/icon-sprite";
      export const icons = <><UnknownIcon/><Check/></>;`,
  })
  const result = await buildSpriteSheet(root)
  assert.deepEqual(symbolIds(result.outputFile), ["check"])
  assert.equal(result.warnings.length, 1)
  assert.ok(result.warnings[0].includes("Missing icon: UnknownIcon"))
  const run = spawnSync(process.execPath, [cli], { cwd: root, encoding: "utf8" })
  assert.equal(run.status, 0, run.stderr)
  assert.ok(run.stderr.includes("Missing icon: UnknownIcon"))
  assert.ok(run.stdout.includes("with 1 icons"))
})

test("custom sources require regular files and reject symbolic links", async (t) => {
  const root = createProject(t, {
    "src/index.tsx":
      'import { CustomIcon } from "@react-zero-ui/icon-sprite"; export const icon = <CustomIcon src="/brand/linked.svg"/>;',
    "assets/logo.svg": svg,
    "public/icons.svg": "previous sprite",
  })
  fs.mkdirSync(path.join(root, "public/brand"), { recursive: true })
  fs.symlinkSync(path.join(root, "assets/logo.svg"), path.join(root, "public/brand/linked.svg"))
  await assert.rejects(buildSpriteSheet(root), regularSvgFileError)
  assert.equal(fs.readFileSync(path.join(root, "public/icons.svg"), "utf8"), "previous sprite")
  assert.equal(fs.readFileSync(path.join(root, "assets/logo.svg"), "utf8"), svg)
})

test("an empty source tree produces an empty sprite, not stale icons", async (t) => {
  const root = createProject(t, { "src/index.js": "", "public/icons.svg": "old output" })
  const result = await buildSpriteSheet(root)
  assert.equal(result.iconCount, 0)
  assert.deepEqual(symbolIds(result.outputFile), [])
  assert.deepEqual(result.warnings, [])
})

test("parse and SVG failures do not replace an existing output", async (t) => {
  const cases = [
    { "src/view.jsx": "export const broken = <;" },
    {
      "src/view.jsx":
        'import { Icon } from "@react-zero-ui/icon-sprite"; export const icon = <Icon name={props.name}/>;',
    },
    {
      "src/view.jsx":
        'import { CustomIcon } from "@react-zero-ui/icon-sprite"; export const icon = <CustomIcon src="/brand/broken.svg"/>;',
      "public/brand/broken.svg": "<html/>",
    },
    {
      "src/view.jsx":
        'import { CustomIcon } from "@react-zero-ui/icon-sprite"; export const icon = <CustomIcon src="/brand/missing.svg"/>;',
    },
  ]
  await Promise.all(
    cases.map(async (files) => {
      const root = createProject(t, { ...files, "public/icons.svg": "previous sprite" })
      await assert.rejects(buildSpriteSheet(root))
      assert.equal(fs.readFileSync(path.join(root, "public/icons.svg"), "utf8"), "previous sprite")
      assert.deepEqual(
        fs.readdirSync(path.join(root, "public")).filter((name) => name.endsWith(".tmp")),
        []
      )
    })
  )
})

test("write failures clean up the temporary output and preserve the existing target", async (t) => {
  const root = createProject(t, {
    "src/index.js": "",
    "public/icons.svg/keep": "existing directory",
  })
  await assert.rejects(buildSpriteSheet(root))
  assert.equal(
    fs.readFileSync(path.join(root, "public/icons.svg/keep"), "utf8"),
    "existing directory"
  )
  assert.deepEqual(fs.readdirSync(path.join(root, "public")), ["icons.svg"])
})

test("imports do not load consumer configuration or generate output", (t) => {
  const root = createProject(t, {
    "zero-ui.config.js":
      'import fs from "node:fs"; fs.writeFileSync(new URL("./loaded", import.meta.url), "unexpected"); export default {};',
  })
  const modules = [
    "../dist/command.js",
    "../dist/build.js",
    "../dist/build/resolve-build-config.js",
  ].map((relative) => new URL(relative, import.meta.url).href)
  const script = modules.map((url) => `await import(${JSON.stringify(url)});`).join("\n")
  assert.equal(
    execFileSync(process.execPath, ["--input-type=module", "--eval", script], {
      cwd: root,
      encoding: "utf8",
    }),
    ""
  )
  assert.deepEqual(fs.readdirSync(root).sort(compareText), ["package.json", "zero-ui.config.js"])
})

test("the CLI runs through a bin symlink and reports failures with a nonzero exit", (t) => {
  const root = createProject(t, {
    "src/view.jsx":
      'import { Check } from "@react-zero-ui/icon-sprite"; export const icon = <Check opacity={0.5}/>;',
  })
  const bin = path.join(root, "zero-icons")
  fs.symlinkSync(cli, bin)
  if (process.platform !== "win32") {
    fs.accessSync(cli, fs.constants.X_OK)
  }
  const invoke = () =>
    process.platform === "win32"
      ? spawnSync(process.execPath, [bin], { cwd: root, encoding: "utf8" })
      : spawnSync(bin, [], { cwd: root, encoding: "utf8" })
  const success = invoke()
  assert.equal(success.status, 0, success.stderr)
  assert.ok(success.stdout.includes("with 1 icons"))
  assert.ok(success.stderr.includes('view.jsx:1: <Check> prop "opacity"'))
  writeProject(root, { "src/view.jsx": "export const broken = <;" })
  const failure = invoke()
  assert.equal(failure.status, 1)
  assert.ok(failure.stderr.includes("zero-icons:"))
  assert.ok(failure.stderr.includes("view.jsx"))
  assert.ok(!failure.stdout.includes("Built"))
  assert.deepEqual(symbolIds(path.join(root, "public/icons.svg")), ["check"])
})
