# Decision Log

This log preserves reasons for decisions. Linked topic pages own current behavior.

## 2026-12-31 — Own SVG symbol serialization

The published CLI pulled in a pinned Cheerio tree through svgstore. Consumers installed its vulnerable transitive dependencies even when using only React. Custom SVGs already required separate handling to preserve nested viewports. A shared [symbol serializer](pages/build-system/sprite-output.md#serialization-and-failure-contract) keeps that policy local and preserves the packaged SVG format used by catalog checks.

## 2026-11-09: Select custom SVGs by static public URLs

`CustomIcon` now uses a root-relative `src` under the application's `public/` tree. Source scanning selects only referenced SVGs, allowing nested asset paths without a custom-directory setting and keeping unused assets out of production. The browser and generator derive symbol IDs through one `customIconId(src)` contract. Dynamic and imported URLs remain outside build-time discovery. [Custom icons](pages/react/custom-icons.md) and [source scanning](pages/build-system/source-scanning.md) own the current contract.

Review narrowed `src` to inline string literals. Resolving constants and TypeScript wrappers would expand the scanner into expression evaluation; direct literals keep discovery explicit. Source/output overlap uses normalized path equality, and custom symlink aliases remain unsupported.

## 2026-09-28: Define the product's supported icon contract

The review exposed ambiguity from accepting an upstream-sized SVG interface while guaranteeing a smaller set of behavior. The product now types its supported instance props plus size, defaults every mode to decorative ARIA, and requires named value imports. Duplicate symbol identities fail before output replacement. Custom artwork retains authored styling; automatic paint normalization remains specific to validated built-ins. Root export organization and ref behavior remain unchanged by this decision.

Upstream synchronization now finishes validation and identity planning before any canonical mutation. This preserves the cumulative archive when an incoming pack fails review without adding a transactional filesystem layer.

## 2026-09-27: Separate local iteration from consumer validation

Workspace linking can hide hoisted dependencies and files missing from a published artifact. The private fixture supports local iteration, while an isolated tarball installation verifies the consumer boundary. Preserve both checks when simplifying the test setup. Current evidence belongs to [validation](pages/development/validation.md).

## 2026-09-27: Treat strict static-analysis failures as design feedback

Broad lint failures exposed complexity and ambiguous ownership. We chose to refactor violations and keep exceptions specific to concrete semantics or verified tooling limitations. [Code quality](pages/development/code-quality.md) owns enforcement policy.

## 2026-09-27: Give operations ownership of their state

Shared scanner state passed through helper chains and caller-managed SVG assembly required callers to understand internals. Moving state, diagnostics, and cleanup into complete operations reduced that coupling. Later domain organization retained this principle; [architecture](pages/architecture.md) maps the current boundaries.

## 2026-09-27: Preserve published icons across upstream upgrades

Upstream removals and renames previously made existing application icons disappear or fail builds after dependency upgrades. The package therefore owns a cumulative archive and stable public identities. Updates refresh geometry while retaining removed icons. The catalog itself carries compatibility history, avoiding a second historical registry. [Icon library](pages/icon-library.md) owns the update rules.

## 2026-09-28: Keep the `size` prop for upstream compatibility

Lucide and Tabler callers already use `<Icon size={...} />`. Keeping this small convenience lets them switch imports without rewriting sizing. Removing it would break existing usage for little architectural benefit. [React rendering](pages/react/rendering.md) owns dimension precedence.

## 2026-09-28: Put built-in root presentation on each icon instance

Explicit styling on a shared sprite symbol blocked ordinary per-instance overrides. The archives shared root defaults, allowing us to move those defaults to the outer SVG and make symbols inherit. This replaced the stroke-width CSS-variable transport, preserved text-color styling, and kept defaults out of individual production wrappers. [React rendering](pages/react/rendering.md) owns the contract; [icon library](pages/icon-library.md) owns ingestion validation.

## 2026-09-28: Separate canonical icon source from the published package

Repeated renderer renames exposed two different ownership levels: canonical icon maintenance and consumer product behavior. Canonical assets, upstream dependencies, validation, and generation now live in private `packages/icon-library`; published `packages/icon-sprite` contains React rendering, consumer sprite building, and generated package inputs. The private workspace generates the product one-way. No runtime or consumer-build dependency points back to it. [Architecture](pages/architecture.md) maps the current boundary.

## 2026-09-29: Keep one consumer README

GitHub and npm had diverged because the root and package READMEs were maintained independently. Root `README.md` now owns product-facing copy; the package build copies it into `packages/icon-sprite/README.md` for npm publication. Treat the package copy as generated output. [Workflow](pages/development/workflow.md) owns generation; [publishing](pages/development/publishing.md) owns artifact expectations.

## 2026-09-28: Give each wiki topic one detailed owner

Successive implementation passes copied the same contracts into overview, architecture, roadmap, and subsystem pages. That amplified review work and allowed descriptions to diverge. Overview now provides startup context, architecture routes to owners, and detailed behavior lives once. Source owns exact implementation values; the roadmap retains deferred work and this log retains reasoning.

## 2026-10-29: Derive filled rendering from source SVGs

Tabler's `filled/` directory supplies `IconNameFilled` naming and separate sprite IDs. The existing catalog format already identifies these assets. Generation now carries authored root presentation into production; a separate variant field would duplicate source information. Omitted attributes remain absent to preserve native SVG defaults and CSS inheritance. Shared outline defaults remain an optimization for exact matches. [Icon library](pages/icon-library.md) owns ingestion; [React rendering](pages/react/rendering.md) owns presentation parity.
