# Discourse trial checklist

Use a disposable Discourse instance or attach the component to a non-default test theme. Do not migrate an existing theme or use patient information in test posts.

- In Markdown composer mode, insert an artefact via **Options** and verify the wrap and its preview. Switch to rich-text mode, then back; verify the link and `view` are preserved. In rich-text mode, also insert a fresh artefact and check that it survives saving and editing.
- Verify that **Find repositories** and **Browse CKM mirror** come before the URL field visually and in keyboard order. Select a file from a repository and confirm its URL appears below the results. Reopen the picker and confirm a pasted file URL still works without browsing.
- Browse the CKM mirror, filter `blood_pressure`, select an ADL file and save. Verify the source link has an external-link icon and opens a new tab. Load the artefact, inspect Tree and its colour-coded data types, collapse a branch with the keyboard and enable technical paths. Verify an old `view="table"` wrap still opens Tree. Switch to Mind map; verify the whole Markmap graph fits, then zoom in, drag or scroll, collapse a branch and toggle Map details. Switch to Source and check ADL highlighting and wrap lines without changing the copied text.
- Insert an independent template (for example a Web Template) in the same post and open it separately. Interacting with one viewer must not change the other. Navigate away and back to check lifecycle cleanup.
- Exercise an unsupported URL, a missing public file and a repository search failure. The user should retain a source link and an actionable message. Confirm no source fetch occurs when a topic is merely opened and no runtime CDN or Explorer request occurs.
- Repeat in a dark theme and a narrow mobile viewport. Verify that the page itself does not overflow and the table, source and mind map can be scrolled with the keyboard.
- Open a loaded artefact wider from each view. Verify the tab, language and current source file survive closing; check Escape, backdrop and return focus. On a narrow post, verify Tree rows stack without horizontal scrolling.
- Hover a Mind map label and a described value; also reach a label with Tab. Its tooltip should appear inside the map, stay readable near the edges, and dismiss with Escape without closing the wider viewer.
- Collapse a branch, find one of its nodes by label, node ID and path, then open the result. Copy its node link and visit it in a fresh tab. Verify it opens the correct post and the node is shown only after **Load linked node**. Check two wraps in one post, a reply link, and a missing node fragment.
- Pin a branch or tag in the composer, publish and check the fallback URL contains the full commit. Check a failed pin leaves the original link intact and can be retried.
- Check ZIP, SVG and Markdown actions live under **Export**. In Source, check that only a selected dependency shows another source link. Verify missing dependencies remain visible while raw diagnostics are folded.
- Open **About this artefact** on Blood pressure and follow its licence or reference link. It should open in a new tab with trailing sentence punctuation excluded.
- Remove the component from the theme and reload. The source link should still render and open from the post.
