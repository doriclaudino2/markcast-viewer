# ShotNotes viewer

Shows a shared ShotNotes session (ShotNotes – Screenshot Annotation Tool). It holds no session data and no keys: the session folder address comes after `#` in the link.

- Shared links work for 24 hours. After that the viewer says the link has expired.
- A "Simple" share shows only the marked photos; a full share also has the Flow and the replay.
- `og-image.jpg` (1200x630) and the tags in `index.html` give links a preview in WhatsApp, Slack, iMessage, X and LinkedIn. The preview is the same for every link, because the part after `#` never reaches the server.

Source: `src/replay.html` and `src/replay.js` of the ShotNotes extension. `index.html` and `replay.html` are the same file.
