// Keeps the shell inside the visual viewport while the software keyboard is open (03-ux §5.5).
const EDITABLE = 'textarea, input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=submit],[type=file],[type=color])';
const cbs = new Set<(open: boolean) => void>();

/** Called with true/false when the keyboard opens/closes over a field in the shell. */
export const onKeyboard = (cb: (open: boolean) => void): void => void cbs.add(cb);

export function initViewport(shell: HTMLElement): () => void {
  const vv = window.visualViewport;
  const root = document.documentElement;
  let open = false, restH = window.innerHeight;
  const field = () => { const a = document.activeElement; return a instanceof HTMLElement && a.matches(EDITABLE) ? a : null; };
  const setOpen = (o: boolean) => {
    if (o === open) return;
    open = o;
    if (o) shell.dataset.kb = 'open'; else delete shell.dataset.kb;
    cbs.forEach((cb) => cb(o));
  };
  const clear = () => {
    shell.style.removeProperty('--vvh'); shell.style.removeProperty('transform'); root.style.removeProperty('--kb-inset');
    setOpen(false);
  };
  const sync = () => {
    const a = field();
    if (!vv || !a) return clear();
    if (a.closest('dialog')) { // sheets: only an inset so the field is not under the keyboard
      root.style.setProperty('--kb-inset', `${Math.max(0, window.innerHeight - vv.height - vv.offsetTop)}px`);
    } else if (shell.contains(a)) {
      shell.style.setProperty('--vvh', `${vv.height}px`);
      shell.style.transform = vv.offsetTop ? `translateY(${vv.offsetTop}px)` : '';
      setOpen(vv.height < restH - 120);
    }
  };
  // next frame, so focus moving between two fields does not flicker the layout
  const later = () => requestAnimationFrame(sync);
  const onResize = () => { if (!field()) restH = window.innerHeight; };
  document.addEventListener('focusin', sync);
  document.addEventListener('focusout', later);
  window.addEventListener('resize', onResize);
  vv?.addEventListener('resize', sync);
  vv?.addEventListener('scroll', sync);
  return () => {
    document.removeEventListener('focusin', sync); document.removeEventListener('focusout', later);
    window.removeEventListener('resize', onResize);
    vv?.removeEventListener('resize', sync); vv?.removeEventListener('scroll', sync);
    clear();
  };
}
