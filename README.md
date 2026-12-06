# Relational Geometry Lab reader

The reader builds static pages from one committed revision of the [Relational Geometry Lab](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB). Its home page links to the research and both original experiment datasets. Each build identifies the lab commit and its commit date, credits the contributors and publishes byte counts and SHA-256 digests in `/build.json`.

## Build locally

Use Git 2.41 or later for the SHA-256 repositories, Node 22.23.5 and pnpm 10.34.5. From a recursive checkout run each command in the site root.

```sh
git submodule update --init
pnpm install --frozen-lockfile
node scripts/prepare-fonts.mjs
pnpm build
pnpm exec astro check
node scripts/evaluate.mjs SITE-001
```

The static output is in `dist/`. The SITE-001 evaluator uses Linux with `strace`, a populated pnpm cache and a disposable recursive checkout. It records two builds, reads the research blobs independently, compares the published files and exercises rejected pins. The evidence is in `artifacts/SITE-001/`. A missing or dirty lab checkout stops the build. Git's committed submodule pointer selects the research revision.

## Three-page preview

The preview branch contains the [standing-wave proof](src/pages/proofs/cp-005-standing.astro), the [five frequency panels](src/pages/experiments/exp-003.astro) and a home page that links the three open questions to their source lines at CP-007. The laboratory and this website have independent revision histories. Current lab work appears when the website's reviewed pin changes.

The [live three-page preview](https://site-009-preview.relational-geometry-lab-site.pages.dev/) serves the latest published build of `site/009-preview`. On December 6, 2026, the first hosted evaluation matched all 88 static files to a clean build. It verified both permanent redirects, the 404 page and navigation with JavaScript enabled and disabled. Human accessibility and visual sign-off are pending. The deployment-specific URL for the current review is recorded on [PR 9](https://github.com/monostronomy/relational-geometry-lab-site/pull/9).

The Pages project is connected to GitHub. Its native Git checkout failed while fetching the 64-character site commit, before running the build script. A local SHA-1 checkout reproduced the error. A SHA-256 checkout fetched the exact commit. Setting `GIT_DEFAULT_HASH=sha256` in the Pages preview environment did not fix the hosted checkout. Until that works, publish the verified static output to the same Git-connected Pages project. [Cloudflare's supported upload method](https://developers.cloudflare.com/pages/configuration/git-integration/#disable-automatic-deployments)

To repeat the preview, start from a clean checkout of the current `site/009-preview` branch. Run `node scripts/pages-build.mjs` and `node scripts/evaluate.mjs SITE-009 --local`. With an authenticated Wrangler CLI, run the command below. Use the deployment-specific URL from its output for the hosted check.

```sh
wrangler pages deploy dist --project-name relational-geometry-lab-site --branch site/009-preview --commit-hash "$(git rev-parse HEAD)"
```

The local release check is `node scripts/evaluate.mjs SITE-009 --local`. Run after building from a clean feature commit. Its report, request traces, mobile and print images and automated accessibility results are in `artifacts/SITE-009-local/`. Hosted and human results go in a separate `artifacts/SITE-009/` report. The full `node scripts/evaluate.mjs SITE-009` also needs the immutable deployment-specific Pages URL in `RGL_PREVIEW_URL` and a recorded human review. For the final acceptance, set `RGL_REVIEW_COMMENT` to mono's GitHub PR comment ID. Include one line, `Accept slice 1 <deployment origin>`, and record the visual, accessibility and Pages settings observations in your own words. The checker verifies the author and PR head. It reports pending until these are available. Open the **reader-evidence** artifact on the latest PR run to inspect the local evidence.

Pages is configured with the repository root, `main` as the production branch, custom preview includes `site/*` and `sync/*`, build command `node scripts/pages-build.mjs` and output directory `dist`. The build uses `NODE_VERSION=22.23.5`, `PNPM_VERSION=10.34.5` and `SKIP_DEPENDENCY_INSTALL=1`. It initializes the public submodule, installs the frozen dependencies, checks the publisher's fonts and runs the offline site build. The project has no runtime bindings. Automatic production deployments are disabled during preview review. Only mono merges releases. [Pages build settings](https://developers.cloudflare.com/pages/configuration/build-image/) · [Branch previews](https://developers.cloudflare.com/pages/configuration/preview-deployments/)

Missing routes return a 404 document with a link home and the same research revision as the content pages. [Cloudflare routing](https://developers.cloudflare.com/pages/configuration/serving-pages/)

The content policy accepts same-origin scripts and fonts. Inline style attributes supply KaTeX layout and scientific mark positioning. Hashed Astro assets cache for one year. Pages, source data and the revision manifest revalidate. Only visual reading preferences persist in browser storage. The simulated trajectory belongs to the tab and the URL.

## Delivery progress

SITE-008 places the four-site standing wave beside its original proof. The radius and field traces share a clock, show the analytic expansion and integrated trajectory, and retain their physical units when geometric displacement is magnified. Each positive amplitude on the slider is marked numerically explorable with an unquantified analytic range. The default uses the saved EXP-003 shooting radius and period. Run `node scripts/evaluate.mjs SITE-008` after building for the eight native return comparisons and browser replay checks.

SITE-007 adds the EXP-003 experiment page. Its five coefficient panels, logarithmic difference plot and shared phase limits are SVGs computed from the checked research data during the offline build. The same values appear in the keyboard readout and printable table. Run `node scripts/evaluate.mjs SITE-007` after building for the independent numerical comparisons and browser evidence.

SITE-006 supplies figure captions, source links, keyboard point readouts, HTML tables and motion controls. The static diagram and print frame use the same source snapshot. Playback starts paused and stops off screen. Run `node scripts/evaluate.mjs SITE-006` for the two-panel browser fixture, real canvas scale measurements at two pixel densities and the RK4 oscillator convergence report.

SITE-005 checks how the reader labels claims and figures. Each build writes `/evidence.json` with statement and supporting-section fingerprints for the six figure sources, plus claim dispositions, classifications, dataset keys, licenses and review references. Its routes describe planned figure placements. After `pnpm build` run `node scripts/evaluate.mjs SITE-005` to check figure mutations, changes to lab quotations and unsupported assertions in site copy.

SITE-004 adds reading and explorer layouts, keyboard-operable previews and reusable reader settings. Run `node scripts/evaluate.mjs SITE-004` for the dark/light screenshots and accessibility measurements in `artifacts/SITE-004/`. The reading column has a 64ch maximum. On wide screens the reader measures a sample of its prose in the active system font to keep full lines readable across operating systems. The layouts use mono's Technical Precision v0.4 section 12 and the reading extension section 11, with seven accent choices and three typeface pairs. The preparation step downloads five unmodified webfonts from Fontshare and checks their SHA-256 digests. The fonts are served from this site. The subsequent build runs offline. Khand is distributed with its OFL notice. The added light Orange link color is #BF400C. The base value #C2410C measures 4.955:1 on the tinted reading canvas. The darker link passes the specified 5:1 minimum. The owner Orange accent swatch is #FF6633.

SITE-003 adds the standing-wave proof at `/proofs/cp-005-standing/` with offline, build-time KaTeX, accessible MathML, scoped equation numbers and pinned citations. Run `node scripts/evaluate.mjs SITE-003` to replay the proof, invalid references and Chromium reading checks. Run from a recursive clone with Chrome installed. The browser reads all 68 expressions in R-024 with JavaScript disabled. The corpus evaluation checks 3,020 expressions across 39 documents at CP-007. Publishing a page with a missing citation, unsupported markup or an image awaiting a local rendering rule stops the build at the source line.

SITE-002 indexes the source lines for 132 records at CP-007. The catalog preserves the lab's classification, qualified question dispositions and references in the independent reviews. Run `node scripts/evaluate.mjs SITE-002` to reproduce its inventory and mutation checks.

SITE-001 supplies the static build, data downloads, provenance footer and pin evaluation. The source catalog is under review in [PR 2](https://github.com/monostronomy/relational-geometry-lab-site/pull/2). The reading layout is in [PR 3](https://github.com/monostronomy/relational-geometry-lab-site/pull/3). SITE-009 brings the proof and experiment together in the three-page reader. The live Pages preview passed the automated hosted checks. Outstanding work includes human accessibility and visual review, and a fix for automatic Git checkouts of SHA-256 commits. Only mono merges site releases. [Build plan and tickets](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB/blob/774aad90d80eb47772db147ff63d51fcfca2915f9379bd50b5e369f9817cfaa8/project_docs/buildplan.md) · [Acceptance evaluations](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB/blob/774aad90d80eb47772db147ff63d51fcfca2915f9379bd50b5e369f9817cfaa8/project_docs/site-evals.md)

For reuse, consult the [license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
