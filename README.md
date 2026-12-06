# Relational Geometry Lab reader

The reader builds static pages from one committed revision of the [Relational Geometry Lab](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB). Its home page links to the research and both original experiment datasets. Each build identifies the lab commit and its commit date, credits the contributors and publishes byte counts and SHA-256 digests in `/build.json`.

## Build locally

Use Git 2.41 or later for the SHA-256 repositories, Node 22.23.5 and pnpm 10.34.5. From a recursive checkout run each command in the site root.

```sh
git submodule update --init
pnpm install --frozen-lockfile
pnpm build
pnpm exec tsc --noEmit
node scripts/evaluate.mjs SITE-001
```

The static output is in `dist/`. The SITE-001 evaluator uses Linux with `strace`, a populated pnpm cache and a disposable recursive checkout. It records two builds, reads the research blobs independently, compares the published files and exercises rejected pins. The evidence is in `artifacts/SITE-001/`. A missing or dirty lab checkout stops the build. Git's committed submodule pointer selects the research revision.

## Delivery progress

SITE-004 adds reading and explorer layouts, keyboard-operable previews and reusable reader settings. Run `node scripts/evaluate.mjs SITE-004` for the dark/light screenshots and accessibility measurements in `artifacts/SITE-004/`. The 72rem page cap gave a 72-character median at the default text size on VPS3. Padding and rails keep the reading column within its 64ch maximum. The canonical owner design v0.4 and the approved display/UI fonts are still needed for visual sign-off. Current text uses local system fonts.

SITE-001 supplies the static build, data downloads, provenance footer and pin evaluation. The next tickets add the source catalog and the reading layout. The first preview will include the standing-wave proof and five EXP-003 frequency panels. Only mono merges site releases. [Build plan and tickets](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB/blob/774aad90d80eb47772db147ff63d51fcfca2915f9379bd50b5e369f9817cfaa8/project_docs/buildplan.md) · [Acceptance evaluations](https://github.com/monostronomy/RELATIONAL_GEOMETRY_LAB/blob/774aad90d80eb47772db147ff63d51fcfca2915f9379bd50b5e369f9817cfaa8/project_docs/site-evals.md)

For reuse, consult the [license](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md).
