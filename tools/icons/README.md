# App icons

The app shows no emojis. Its icons are glyphs of one small font, "Shorot Icons", so they look the
same on every phone and can be used in any text.

- `icons.json` - the list: `[name, source, options]`. Sources: `gi:` = [Game Icons](https://game-icons.net)
  (CC BY 3.0, credited in `public/terms.html`), `ph:` = [Phosphor](https://phosphoricons.com) fill (MIT),
  `ph-bold:` = Phosphor bold, `custom` = own `layers` of `[colour, path]` on a 100x100 box.
  Options: `color` (without it the icon takes the text colour), `shade` (seen through the icon's holes),
  `flip` (mirror), `rotate: 90`.
- `art.json` - which icons are glossy 3D pictures: a [Fluent Emoji](https://github.com/microsoft/fluentui-emoji)
  name (MIT; `hue` turns its colours, `lift` brightens dark ones), or `gloss`, which shades the flat icon from
  `icons.json` in that colour, for things Fluent doesn't draw. Icons left out stay flat and take the text
  colour: small controls (play, back, flag) and `handprint`.
- `art.py` - draws those pictures and packs them into `public/fonts/icons3d-cbdt.woff2` (Chrome, Android) and
  `icons3d-sbix.woff2` (iPhone, Safari). Firefox reads neither and shows the flat icons.
- `build.py` - runs it all and writes `public/fonts/icons.woff2`, `public/icons.css`, `public/js/shared/icons.js`,
  `server/lib/icons.js` and the recap videos' copy of the font. The built files are committed.

**Only append to the list.** An icon's character is its position, and cached pages and recap templates rely on it.
To drop one, leave its entry in place.

```bash
pip install fonttools brotli skia-pathops pillow resvg-cli pngquant-cli
npm install --prefix /tmp/icons @iconify-json/game-icons @iconify-json/ph @iconify-json/fluent-emoji
python3 tools/icons/build.py /tmp/icons/node_modules/@iconify-json
```

If the set of 3D icons changes, copy the new `unicode-range` from `public/icons.css` to
`recaps/templates/_shared/recap.css` (`tests/icons.test.js` checks it).
