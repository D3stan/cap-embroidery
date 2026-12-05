# cap-embroidery

Design an embroidered cap logo, preview it in 3D on a real cap model, and export files ready to send to the manufacturer.

Live: https://cap.0xpuddu.com

<p>
  <img src="docs/screenshots/desktop-dark.png" alt="Cap Embroidery on desktop, dark theme: text tools, 3D cap preview and stitch check" width="62%">
  <img src="docs/screenshots/phone-light.png" alt="Cap Embroidery on a phone, light theme" width="22%">
</p>

## Features

- Upload your logo (SVG or PNG)
- Add text with bundled open fonts
- Curvature and placement in real millimetres
- Stitchability check
- Exports: SVG in mm with outlined text, PNG, spec sheet, 3D mockup

## Local development

```sh
npm ci
npm run dev
npm run check
```

The screenshots above are regenerated with `npm run screenshots`.

## Privacy

The hosted site uses [Cloudflare Web Analytics](https://www.cloudflare.com/web-analytics/): cookieless, aggregate page views only, no cookies and no personal data. Your designs, logos and fonts never leave your browser.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Apache-2.0, see [LICENSE](LICENSE). The 3D model and fonts have their own licenses, see [ATTRIBUTION.md](ATTRIBUTION.md).
