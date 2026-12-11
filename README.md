# openEHR Artefact for Discourse

A Discourse theme component for finding and embedding public openEHR archetypes and templates. It renders a Tree, interactive Markmap mind map and highlighted source directly in a post. No plugin, iframe, hosted Explorer, runtime CDN or build step is needed.

[![CI](https://github.com/openEHR/discourse-openehr-artefact/actions/workflows/ci.yml/badge.svg)](https://github.com/openEHR/discourse-openehr-artefact/actions/workflows/ci.yml)
[![Apache-2.0](https://img.shields.io/badge/licence-Apache--2.0-blue)](LICENSE)

<img src="docs/img/artefact-tree.png" alt="Blood pressure archetype in a Discourse post, with colour-coded quantity types, terminology bindings, and allowed values" width="420">

## Install on a trial forum

1. In Discourse, go to **Admin → Appearance → Components → Install → From a Git repository**. Enter `https://github.com/openEHR/discourse-openehr-artefact`.
2. Attach **openEHR Artefact** to the theme you want to test. Use a non-default test theme if the forum is live.
3. Open the composer's **Options** menu (also called **Extras**) and choose **Insert openEHR artefact**. Browse the CKM mirror or search for a repository, then filter its files. Alternatively, paste a public file URL. Choose **Pin to this revision** to replace a branch or tag with a commit link before inserting.
4. Publish a test topic and click **Load artefact**. Switch between **Tree**, **Mind map** and **Source**, or choose **Pop out** to use the same viewer in a larger dialog without widening the topic. Remove the component from the theme to disable the viewer; posts keep the original source link.

For subsequent updates, use **Check for updates** on the Git-installed component instead of reinstalling it. This retains the same component and its configuration. If you installed the trial ZIP, Discourse treats it as a separate local component: record its theme assignments and any settings or text overrides, install the Git version, and attach that version in its place. Keep the ZIP component detached until you have checked the replacement. Existing posts need no edits. For an offline trial only, build a zip with `s/package /tmp/openehr-artefact.zip`.

This is a first trial, not a clinical tool. The component formats model definitions; it does not validate a model for clinical use, access patient records, or install artefacts in an EHR.

## Post syntax

```bbcode
[wrap=openehr-artefact view="tree"]
[openEHR-EHR-OBSERVATION.blood\_pressure.v2.adl](<https://github.com/openEHR/CKM-mirror/blob/master/local/archetypes/entry/observation/openEHR-EHR-OBSERVATION.blood_pressure.v2.adl>)
[/wrap]
```

Use `tree`, `mindmap` or `source`. Existing `view="table"` wraps still open Tree. Put the wrap on its own lines and include exactly one link. Commit links keep the root model revision stable for a discussion. Upstream dependency resolution can still fall back to the CKM mirror's current contents.

The composer uses the filename for the link label, including its extension. You can edit the label without affecting the viewer. Existing posts keep their saved labels.

Use **Search** to find a node in Tree by name, node ID or path, even inside a folded branch. Use the link icon beside a node to copy a link back to that exact post, artefact and node. Readers select **Load linked node** before the browser makes a source request. If a mutable source changes or the wrap is replaced, the exact node link may no longer be available; use a pinned revision for citations.

In Tree, turn on **Technical paths and codes** to choose **AQL** or **FLAT** paths. For archetypes and `.oet` templates, FLAT paths are derived from the model and may differ from a deployed template. **Display options** lets you hide RM group headings without hiding their contents, or show RM context fields for `.t.json`, `.opt` and Web Templates. The options apply to Tree and Mind map. Terminology bindings link out when a supported destination is available; the viewer does not fetch terminology or change any binding.

## Loading embeds

Embeds wait for **Load artefact** by default. To allow automatic loading for selected embeds only, enable `allow_auto_load_per_embed` in the component settings. To make automatic loading the forum default, enable `auto_load_artefacts` instead.

When either setting is on, the composer's **When to load** menu offers **Use forum default**, **Automatically when visible**, and **On click**. In Markdown, `load="auto"` opts in where allowed, `load="manual"` always waits for a click, and an omitted attribute follows the forum default. Existing embeds keep following the forum default. Quotes, composer previews and linked nodes still wait for a click.

Automatic loading contacts the public source host from the reader's browser when the embed enters view. The host can see the reader's IP address. Leave both settings off to require a click for all embeds.

## Source access and limits

- The theme serves the parser on first load (about 389 KiB gzipped) and Markmap when a mind map is opened (about 38 KiB gzipped). Repository files, including template dependencies, are separate requests.
- Searches and file reads need public HTTPS access to GitHub (`api.github.com` and `raw.githubusercontent.com`), GitLab (`gitlab.com`) or Codeberg (`codeberg.org`). No forum credentials, server-side proxy or API tokens are used. Custom forum CSPs must permit these connections if they restrict `connect-src`.
- The picker discovers repositories tagged `openehr-content` or `openehr-knowledge-resources`, in addition to the CKM shortcut. It reads the first page per host/topic and filters the chosen repository by filename and path. General `.json` files are shown as candidates because Web Templates have no unique extension. Repository search is subject to upstream rate limits and CORS. Direct links are a fallback.
- The Explorer parser handles ADL 1.4/2, `.t.json`, `.oet`, `.opt` and Web Templates. Some templates need related archetypes from their repository or the CKM mirror. Missing dependencies can limit the rendered result. Use a tag without slashes or a commit SHA for ambiguous branch links. Private, redirecting and non-allowlisted sources are unsupported.
- Tree uses colour-coded data type, slot and terminology badges, and **About this artefact** shows the model's own descriptive metadata. Download a template or specialised archetype with its available dependencies as a ZIP.
- The mind map uses the same Markmap renderer and shaped data as the Explorer. It fits on open and supports pan, zoom, branch folding, copying the Markdown outline and downloading SVG. **Map details** controls occurrences, data types, archetype IDs and allowed values. For very large models, the map limits rendered nodes and value lists.
- Source reuses the Explorer's ADL, JSON and XML highlighting rules and offers line wrapping and copy. Large files fall back to plain text. The component does not accept local files as post sources; a post needs a link its readers can open.

## Development

Run `s/test` with Node 24 or later. Discourse loads the checked-in JavaScript bundle; only developers updating it need `npm ci --ignore-scripts` and `s/build-markmap`. See [the trial checklist](test/forum-trial.md) and [upstream notices](NOTICE.md). Contributions should keep the post markup portable and the parser independent of any hosted Explorer deployment.

Component code is [Apache-2.0](LICENSE); original prose is [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Vendored code retains its upstream licences and attribution.
