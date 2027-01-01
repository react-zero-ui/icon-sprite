import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { serializeSymbol } from "../dist/build/serialize-symbol.js"

const mapping = JSON.parse(readFileSync(new URL("../assets/catalog.json", import.meta.url), "utf8"))
const assets = JSON.parse(
  readFileSync(new URL("../dist/icon-assets.json", import.meta.url), "utf8")
)
const rootPattern = /<svg\b([^>]*)>/
const viewBoxPattern = /viewBox="[^"]+"/
const rootAttributePattern = /([\w:-]+)="([^"]*)"/g
const presentationAttributes = {
  fill: "fill",
  stroke: "stroke",
  strokeWidth: "stroke-width",
  strokeLinecap: "stroke-linecap",
  strokeLinejoin: "stroke-linejoin",
}

test("every packaged SVG becomes a symbol with its original viewport and inherited paint", () => {
  for (const [source, markup] of Object.entries(assets)) {
    const viewBox = markup.match(rootPattern)[1].match(viewBoxPattern)?.[0]
    assert.ok(viewBox, source)
    const symbol = serializeSymbol({ id: "probe", markup, presentation: "inherit", source })
    const start = symbol.slice(0, symbol.indexOf(">"))
    assert.ok(start.startsWith('<symbol id="probe"'), source)
    assert.ok(start.includes(viewBox), source)
    for (const name of Object.values(presentationAttributes)) {
      assert.ok(start.includes(` ${name}="inherit"`), `${source}: ${name}`)
    }
    assert.ok(symbol.endsWith("</symbol>"), source)
  }
})

test("every public icon renders the catalog's production symbol", async (t) => {
  const previousEnvironment = process.env.NODE_ENV
  t.after(() => {
    if (previousEnvironment === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = previousEnvironment
    }
  })
  process.env.NODE_ENV = "production"
  const api = await import("../dist/index.js")
  assert.ok(Object.keys(mapping).length > 0)
  for (const [name, { spriteId, pack, svgFile }] of Object.entries(mapping)) {
    const element = api[name]({ size: 0 })
    assert.equal(element.type, "svg", name)
    assert.equal(element.props.children.props.href, `/icons.svg#${spriteId}`, name)
    assert.equal(element.props.width, 0, name)
    const sourceRoot = assets[`${pack}/${svgFile}`].match(rootPattern)[1]
    const attributes = Object.fromEntries(
      [...sourceRoot.matchAll(rootAttributePattern)].map(([, key, value]) => [key, value])
    )
    if (pack === "material-sharp") {
      assert.equal(attributes.fill, "currentColor", name)
    }
    for (const [prop, attribute] of Object.entries(presentationAttributes)) {
      assert.equal(
        element.props[prop],
        attributes[attribute],
        `${name}: ${prop} follows its source SVG`
      )
    }
  }
})

test("compiled React icon wrappers preserve production props and development dimensions", async (t) => {
  const previousEnvironment = process.env.NODE_ENV
  t.after(() => {
    if (previousEnvironment === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = previousEnvironment
    }
  })
  const names = ["ArrowDownAZ", "IconAB2", "IconHeartFilled", "IconStarFilled", "SharpArrowForward"]
  const modules = await Promise.all(names.map((name) => import(`../dist/icons/${name}.js`)))
  for (const [index, name] of names.entries()) {
    const Icon = modules[index][name]
    const onClick = t.mock.fn()
    const props = { size: 32, width: 40, height: 0, "aria-label": "example", onClick }
    process.env.NODE_ENV = "production"
    const production = Icon(props)
    assert.equal(production.type, "svg")
    assert.equal(production.props.width, 40)
    assert.equal(production.props.height, 0)
    assert.equal(production.props["aria-label"], "example")
    assert.equal(production.props.onClick, onClick)
    assert.equal(
      production.props.strokeWidth,
      name.endsWith("Filled") || name.startsWith("Sharp") ? undefined : "2"
    )
    assert.equal(production.props.children.props.href, `/icons.svg#${mapping[name].spriteId}`)
    assert.equal(Icon({ strokeWidth: 4 }).props.strokeWidth, 4)
    for (const environment of ["development", "test"]) {
      process.env.NODE_ENV = environment
      const element = Icon(props)
      assert.notEqual(element.type, "svg")
      assert.deepEqual(element.props, props)
      const defaultElement = Icon({ width: null, height: undefined })
      const defaultSvg = defaultElement.type(defaultElement.props)
      assert.equal(defaultSvg.props.width, 24)
      assert.equal(defaultSvg.props.height, 24)
      const zeroElement = Icon({ size: 0 })
      const zeroSvg = zeroElement.type(zeroElement.props)
      assert.equal(zeroSvg.props.width, 0)
      assert.equal(zeroSvg.props.height, 0)
    }
  }
})

test("compiled local development SVGs retain geometry and dimension overrides", async (t) => {
  const previousEnvironment = process.env.NODE_ENV
  t.after(() => {
    if (previousEnvironment === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = previousEnvironment
    }
  })
  process.env.NODE_ENV = "development"
  const { ArrowDown01 } = await import("../dist/icons/ArrowDown01.js")
  const wrapper = ArrowDown01({ size: 32, width: 40, strokeWidth: 3, "aria-label": "Sort" })
  const element = wrapper.type(wrapper.props)
  assert.equal(element.type, "svg")
  assert.equal(element.props.width, 40)
  assert.equal(element.props.height, 32)
  assert.equal(element.props.strokeWidth, 3)
  assert.equal(element.props.strokeLinecap, "round")
  assert.equal(element.props.className, undefined)
  const classSvg = ArrowDown01({ className: "example-icon" })
  assert.equal(classSvg.type(classSvg.props).props.className, "example-icon")
  assert.equal(element.props.viewBox, "0 0 24 24")
  assert.equal(element.props["aria-label"], "Sort")
  assert.equal(element.props.children[0].type, "path")
  assert.equal(element.props.children[0].props.d, "m3 16 4 4 4-4")
  const defaultSvg = ArrowDown01({})
  assert.equal(defaultSvg.type(defaultSvg.props).props.width, 24)
  const zeroSvg = ArrowDown01({ size: 0 })
  assert.equal(zeroSvg.type(zeroSvg.props).props.height, 0)
})

test("built-in presentation props match between development and production", async (t) => {
  const previousEnvironment = process.env.NODE_ENV
  t.after(() => {
    if (previousEnvironment === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = previousEnvironment
    }
  })
  const names = ["ArrowDownAZ", "IconAB2", "IconHeartFilled", "IconStarFilled", "SharpArrowForward"]
  const modules = await Promise.all(names.map((name) => import(`../dist/icons/${name}.js`)))
  const cases = [
    {},
    {
      color: "blue",
      fill: "red",
      stroke: "green",
      strokeWidth: 4,
      strokeLinecap: "square",
      strokeLinejoin: "bevel",
    },
    {
      fill: null,
      stroke: undefined,
      strokeWidth: undefined,
      strokeLinecap: undefined,
      strokeLinejoin: undefined,
    },
    { color: "blue", stroke: "red" },
    { fill: undefined, stroke: null },
  ]
  const props = ["color", "fill", "stroke", "strokeWidth", "strokeLinecap", "strokeLinejoin"]
  for (const [index, name] of names.entries()) {
    const Icon = modules[index][name]
    for (const iconProps of cases) {
      process.env.NODE_ENV = "development"
      const wrapper = Icon(iconProps)
      const development = wrapper.type(wrapper.props)
      process.env.NODE_ENV = "production"
      const production = Icon(iconProps)
      for (const prop of props) {
        assert.equal(production.props[prop], development.props[prop], `${name} ${prop}`)
      }
    }
  }
})

test("filled development geometry preserves transparent child paint and caller accessibility", async (t) => {
  const previous = process.env.NODE_ENV
  t.after(() => {
    if (previous === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = previous
    }
  })
  const { IconHeartFilled } = await import("../dist/icons/IconHeartFilled.js")
  const props = {
    "aria-hidden": false,
    "aria-label": "Favorite",
    role: "img",
    className: "text-red-500",
  }
  process.env.NODE_ENV = "development"
  const wrapper = IconHeartFilled(props)
  const development = wrapper.type(wrapper.props)
  assert.equal(development.props.fill, "currentColor")
  assert.equal(development.props.children[0].props.fill, "none")
  assert.equal(development.props.children[0].props.stroke, "none")
  process.env.NODE_ENV = "production"
  const production = IconHeartFilled(props)
  assert.equal(production.props.fill, "currentColor")
  assert.equal(production.props.children.props.href, "/icons.svg#tabler-filled-heart")
  for (const [prop, value] of Object.entries(props)) {
    assert.equal(development.props[prop], value)
    assert.equal(production.props[prop], value)
  }
  assert.equal(IconHeartFilled({}).props["aria-hidden"], "true")
})

test("Sharp wrappers keep filled defaults, canvas paint, and explicit caller props", async (t) => {
  const previous = process.env.NODE_ENV
  t.after(() => {
    if (previous === undefined) {
      delete process.env.NODE_ENV
    } else {
      process.env.NODE_ENV = previous
    }
  })
  const { SharpArrowForward, SharpFavorite, SharpHome } = await import("../dist/index.js")
  const icons = {
    "material-sharp-arrow-forward": SharpArrowForward,
    "material-sharp-favorite": SharpFavorite,
    "material-sharp-home": SharpHome,
  }
  // The unused candidate in the sprite tests must be a real packaged icon.
  assert.equal(mapping.SharpAdd?.spriteId, "material-sharp-add")
  const props = Object.freeze({
    "aria-hidden": false,
    "aria-label": "Example",
    className: "text-red-500",
    color: "blue",
    fill: "red",
    role: "img",
    stroke: "green",
    strokeWidth: 4,
  })
  for (const [id, Icon] of Object.entries(icons)) {
    for (const environment of ["development", "production"]) {
      process.env.NODE_ENV = environment
      const wrapper = Icon({})
      const defaults = wrapper.type === "svg" ? wrapper : wrapper.type(wrapper.props)
      assert.equal(defaults.props.fill, "currentColor", id)
      assert.equal(defaults.props["aria-hidden"], "true", id)
      for (const prop of ["stroke", "strokeWidth", "strokeLinecap", "strokeLinejoin"]) {
        assert.equal(Object.hasOwn(defaults.props, prop), false, `${id}: ${prop}`)
      }
      const overridden = Icon(props)
      const svg = overridden.type === "svg" ? overridden : overridden.type(overridden.props)
      for (const [prop, value] of Object.entries(props)) {
        assert.equal(svg.props[prop], value, `${id}: ${prop}`)
      }
      if (environment === "production") {
        assert.equal(svg.props.children.props.href, `/icons.svg#${id}`)
      }
    }
  }
  process.env.NODE_ENV = "development"
  const wrapper = SharpArrowForward(props)
  const development = wrapper.type(wrapper.props)
  const canvasPaths = development.props.children.filter(
    (child) => child.type === "path" && child.props.fill === "none"
  )
  assert.ok(canvasPaths.length > 0)
  assert.ok(canvasPaths.every((canvas) => canvas.props.stroke === "none"))
})

test("renamed Tabler icons retain published export names and sprite IDs", async () => {
  const expected = {
    IconBrandAdobeAfterEffect: "tabler-brand-adobe-after-effect",
    IconBrandKakoTalk: "tabler-brand-kako-talk",
    IconCurrencyRubel: "tabler-currency-rubel",
    IconGenderTrasvesti: "tabler-gender-trasvesti",
    IconIkosaedr: "tabler-ikosaedr",
    IconMoodConfuzed: "tabler-mood-confuzed",
    IconPhysotherapist: "tabler-physotherapist",
    IconSportBillard: "tabler-sport-billard",
  }
  const entries = Object.entries(expected)
  const modules = await Promise.all(entries.map(([name]) => import(`../dist/icons/${name}.js`)))
  for (const [index, [name, id]] of entries.entries()) {
    assert.equal(mapping[name]?.spriteId, id)
    assert.equal(typeof modules[index][name], "function")
  }
})
