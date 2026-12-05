import './about.css';
import { h } from '../dom';
import { sheet } from '../components/sheet';
import type { Ctx } from '../types';

const a = (href: string, label: string) => h('a', { href, target: '_blank', rel: 'noopener noreferrer' }, label);
export const REPO = 'https://github.com/D3stan/cap-embroidery';

// TODO(U16): pages.yml sets VITE_APP_VERSION from the git tag; package.json stays 0.0.0 by design
const VERSION = (import.meta.env as Record<string, string | undefined>).VITE_APP_VERSION;

export function mount(ctx: Ctx): void {
  ctx.cmd.on('about', (arg) => {
    const el = arg instanceof HTMLElement ? arg : document.activeElement;
    const opener = el instanceof HTMLElement ? el : document.body;
    sheet.open({ title: 'About & credits', opener, body: h('div', { class: 'about' },
      h('p', null, 'Cap Embroidery helps you prepare a cap design for an embroidery shop, and check it before you send it.'),
      h('h3', null, 'Your privacy'),
      h('p', null, 'Your designs, logos and fonts never leave this browser. The site counts visits with cookieless Cloudflare Web Analytics: no cookies, and nothing about your designs is sent.'),
      h('h3', null, '3D model'),
      h('p', null, '"', a('https://sketchfab.com/3d-models/baseball-cap-1c1d34d73fd94e6b9e8f82b1eb7194a0', 'Baseball Cap'), '" by ',
        a('https://sketchfab.com/vanart', 'Scott VanArsdale'), ', licensed ', a('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0'),
        '. Modified: re-exported as glTF, materials removed, mesh compressed.'),
      h('h3', null, 'Fonts'),
      h('p', null, 'Charis SIL, Montserrat, Bitter and Pacifico, under the ', a('https://openfontlicense.org', 'SIL Open Font License 1.1'), '.'),
      h('h3', null, 'Code'),
      h('p', null, 'Open source under the Apache-2.0 license. ', a(REPO, 'Source on GitHub'), '.'),
      VERSION ? h('p', null, `Version ${VERSION}`) : null) });
  });
}
