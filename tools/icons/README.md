# App icons

The app shows no emojis. Its icons are glyphs of one small font, "Shorot Icons", so they look the
same on every phone and can be used in any text.

- `icons.json` - the list: `[name, source, options]`. Sources: `gi:` = [Game Icons](https://game-icons.net)
  (CC BY 3.0, credited in `public/terms.html`), `ph:` = [Phosphor](https://phosphoricons.com) fill (MIT),
  `ph-bold:` = Phosphor bold, `custom` = own `layers` of `[colour, path]` on a 100x100 box.
  Options: `color` (without it the icon takes the text colour), `shade` (seen through the icon's holes),
  `flip` (mirror), `rotate: 90`.
- `build.py` - writes `public/fonts/icons.woff2`, `public/icons.css`, `public/js/shared/icons.js`,
  `server/lib/icons.js` and the recap videos' copy of the font. The built files are committed.

**Only append to the list.** An icon's character is its position, and cached pages and recap templates rely on it.
To drop one, leave its entry in place.

```bash
pip install fonttools brotli skia-pathops
npm install --prefix /tmp/icons @iconify-json/game-icons @iconify-json/ph
python3 tools/icons/build.py /tmp/icons/node_modules/@iconify-json
```
