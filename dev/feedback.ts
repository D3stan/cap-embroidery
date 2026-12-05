import '../src/ui/styles/tokens.css';
import '../src/ui/styles/base.css';
import { h } from '../src/ui/dom';
import { toast } from '../src/ui/components/toast';
import { sheet } from '../src/ui/components/sheet';
import { popover } from '../src/ui/components/popover';
import { createSkeleton } from '../src/ui/components/skeleton';
import { createSpinner } from '../src/ui/components/spinner';

const $ = (id: string) => document.getElementById(id)!;
const log = (s: string) => { $('log').textContent = s; };

$('demo').append(createSkeleton({ width: '160px', height: '48px' }).el, createSpinner().el);

$('b-toast').onclick = () => toast.show({ msg: 'Saved on this device' });
$('b-undo').onclick = () => toast.show({ msg: 'Made letters bigger', action: { label: 'Undo', run: () => log('undone') } });
$('b-alert').onclick = () => toast.show({ msg: 'The 3D view stopped. Reload to get it back.', alert: true, ms: 0 });
$('b-sheet').onclick = (e) => {
  const input = h('input', { type: 'text', id: 'name', 'aria-label': 'Design name', placeholder: 'Design name', style: 'width:100%;height:44px;padding:0 12px;border:1px solid var(--line-strong);border-radius:10px;background:var(--surface-2)' });
  const lines = Array.from({ length: 12 }, (_, i) => h('p', null, `Row ${i + 1}`));
  sheet.open({ title: 'Rename design', body: h('div', null, input, h('button', { class: 'btn', id: 'sheet-toast', type: 'button', onclick: () => toast.show({ msg: 'Copied', action: { label: 'Undo', run: () => log('toast-undo') } }) }, 'Toast'), h('button', { class: 'btn', id: 'sheet-menu', type: 'button', 'aria-haspopup': 'menu', onclick: (ev: Event) => popover.open(ev.currentTarget as HTMLElement, [{ label: 'One', run: () => log('one') }, { label: 'Two', run: () => log('two') }]) }, 'Menu'), lines), opener: e.currentTarget as HTMLElement, onClose: () => log('sheet closed') });
};
$('b-menu').onclick = (e) => popover.open(e.currentTarget as HTMLElement, [
  { label: 'Save', hint: 'Ctrl S', run: () => log('save') },
  { label: 'Front', checked: true, run: () => log('front') },
  { label: 'Left', checked: false, run: () => log('left') },
  { label: 'Delete design', danger: true, run: () => log('delete') },
]);
