# Working on openEHR Artefact

Start with [README.md](README.md), [PRODUCT.md](PRODUCT.md) and [the forum trial checklist](test/forum-trial.md). Follow the openEHR workspace instructions and [house style](https://github.com/pacharanero/house-style/blob/main/AGENTS.md).

- Keep parsing and rendering local to the theme. Only public source hosts may receive file and catalogue requests; keep that policy in `public-fetch.js`. Never insert HTML from a model file into the forum DOM. Markmap accepts only the fixed, escaped label markup emitted by `toMindmapData`.
- Keep the Markdown link usable without the component. Test any markup change in both composer modes.
- Regenerate Explorer files using `s/vendor-explorer`; do not hand-edit the generated files. Update [NOTICE.md](NOTICE.md) with changes to provenance and test all affected formats.
- Run `s/test`, `reuse lint` and `git diff --check`; exercise the forum checklist before release. Do not deploy to a real forum or publish any material without permission.
- After the initial publication, propose changes to `main` through pull requests. The public Git installation channel should only advance after CI and independent review.
- Run `npm ci --ignore-scripts` and `s/build-markmap` when changing the locked Markmap dependencies. No package manager is needed to install the theme or run `s/test`. The Discourse install channel tracks `main`; this theme component does not publish a separate registry package or use a release cascade.

## Publicity

Owner: [openEHR](https://github.com/openEHR). No announcements are planned until an openEHR maintainer reviews the forum trial.
