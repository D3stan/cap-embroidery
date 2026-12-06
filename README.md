# cap-embroidery

**Design an embroidered cap, see it stitched on a real 3D cap, and get files your embroiderer can use.**

[Open the app →](https://cap.0xpuddu.com) · no sign-up, runs entirely in your browser

<p align="center">
  <img src="docs/demo.gif" alt="Typing 'Night Owls' onto a navy cap: Pacifico fails the stitch check, Bitter passes, the cap turns green with cream thread, then the Get files sheet lists the SVG, PNG, spec sheet and 3D mockup" width="900">
</p>

## How it works

1. **Type your text or upload your logo.** Pick one of the bundled open fonts, or upload your own.
2. **See it on a real cap.** The design wraps the crown the way a cap frame stitches it, in real millimetres. Orbit the cap, or switch to the flat artwork.
3. **Check it will stitch.** The check flags thin strokes, letter holes that fill in, letters that run together and anything bigger than the 100 × 60 mm front area, and suggests a fix for each.
4. **Get files.** One zip to send to the shop.

## What you send the shop

| File | What it's for |
|---|---|
| Artwork SVG | The main file: vector, in millimetres, text outlined |
| Artwork PNG + PNG on black | For quick viewing |
| Spec sheet | Size, colours, font and check results |
| 3D mockup | How it looks on the cap |

## Also

- Light and dark themes, works on phones
- Undo/redo, multiple designs saved on your device, side-by-side compare
- 24 thread and cap colours, or any custom colour

<p>
  <img src="docs/screenshots/desktop-dark.png" alt="Cap Embroidery on desktop, dark theme: text tools, 3D cap preview and stitch check" width="62%">
  <img src="docs/screenshots/phone-light.png" alt="Cap Embroidery on a phone, light theme" width="22%">
</p>

## Privacy

Your designs, logos and fonts never leave your browser. The hosted site uses [Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/): cookieless, aggregate page views only, no personal data.

## Local development

```sh
npm ci
npm run dev
npm run check
```

The screenshots above are regenerated with `npm run screenshots`.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache-2.0, see [LICENSE](LICENSE). The 3D model and fonts have their own licenses, see [ATTRIBUTION.md](ATTRIBUTION.md).
