# Relational Geometry Lab reader

The reader builds static pages from one committed revision of the [Relational Geometry Lab](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB). Its home page links to the research and both original experiment datasets. Each build identifies the lab commit and its commit date, credits the contributors and publishes byte counts and SHA-256 digests in `/build.json`.

## Build locally

Use Git 2.41 or later for the SHA-256 repositories, Node 22.23.5 and pnpm 10.34.5. From a recursive checkout run each command in the site root.

```sh
git submodule update --init
pnpm install --frozen-lockfile
pnpm build
pnpm exec astro check
node scripts/evaluate.mjs SITE-001
```

The static output is in `dist/`. The SITE-001 evaluator uses Linux with `strace`, a populated pnpm cache and a disposable recursive checkout. It records two builds, reads the research blobs independently, compares the published files and exercises rejected pins. The evidence is in `artifacts/SITE-001/`. A missing or dirty lab checkout stops the build. Git's committed submodule pointer selects the research revision.

## Delivery progress

SITE-005 checks how the reader labels claims and figures. Each build writes `/evidence.json` with statement and supporting-section fingerprints for the six figure sources, plus claim dispositions, classifications, dataset keys, licenses and review references. Its routes describe planned figure placements. After `pnpm build` run `node scripts/evaluate.mjs SITE-005` to check figure mutations, changes to lab quotations and unsupported assertions in site copy.

SITE-003 adds the standing-wave proof at `/proofs/cp-005-standing/` with offline, build-time KaTeX, accessible MathML, scoped equation numbers and pinned citations. Run `node scripts/evaluate.mjs SITE-003` to replay the proof, invalid references and Chromium reading checks. Run from a recursive clone with Chrome installed. The browser reads all 68 expressions in R-024 with JavaScript disabled. The corpus evaluation checks 3,020 expressions across 39 documents at CP-007. Publishing a page with a missing citation, unsupported markup or an image awaiting a local rendering rule stops the build at the source line.

SITE-002 indexes the source lines for 132 records at CP-007. The catalog preserves the lab's classification, qualified question dispositions and references in the independent reviews. Run `node scripts/evaluate.mjs SITE-002` to reproduce its inventory and mutation checks.

SITE-001 supplies the static build, data downloads, provenance footer and pin evaluation. The source catalog is under review in [PR 2](https://github.com/monostronomy/relational-geometry-lab-site/pull/2). The reading layout is in [PR 3](https://github.com/monostronomy/relational-geometry-lab-site/pull/3). The first preview will include the standing-wave proof and five EXP-003 frequency panels. Only mono merges site releases. [Build plan and tickets](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB/blob/774aad90d80eb47772db147ff63d51fcfca2915f9379bd50b5e369f9817cfaa8/project_docs/buildplan.md) · [Acceptance evaluations](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB/blob/774aad90d80eb47772db147ff63d51fcfca2915f9379bd50b5e369f9817cfaa8/project_docs/site-evals.md)

For reuse, consult the [license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
