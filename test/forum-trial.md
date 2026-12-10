# Discourse trial checklist

Use a disposable Discourse instance or attach the component to a non-default test theme. Do not migrate an existing theme or use patient information in test posts.

- In Markdown composer mode, insert an artefact via **Options** and verify the wrap and its preview. Switch to rich-text mode, then back; verify the link and `view` are preserved. In rich-text mode, also insert a fresh artefact and check that it survives saving and editing.
- Browse the CKM mirror, filter `blood_pressure`, select an ADL file and save. Verify the source link has an external-link icon and opens a new tab. Load the artefact, inspect Tree and its colour-coded data types, collapse a branch with the keyboard and enable technical paths. Verify an old `view="table"` wrap still opens Tree. Switch to Mind map; verify the whole Markmap graph fits, then zoom in, drag or scroll, collapse a branch and toggle Map details. Switch to Source and check ADL highlighting and wrap lines without changing the copied text.
- Insert an independent template (for example a Web Template) in the same post and open it separately. Interacting with one viewer must not change the other. Navigate away and back to check lifecycle cleanup.
- Exercise an unsupported URL, a missing public file and a repository search failure. The user should retain a source link and an actionable message. Confirm no source fetch occurs when a topic is merely opened and no runtime CDN or Explorer request occurs.
- Repeat in a dark theme and a narrow mobile viewport. Verify that the page itself does not overflow and the table, source and mind map can be scrolled with the keyboard.
- Remove the component from the theme and reload. The source link should still render and open from the post.
