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

## Delivery progress

SITE-004 adds reading and explorer layouts, keyboard-operable previews and reusable reader settings. Run `node scripts/evaluate.mjs SITE-004` for the dark/light screenshots and accessibility measurements in `artifacts/SITE-004/`. The reading column has a 64ch maximum. On wide screens the reader measures a sample of its prose in the active system font to keep full lines readable across operating systems. The layouts use mono's Technical Precision v0.4 section 12 and the reading extension section 11, with seven accent choices and three typeface pairs. The preparation step downloads five unmodified webfonts from Fontshare and checks their SHA-256 digests. The fonts are served from this site. The subsequent build runs offline. Khand is distributed with its OFL notice. The added light Orange link color is #BF400C. The base value #C2410C measures 4.955:1 on the tinted reading canvas. The darker link passes the specified 5:1 minimum. The owner Orange accent swatch is #FF6633.

SITE-001 supplies the static build, data downloads, provenance footer and pin evaluation. The source catalog is under review in [PR 2](https://github.com/monostronomy/relational-geometry-lab-site/pull/2). The reading layout is in [PR 3](https://github.com/monostronomy/relational-geometry-lab-site/pull/3). The first preview will include the standing-wave proof and five EXP-003 frequency panels. Only mono merges site releases. [Build plan and tickets](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB/blob/774aad90d80eb47772db147ff63d51fcfca2915f9379bd50b5e369f9817cfaa8/project_docs/buildplan.md) · [Acceptance evaluations](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB/blob/774aad90d80eb47772db147ff63d51fcfca2915f9379bd50b5e369f9817cfaa8/project_docs/site-evals.md)

For reuse, consult the [license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
