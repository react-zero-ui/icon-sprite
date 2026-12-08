import assert from "node:assert/strict"
import { execFileSync, spawn } from "node:child_process"
import { once } from "node:events"
import fs from "node:fs/promises"
import net from "node:net"
import os from "node:os"
import path from "node:path"
import { setTimeout as delay } from "node:timers/promises"
import { fileURLToPath } from "node:url"
// biome-ignore lint/performance/noNamespaceImport: Playwright re-exports browser types through playwright-core; this Node-only harness is never bundled.
import * as playwright from "playwright"
import { PNG } from "pngjs"
import { customIconId } from "../packages/icon-sprite/src/sprite-contract.ts"

type Browser = Awaited<ReturnType<typeof playwright.chromium.launch>>
type Page = playwright.Page

const root = fileURLToPath(new URL("../", import.meta.url))
const fixturePath = path.join(root, "fixtures/next-app")
const libraryPath = path.join(root, "packages/icon-sprite")
const npm = process.platform === "win32" ? "npm.cmd" : "npm"
const env = { ...process.env, NEXT_TELEMETRY_DISABLED: "1" }
const repositoryOnlyPathPattern = /^(src|tests|scripts|node_modules)\//
const rawArchivePathPattern = /^assets\/(lucide|tabler|material-sharp)\//
const browserIconImplementationPattern = /\/icons\.svg#|icon-tabler-|lucide lucide-/
const unusedSharpImplementationPattern = /["']material-sharp-add["']/
const clientSharpGeometryPattern = /M12,7c-2\.76,0-5,2\.24-5,5|M12,3c-4\.97,0-9,4\.03-9,9/
const spriteSymbolPattern = /<symbol\b[^>]*\bid="([^"]+)"/g
const spriteReferencePattern = /<use\b[^>]*href="\/icons\.svg#([^"]+)"/g
const inlinePathPattern = /<path\b/
const arrowRightSpritePattern = /<use\b[^>]*href="\/icons\.svg#arrow-right"/
const customSources = [
  "/brand-icons/ai.svg",
  "/brand-icons/google-ads.svg",
  "/brand-icons/react-svgrepo-com.svg",
  "/brand-icons/parity-current-color.svg",
  "/brand-icons/parity-fixed.svg",
  "/brand-icons/parity-inherit.svg",
  "/brand-icons/parity-nested.svg",
] as const
const unusedCustomSource = "/brand-icons/unused-custom.svg"
const serverSpriteRoutes = ["/", "/zero-icon-sprite", "/presentation-parity"] as const
const browserNames = ["chromium", "firefox", "webkit"] as const
type BrowserName = (typeof browserNames)[number]
const browserLaunchers: Record<BrowserName, () => Promise<Browser>> = {
  chromium: () => playwright.chromium.launch({ headless: true }),
  firefox: () => playwright.firefox.launch({ headless: true }),
  webkit: () => playwright.webkit.launch({ headless: true }),
}
const presentationCases = [
  "default",
  "text-color",
  "stroke-over-color",
  "fill",
  "stroke-width",
  "line-cap",
  "line-join",
  "tabler-default",
  "accessible",
  "filled-default",
  "filled-text-color",
  "filled-fill-over-color",
  "filled-stroke",
  "filled-inherited-stroke",
  "filled-undefined-fill",
  "filled-accessible",
  "sharp-default",
  "sharp-text-color",
  "sharp-fill-over-color",
  "sharp-stroke",
  "sharp-accessible",
  "sharp-circle",
  "sharp-complex-stroke",
  "sharp-legacy",
  "sharp-ellipse",
  "tailwind-lucide",
  "tailwind-tabler-outline",
  "tailwind-tabler-filled",
  "tailwind-sharp",
  "tailwind-current-color",
  "custom-tailwind",
  "custom-tailwind-fixed",
  "custom-fixed",
  "custom-fixed-again",
  "custom-inherit",
  "custom-current-color",
  "custom-nested",
] as const

interface FixtureManifest {
  dependencies: Record<string, string>
  devDependencies: Record<string, string>
}

interface PackageLock {
  packages: Record<string, { version?: string }>
}

interface PackedPackage {
  filename: string
  files: { path: string }[]
}

interface PresentationCapture {
  screenshots: Map<string, Buffer>
  styles: Record<string, Record<string, string>>
}

function run(args: string[], cwd: string): string {
  try {
    return execFileSync(npm, args, {
      cwd,
      encoding: "utf8",
      env,
      maxBuffer: 16 * 1024 * 1024,
      timeout: 300_000,
    })
  } catch (error) {
    const stdout = error instanceof Error && "stdout" in error ? String(error.stdout ?? "") : ""
    const stderr = error instanceof Error && "stderr" in error ? String(error.stderr ?? "") : ""
    throw new Error(
      `npm ${args.join(" ")} failed:\n${stdout.slice(-12_000)}\n${stderr.slice(-12_000)}`,
      {
        cause: error,
      }
    )
  }
}

// Wait for in-flight operations before propagating failures so cleanup can safely remove their resources.
async function finishAll(tasks: Promise<void>[]): Promise<void> {
  try {
    await Promise.all(tasks)
  } catch (error) {
    await Promise.allSettled(tasks)
    throw error
  }
}

async function availablePort(): Promise<number> {
  const server = net.createServer()
  server.listen(0, "127.0.0.1")
  await once(server, "listening")
  const address = server.address()
  assert(address && typeof address === "object", "Expected a TCP address for the test server")
  const { port } = address
  await new Promise<void>((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve()))
  )
  return port
}

async function readJavaScriptTree(rootDirectory: string): Promise<string> {
  const entries = await fs.readdir(rootDirectory, { recursive: true, withFileTypes: true })
  const files = entries
    .filter((entry) => entry.isFile() && entry.name.endsWith(".js"))
    .map((entry) => path.join(entry.parentPath, entry.name))
  return (await Promise.all(files.map((file) => fs.readFile(file, "utf8")))).join("\n")
}

async function readPageJavaScript(page: Page): Promise<string> {
  const urls = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .map((entry) => entry.name)
      .filter((url) => new URL(url).pathname.endsWith(".js"))
  )
  assert(urls.length > 0, "Expected browser JavaScript resources")
  return (
    await Promise.all(
      [...new Set(urls)].map(async (url) => {
        const response = await fetch(url, { signal: AbortSignal.timeout(10_000) })
        assert(response.ok, `Could not read browser script: ${url}`)
        return response.text()
      })
    )
  ).join("\n")
}

async function verifyServerRouteBoundary(browser: Browser, base: string): Promise<void> {
  const page = await browser.newPage()
  try {
    for (const route of serverSpriteRoutes) {
      // biome-ignore lint/performance/noAwaitInLoops: Navigation and resource capture share one page.
      await page.goto(`${base}${route}`, { waitUntil: "load" })
      const javascript = await readPageJavaScript(page)
      assert.doesNotMatch(
        javascript,
        browserIconImplementationPattern,
        `${route}: Server Component icons leaked into browser JavaScript`
      )
    }
  } finally {
    await page.close()
  }
}

async function verifyClientIcons(
  browser: Browser,
  base: string,
  mode: "production" | "development"
): Promise<void> {
  const page = await browser.newPage()
  const errors: string[] = []
  page.on("pageerror", (error) => errors.push(error.message))
  try {
    await page.goto(`${base}/client-icons`, { waitUntil: "load" })
    const verify = async (dark: boolean) => {
      await page.waitForFunction(
        ({ dark: active, mode: renderingMode }) => {
          const icon = document.querySelector('[data-testid="client-sharp"]')
          if (!(icon instanceof SVGGraphicsElement)) {
            return false
          }
          const label = active ? "Dark mode" : "Light mode"
          const size = active ? "48" : "32"
          const color = active ? "rgb(0, 128, 255)" : "rgb(255, 128, 0)"
          const use = icon.querySelector("use")
          const artwork =
            renderingMode === "production"
              ? use?.getAttribute("href") ===
                `/icons.svg#material-sharp-${active ? "dark" : "light"}-mode`
              : !use && Boolean(icon.querySelector("path"))
          const box = icon.getBBox()
          return (
            artwork &&
            box.width > 0 &&
            box.height > 0 &&
            icon.getAttribute("aria-label") === label &&
            icon.getAttribute("width") === size &&
            icon.getAttribute("height") === size &&
            getComputedStyle(icon).fill === color
          )
        },
        { dark, mode }
      )
    }
    await verify(false)
    await page.getByTestId("toggle-sharp").click()
    await verify(true)
    await page.getByTestId("toggle-sharp").click()
    await verify(false)
    assert.deepEqual(errors, [], `${mode}: client icon page reported runtime errors`)
  } finally {
    await page.close()
  }
}

async function capturePresentation(
  browserInstance: Browser,
  base: string,
  mode: "production" | "development"
): Promise<PresentationCapture> {
  const context = await browserInstance.newContext({
    colorScheme: "light",
    deviceScaleFactor: 1,
    reducedMotion: "reduce",
    viewport: { height: 720, width: 900 },
  })
  const page = await context.newPage()
  try {
    await page.goto(`${base}/presentation-parity`, { waitUntil: "load" })
    await page.getByTestId("default").waitFor()
    await page.waitForFunction(
      ({ testIds, mode: renderingMode }) =>
        testIds.every((testId) => {
          const element = document.querySelector(`[data-testid="${testId}"]`)
          if (!(element instanceof SVGGraphicsElement)) {
            return false
          }
          // Wait for the actual custom payload, even when a usable sprite fallback exists.
          if (
            renderingMode === "development" &&
            testId.startsWith("custom-") &&
            !element.querySelector("svg")
          ) {
            return false
          }
          const box = element.getBBox()
          return box.width > 0 && box.height > 0
        }),
      { testIds: presentationCases, mode }
    )

    const captureCase = async (testId: (typeof presentationCases)[number]) => {
      const icon = page.getByTestId(testId)
      assert.equal(
        await icon.getAttribute("aria-hidden"),
        testId === "accessible" || testId.endsWith("-accessible") ? "false" : "true"
      )
      if (testId === "filled-accessible" || testId === "sharp-accessible") {
        assert.equal(await icon.getAttribute("role"), "img")
        assert.equal(await icon.getAttribute("aria-label"), "Favorite")
      }
      if (
        (testId.startsWith("filled-") || testId.startsWith("sharp-")) &&
        testId !== "filled-stroke" &&
        testId !== "sharp-stroke" &&
        testId !== "sharp-complex-stroke"
      ) {
        const strokeAttributes = await icon.evaluate((element) =>
          ["stroke", "stroke-width", "stroke-linecap", "stroke-linejoin"].map((attribute) =>
            element.getAttribute(attribute)
          )
        )
        assert.deepEqual(
          strokeAttributes,
          [null, null, null, null],
          `${testId}: omitted source stroke attributes must remain absent on the outer SVG`
        )
      }
      if (testId === "filled-undefined-fill") {
        assert.equal(await icon.getAttribute("fill"), null)
      }
      if (
        (testId === "sharp-stroke" || testId === "sharp-complex-stroke") &&
        mode === "development"
      ) {
        const canvasStrokes = await icon
          .locator('[fill="none"]')
          .evaluateAll((paths) => paths.map((element) => getComputedStyle(element).stroke))
        assert(canvasStrokes.length > 0, "Expected transparent Sharp canvas geometry")
        assert(
          canvasStrokes.every((stroke) => stroke === "none"),
          "Sharp canvas must stay invisible"
        )
        const artworkStrokes = await icon
          .locator('path:not([fill="none"]), polygon:not([fill="none"]), rect:not([fill="none"])')
          .evaluateAll((paths) => paths.map((element) => getComputedStyle(element).stroke))
        assert(
          artworkStrokes.includes("rgb(0, 0, 255)"),
          "Sharp artwork must inherit the caller stroke"
        )
      }
      if (mode === "development") {
        const shapes: Partial<Record<(typeof presentationCases)[number], string>> = {
          "sharp-circle": "circle",
          "sharp-complex-stroke": "g polygon",
          "sharp-legacy": "g path",
          "sharp-ellipse": "ellipse",
        }
        const shape = shapes[testId]
        if (shape) {
          assert((await icon.locator(shape).count()) > 0, `${testId}: expected ${shape} geometry`)
        }
      }
      const useCount = await icon.locator("use").count()
      assert.equal(
        useCount > 0,
        mode === "production",
        `${testId}: expected ${mode} icon structure`
      )
      const styles = await icon.evaluate((element) => {
        const style = getComputedStyle(element)
        return {
          color: style.color,
          fill: style.fill,
          stroke: style.stroke,
          strokeLinecap: style.strokeLinecap,
          strokeLinejoin: style.strokeLinejoin,
          strokeWidth: style.strokeWidth,
        }
      })
      const screenshot = await icon.screenshot({ animations: "disabled" })
      return { screenshot, styles, testId }
    }
    const captures: Array<{
      screenshot: Buffer
      styles: Record<string, string>
      testId: (typeof presentationCases)[number]
    }> = []
    for (const testId of presentationCases) {
      // biome-ignore lint/performance/noAwaitInLoops: Screenshots share one page and are intentionally serialized for deterministic capture.
      captures.push(await captureCase(testId))
    }
    return {
      screenshots: new Map(captures.map(({ screenshot, testId }) => [testId, screenshot])),
      styles: Object.fromEntries(captures.map(({ styles, testId }) => [testId, styles])),
    }
  } finally {
    await context.close()
  }
}

function assertExpectedPresentation(capture: PresentationCapture): void {
  assert.equal(capture.styles.default.fill, "none")
  assert.equal(capture.styles.default.stroke, capture.styles.default.color)
  assert.equal(capture.styles.default.strokeWidth, "2px")
  assert.equal(capture.styles.default.strokeLinecap, "round")
  assert.equal(capture.styles.default.strokeLinejoin, "round")
  assert.equal(capture.styles["text-color"].stroke, capture.styles["text-color"].color)
  assert.notEqual(capture.styles["text-color"].color, capture.styles.default.color)
  assert.equal(capture.styles["stroke-over-color"].color, "rgb(0, 0, 255)")
  assert.equal(capture.styles["stroke-over-color"].stroke, "rgb(255, 0, 0)")
  assert.equal(capture.styles.fill.fill, "rgb(255, 0, 0)")
  assert.equal(capture.styles.fill.stroke, "rgb(0, 0, 255)")
  assert.equal(capture.styles["stroke-width"].strokeWidth, "4px")
  assert.equal(capture.styles["line-cap"].strokeLinecap, "square")
  assert.equal(capture.styles["line-join"].strokeLinejoin, "bevel")
  assert.equal(capture.styles["tabler-default"].strokeWidth, "2px")
  assert.equal(capture.styles["filled-default"].fill, capture.styles["filled-default"].color)
  assert.equal(capture.styles["filled-default"].stroke, "none")
  assert.equal(capture.styles["filled-default"].strokeWidth, "1px")
  assert.equal(capture.styles["filled-default"].strokeLinecap, "butt")
  assert.equal(capture.styles["filled-default"].strokeLinejoin, "miter")
  assert.equal(capture.styles["filled-text-color"].fill, capture.styles["filled-text-color"].color)
  assert.equal(capture.styles["filled-text-color"].color, capture.styles["text-color"].color)
  assert.notEqual(capture.styles["filled-text-color"].color, "rgb(255, 128, 0)")
  assert.equal(capture.styles["filled-fill-over-color"].color, "rgb(0, 0, 255)")
  assert.equal(capture.styles["filled-fill-over-color"].fill, "rgb(255, 0, 0)")
  assert.equal(capture.styles["filled-stroke"].fill, capture.styles["filled-stroke"].color)
  assert.equal(capture.styles["filled-stroke"].stroke, "rgb(0, 0, 255)")
  assert.equal(capture.styles["filled-stroke"].strokeWidth, "4px")
  assert.equal(capture.styles["filled-stroke"].strokeLinecap, "square")
  assert.equal(capture.styles["filled-stroke"].strokeLinejoin, "bevel")
  assert.equal(
    capture.styles["filled-inherited-stroke"].fill,
    capture.styles["filled-inherited-stroke"].color
  )
  assert.equal(capture.styles["filled-inherited-stroke"].stroke, "rgb(0, 128, 0)")
  assert.equal(capture.styles["filled-inherited-stroke"].strokeWidth, "3px")
  assert.equal(capture.styles["filled-inherited-stroke"].strokeLinecap, "square")
  assert.equal(capture.styles["filled-inherited-stroke"].strokeLinejoin, "bevel")
  assert.equal(capture.styles["filled-undefined-fill"].color, "rgb(0, 0, 255)")
  assert.equal(capture.styles["filled-undefined-fill"].fill, "rgb(255, 0, 0)")
  assert.equal(capture.styles["sharp-default"].fill, capture.styles["sharp-default"].color)
  assert.equal(capture.styles["sharp-default"].stroke, "none")
  assert.equal(capture.styles["sharp-default"].strokeWidth, "1px")
  assert.equal(capture.styles["sharp-default"].strokeLinecap, "butt")
  assert.equal(capture.styles["sharp-default"].strokeLinejoin, "miter")
  assert.equal(capture.styles["sharp-text-color"].fill, capture.styles["sharp-text-color"].color)
  assert.equal(capture.styles["sharp-text-color"].color, capture.styles["text-color"].color)
  assert.notEqual(capture.styles["sharp-text-color"].color, "rgb(255, 128, 0)")
  assert.equal(capture.styles["sharp-fill-over-color"].color, "rgb(0, 0, 255)")
  assert.equal(capture.styles["sharp-fill-over-color"].fill, "rgb(255, 0, 0)")
  assert.equal(capture.styles["sharp-stroke"].fill, capture.styles["sharp-stroke"].color)
  assert.equal(capture.styles["sharp-stroke"].stroke, "rgb(0, 0, 255)")
  assert.equal(capture.styles["sharp-stroke"].strokeWidth, "4px")
  assert.equal(capture.styles["sharp-stroke"].strokeLinecap, "square")
  assert.equal(capture.styles["sharp-stroke"].strokeLinejoin, "bevel")
  for (const testId of [
    "tailwind-lucide",
    "tailwind-tabler-outline",
    "tailwind-tabler-filled",
    "tailwind-sharp",
    "custom-tailwind",
    "custom-tailwind-fixed",
  ]) {
    assert.equal(capture.styles[testId].fill, "rgb(255, 0, 0)", `${testId}: Tailwind fill`)
    assert.equal(capture.styles[testId].stroke, "rgb(0, 0, 255)", `${testId}: Tailwind stroke`)
    assert.equal(capture.styles[testId].strokeWidth, "3px", `${testId}: Tailwind stroke width`)
  }
  const currentColor = capture.styles["tailwind-current-color"]
  assert.equal(currentColor.color, "rgb(0, 255, 0)")
  assert.equal(currentColor.fill, currentColor.color)
  assert.equal(currentColor.stroke, currentColor.color)
  assert.equal(currentColor.strokeWidth, "4px")
  assert.equal(capture.styles["custom-inherit"].fill, "rgb(255, 0, 0)")
  assert.equal(capture.styles["custom-current-color"].color, "rgb(0, 0, 255)")
  assert.deepEqual(
    capture.screenshots.get("custom-fixed"),
    capture.screenshots.get("custom-fixed-again"),
    "Authored fixed paint must remain unchanged by caller color/fill/stroke props"
  )
  const fixed = capture.screenshots.get("custom-fixed")
  const tailwindFixed = capture.screenshots.get("custom-tailwind-fixed")
  assert(fixed && tailwindFixed, "Missing fixed-paint custom screenshots")
  assert(
    screenshotsMatch(fixed, tailwindFixed),
    "Tailwind utilities must preserve authored fixed paint"
  )
}

// PNG encoders and SVG rasterizers can round the same edge to adjacent color levels.
// Compare decoded pixels and keep geometry, dimensions, and computed styles strict.
function screenshotsMatch(left: Buffer, right: Buffer): boolean {
  if (left.equals(right)) {
    return true
  }
  const a = PNG.sync.read(left)
  const b = PNG.sync.read(right)
  return (
    a.width === b.width &&
    a.height === b.height &&
    a.data.every((channel, index) => Math.abs(channel - b.data[index]) <= 2)
  )
}

async function assertPresentationParity(
  browserName: BrowserName,
  production: PresentationCapture,
  development: PresentationCapture
): Promise<void> {
  assertExpectedPresentation(production)
  assertExpectedPresentation(development)
  assert.deepEqual(
    production.styles,
    development.styles,
    `${browserName}: computed presentation styles differ between production and development`
  )
  const failureDirectory = path.join(root, "test-results/presentation-parity", browserName)
  await fs.rm(failureDirectory, { force: true, recursive: true })
  const mismatch = presentationCases.find((testId) => {
    const productionScreenshot = production.screenshots.get(testId)
    const developmentScreenshot = development.screenshots.get(testId)
    assert(productionScreenshot && developmentScreenshot, `Missing screenshot for ${testId}`)
    return !screenshotsMatch(productionScreenshot, developmentScreenshot)
  })
  if (!mismatch) {
    return
  }
  const productionScreenshot = production.screenshots.get(mismatch)
  const developmentScreenshot = development.screenshots.get(mismatch)
  assert(productionScreenshot && developmentScreenshot, `Missing screenshot for ${mismatch}`)
  await fs.mkdir(failureDirectory, { recursive: true })
  await Promise.all([
    fs.writeFile(path.join(failureDirectory, `${mismatch}-production.png`), productionScreenshot),
    fs.writeFile(path.join(failureDirectory, `${mismatch}-development.png`), developmentScreenshot),
  ])
  assert.fail(
    `${browserName} ${mismatch}: rendering differs between production and development; screenshots written to test-results/presentation-parity/${browserName}`
  )
}

// Each server owns its process group and cleanup, including failed assertions.
async function verifyServer(
  projectDir: string,
  mode: "start" | "dev",
  verify: (base: string) => Promise<void>
): Promise<void> {
  const port = await availablePort()
  const nextCli = path.join(projectDir, "node_modules/next/dist/bin/next")
  const child = spawn(
    process.execPath,
    [nextCli, mode, "--hostname", "127.0.0.1", "--port", String(port)],
    {
      cwd: projectDir,
      detached: process.platform !== "win32",
      env: { ...env, NODE_ENV: mode === "start" ? "production" : "development" },
      stdio: ["ignore", "pipe", "pipe"],
    }
  )
  let output = ""
  let processError: Error | undefined
  const append = (chunk: Buffer) => {
    output = (output + chunk).slice(-24_000)
  }
  child.stdout.on("data", append)
  child.stderr.on("data", append)
  child.on("error", (error) => {
    processError = error
  })
  const base = `http://127.0.0.1:${port}`

  try {
    const deadline = Date.now() + 180_000
    let ready = false
    while (Date.now() < deadline) {
      if (processError || child.exitCode !== null) {
        throw new Error(`Next ${mode} exited before readiness.\n${output}`, { cause: processError })
      }
      try {
        // biome-ignore lint/performance/noAwaitInLoops: Readiness probes must finish before the retry delay and next attempt.
        const response = await fetch(base, { signal: AbortSignal.timeout(5_000) })
        if (response.ok) {
          ready = true
          break
        }
      } catch {
        // Connection failures are expected while Next compiles and starts.
      }
      await delay(250)
    }
    assert(ready, `Next ${mode} did not become ready.\n${output}`)
    await verify(base)
  } finally {
    const pid = child.pid
    if (child.exitCode === null && pid) {
      const signal = (value: NodeJS.Signals) => {
        try {
          if (process.platform === "win32") {
            child.kill(value)
          } else {
            process.kill(-pid, value)
          }
        } catch (error) {
          if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) {
            throw error
          }
        }
      }
      const exited = once(child, "exit")
      const killTimer = setTimeout(() => signal("SIGKILL"), 5_000)
      signal("SIGTERM")
      try {
        await exited
      } finally {
        clearTimeout(killTimer)
      }
    }
  }
}

const directory = await fs.mkdtemp(path.join(os.tmpdir(), "zero-icon-integration-"))
const browsers = new Map<BrowserName, Browser>()
try {
  const fixture: FixtureManifest = JSON.parse(
    await fs.readFile(path.join(fixturePath, "package.json"), "utf8")
  )
  const lock: PackageLock = JSON.parse(
    await fs.readFile(path.join(root, "package-lock.json"), "utf8")
  )
  const packOutput: PackedPackage[] | Record<string, PackedPackage> = JSON.parse(
    run(["pack", "--json", "--ignore-scripts", "--pack-destination", directory], libraryPath)
  )
  // npm 12 keys pack results by package name; npm 11 returns an array.
  const [packed] = Object.values(packOutput)
  const packedPaths = packed.files.map((file) => file.path)
  for (const required of [
    "dist/index.js",
    "dist/index.d.ts",
    "dist/LICENSE",
    "dist/build.js",
    "dist/react/icon.js",
    "dist/build/build-sprite-sheet.js",
    "dist/build/packaged-icons.js",
    "dist/command.js",
    "dist/icon-assets.json",
    "assets/catalog.json",
    "assets/licenses/lucide.txt",
    "assets/licenses/material-sharp.txt",
    "assets/licenses/tabler.txt",
  ]) {
    assert(packedPaths.includes(required), `Packed package is missing ${required}`)
  }
  assert(
    !packedPaths.some((file) => repositoryOnlyPathPattern.test(file)),
    "Package contains repository-only files"
  )
  assert(
    !packedPaths.some((file) => rawArchivePathPattern.test(file)),
    "Package contains raw canonical SVG archives instead of the derived asset bundle"
  )

  await finishAll(
    [
      "app",
      "public",
      "next.config.ts",
      "postcss.config.mjs",
      "zero-ui.config.ts",
      "tsconfig.json",
    ].map((entry) =>
      fs.cp(path.join(fixturePath, entry), path.join(directory, entry), {
        filter: (source) => source !== path.join(fixturePath, "public/icons.svg"),
        recursive: true,
      })
    )
  )
  const dependencies: Record<string, string> = {}
  for (const name of Object.keys({ ...fixture.dependencies, ...fixture.devDependencies })) {
    if (name === "@react-zero-ui/icon-sprite") {
      continue
    }
    const entry =
      lock.packages[`fixtures/next-app/node_modules/${name}`] ??
      lock.packages[`node_modules/${name}`]
    assert(entry?.version, `No locked fixture dependency: ${name}`)
    dependencies[name] = entry.version
  }
  dependencies["@react-zero-ui/icon-sprite"] = `file:./${packed.filename}`
  await fs.writeFile(
    path.join(directory, "package.json"),
    JSON.stringify(
      {
        dependencies,
        name: "icon-sprite-package-test",
        private: true,
        scripts: { build: "next build" },
        type: "module",
      },
      null,
      2
    )
  )

  console.log("Installing the packed library in an isolated Next fixture...")
  run(["install", "--no-audit", "--no-fund"], directory)
  console.log("Building the production fixture and sprite...")
  run(["run", "build"], directory)
  const browserJavaScript = await readJavaScriptTree(path.join(directory, ".next/static/chunks"))
  assert(browserJavaScript.includes("material-sharp-light-mode"), "Missing light mode client icon")
  assert(browserJavaScript.includes("material-sharp-dark-mode"), "Missing dark mode client icon")
  assert.doesNotMatch(
    browserJavaScript,
    unusedSharpImplementationPattern,
    "Unused Sharp icon leaked into client JavaScript"
  )
  assert.doesNotMatch(
    browserJavaScript,
    clientSharpGeometryPattern,
    "Development Sharp geometry leaked into production client JavaScript"
  )
  assert.equal(
    (
      await fs.lstat(path.join(directory, "node_modules/@react-zero-ui/icon-sprite"))
    ).isSymbolicLink(),
    false,
    "Fixture unexpectedly uses a workspace symlink"
  )
  const installedManifest = JSON.parse(
    await fs.readFile(
      path.join(directory, "node_modules/@react-zero-ui/icon-sprite/package.json"),
      "utf8"
    )
  )
  assert.equal(
    installedManifest.dependencies?.["@react-zero-ui/icon-library"],
    undefined,
    "Published package unexpectedly depends on the private icon-library workspace"
  )
  for (const name of ["lucide-react", "lucide-static", "@tabler/icons", "@tabler/icons-react"]) {
    assert.equal(
      installedManifest.dependencies?.[name],
      undefined,
      `Unexpected consumer dependency: ${name}`
    )
  }
  const runtimeDependencyNames = Object.keys({
    ...installedManifest.dependencies,
    ...installedManifest.optionalDependencies,
    ...installedManifest.peerDependencies,
  })
  assert.deepEqual(
    runtimeDependencyNames.filter((name) => name.startsWith("@mui/")),
    [],
    "Published package unexpectedly depends on MUI"
  )

  for (const browserName of browserNames) {
    // biome-ignore lint/performance/noAwaitInLoops: Browser engines are launched serially to keep integration memory use predictable.
    browsers.set(browserName, await browserLaunchers[browserName]())
  }
  const productionPresentations = new Map<BrowserName, PresentationCapture>()
  await verifyServer(directory, "start", async (base) => {
    const spriteResponse = await fetch(`${base}/icons.svg`, { signal: AbortSignal.timeout(10_000) })
    assert.equal(spriteResponse.status, 200)
    const sprite = await spriteResponse.text()
    const symbols = new Set([...sprite.matchAll(spriteSymbolPattern)].map((match) => match[1]))
    await finishAll(
      [...serverSpriteRoutes, "/client-icons"].map(async (route) => {
        const response = await fetch(`${base}${route}`, { signal: AbortSignal.timeout(30_000) })
        assert.equal(response.status, 200)
        const html = await response.text()
        const ids = [...html.matchAll(spriteReferencePattern)].map((match) => match[1])
        assert(ids.length > 0, `${route} has no production sprite references`)
        assert.doesNotMatch(
          html,
          inlinePathPattern,
          `${route} rendered inline icon paths instead of compact production sprite references`
        )
        for (const id of ids) {
          assert(symbols.has(id), `Missing sprite symbol: ${id}`)
        }
      })
    )
    for (const id of [
      "arrow-right",
      "material-sharp-arrow-forward",
      "material-sharp-favorite",
      "material-sharp-home",
      "material-sharp-accessible",
      "material-sharp-add-chart",
      "material-sharp-addchart",
      "material-sharp-join-full",
      "material-sharp-light-mode",
      "material-sharp-dark-mode",
      "tabler-accessible",
      "tabler-filled-heart",
      "tabler-filled-star",
      ...customSources.map(customIconId),
    ]) {
      assert(symbols.has(id), `Missing required fixture symbol: ${id}`)
    }
    const unusedCustomResponse = await fetch(`${base}${unusedCustomSource}`, {
      signal: AbortSignal.timeout(10_000),
    })
    assert.equal(unusedCustomResponse.status, 200, "Unused custom SVG must exist in public/")
    assert(
      !symbols.has(customIconId(unusedCustomSource)),
      "Sprite includes an unreferenced custom SVG"
    )
    assert(!symbols.has("tabler-filled-moon"), "Sprite includes the unused filled moon icon")
    assert(!symbols.has("material-sharp-add"), "Sprite includes the unused Sharp add icon")
    const chromium = browsers.get("chromium")
    assert(chromium, "Missing Chromium browser")
    await verifyServerRouteBoundary(chromium, base)
    const comparison = await fetch(`${base}/lucid-react`, { signal: AbortSignal.timeout(30_000) })
    assert.equal(comparison.status, 200)
    assert.match(await comparison.text(), inlinePathPattern)
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)
      assert(browser, `Missing ${browserName} browser`)
      // biome-ignore lint/performance/noAwaitInLoops: Captures are serialized across engines to avoid concurrent screenshot variance and excess memory.
      const presentation = await capturePresentation(browser, base, "production")
      productionPresentations.set(browserName, presentation)
      await verifyClientIcons(browser, base, "production")
    }
  })
  await verifyServer(directory, "dev", async (base) => {
    const response = await fetch(base, { signal: AbortSignal.timeout(30_000) })
    const html = await response.text()
    assert.equal(response.status, 200)
    assert.match(html, inlinePathPattern, "Development icons should render inline SVG paths")
    assert.doesNotMatch(
      html,
      arrowRightSpritePattern,
      "Development ArrowRight unexpectedly uses the production sprite"
    )
    for (const browserName of browserNames) {
      const browser = browsers.get(browserName)
      const productionPresentation = productionPresentations.get(browserName)
      assert(browser, `Missing ${browserName} browser`)
      assert(productionPresentation, `${browserName}: production presentation capture did not run`)
      // biome-ignore lint/performance/noAwaitInLoops: Captures are serialized across engines to avoid concurrent screenshot variance and excess memory.
      const developmentPresentation = await capturePresentation(browser, base, "development")
      await assertPresentationParity(browserName, productionPresentation, developmentPresentation)
      await verifyClientIcons(browser, base, "development")
    }
  })
  console.log(
    "Passed: package contents, isolated install, production build, served sprite symbols, client hydration, server/client bundle isolation, and Chromium/Firefox/WebKit presentation parity."
  )
} finally {
  await Promise.all([...browsers.values()].map((browser) => browser.close()))
  await fs.rm(directory, { force: true, recursive: true })
}
