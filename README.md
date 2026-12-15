# Minhaj Morshed Chowdhury — Portfolio

An interactive portfolio: drive a small car around a 3D circuit board and stop at each glowing chip to open a section (About, Research, Projects, Experience, Skills, Contact). There's also a plain, scrollable **classic view** that works on any device, with or without JavaScript or WebGL.

**Live site:** `https://mintu-miah.github.io/<repo-name>/` (after you enable GitHub Pages; see below)

## Features

- **Drivable world.** A car with real raycast-vehicle physics (suspension, body roll, drifting, boost) on a finite circuit board you can drive off. Built with [Three.js](https://threejs.org/) r128 and [cannon.js](https://schteppe.github.io/cannon.js/) 0.6.2.
- **Autopilot.** Drives straight to a chip when the way is clear, otherwise routes along the copper traces (breadth-first search over the node graph), follows it with a steering controller, does three-point turns, and recovers by itself if it gets stuck. Used by Autopilot, the guided **Tour**, the number keys and the panel's "Drive to next" button.
- **AI rover bots.** They wander the board, steer around obstacles and each other, dodge you when you drive fast, come over to look when you stop, and panic when you hit them.
- **Playground.** Skill blocks to smash, two stunt jumps, a bounce pad, a spinner, flat copper traces between the chips, data pulses running along the traces, and synthesized engine and effect sounds (no audio files, mute with `M`).
- **Showcase camera.** When a section opens, the camera pulls back and frames the chip beside the panel.
- **Design.** Quiet graphite interface with one copper accent, IBM Plex Sans, and PCB-style reference labels (U1–U6) that match the chips on the board.
- **Classic view.** All content is real HTML in `index.html`, so search engines and screen readers can read it. The 3D panels are rendered from the same sections, so there's one source of truth. `?view=classic` opens it directly, which is handy for recruiters.
- **Fallback.** If WebGL or the CDN libraries aren't available, the page switches to the classic view automatically.

## Controls

| Action | Keyboard / mouse | Touch |
|---|---|---|
| Drive | `W A S D` / arrow keys | Drag on the left half of the screen |
| Boost / drift | `Shift` / `Space` | — |
| Open nearby section | `E` or `Enter`, or click a chip | Tap the prompt |
| Autopilot to a section | `1`–`6`, **Autopilot** menu, or click a chip | Autopilot menu |
| Teleport to a section | `Shift` + `1`–`6` | — |
| Guided tour | `T` or **Tour** | Tour |
| Look around / zoom | Drag / mouse wheel | Drag on the right half |
| Reset car / mute | `R` / `M` | — |
| Close panel | `Esc` | ✕ |

## Run locally

No build step. Serve the folder with any static server:

```bash
python -m http.server 8000
# then open http://localhost:8000
```

Opening `index.html` directly also works in most browsers.

## Deploy to GitHub Pages

1. Create a new repository on GitHub (for example, `portfolio`, or `mintu-miah.github.io` to make it your main site).
2. Push this folder:
   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/mintu-miah/<repo-name>.git
   git push -u origin main
   ```
3. On GitHub, go to **Settings → Pages → Build and deployment**, choose **Deploy from a branch**, then `main` and `/ (root)`, and save.

## Project structure

```
.
├── index.html      # all content (classic view) + 3D HUD markup
├── Minhaj_CV.pdf   # linked from "Download CV"
├── assets/board.jpg # render of the board used as the classic-view hero
├── css/style.css   # styles for both views
├── js/main.js      # view switching, 3D scene, physics, input, panel
├── LICENSE
└── README.md
```

### Editing content

Edit the `<section id="...">` blocks inside `#classic` in `index.html`. The 3D panel for each node copies that section's markup. Node positions, colours and icons are in `NODE_DEFS` at the top of `js/main.js`.

### Debugging

Add `?debug` to the URL to expose `window.__board` (physics bodies, `tick(n)` to step the simulation, `apStart(id)` and more). It does nothing unless that flag is present.

## License

[MIT](LICENSE) © Minhaj Morshed Chowdhury
