import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Drawer } from 'vaul';
import { ChevronLeft, X } from 'lucide-react';

/**
 * One scroll surface; dragging is confined to the handle so reading never dismisses it.
 *
 * repositionInputs is left at its default. It was disabled here, which is what makes a
 * sheet slide out from under you on iOS: focusing a field inside one lets the software
 * keyboard scroll the page while the sheet stays pinned, and Settings is a drawer full
 * of fields.
 */
export function Sheet({ title, children, footer, onClose, onBack, tall = false, labelledBy }: {
  title: string; children: ReactNode; footer?: ReactNode; onClose: () => void; onBack?: () => void; tall?: boolean; labelledBy?: string;
}) {
  const [open, setOpen] = useState(true);
  const opener = useRef<Element | null>(document.activeElement);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (open) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timer = window.setTimeout(() => close.current(), reduced ? 100 : 320);
    return () => clearTimeout(timer);
  }, [open]);
  return <Drawer.Root open={open} onOpenChange={setOpen} autoFocus handleOnly>
    <Drawer.Portal>
      <Drawer.Overlay className="kinset-drawer-overlay" />
      <Drawer.Content className="kinset-drawer" data-tall={tall || undefined} aria-describedby={undefined} onCloseAutoFocus={event => {
        event.preventDefault();
        if (opener.current instanceof HTMLElement && document.contains(opener.current)) opener.current.focus({ preventScroll: true });
      }}>
        <Drawer.Handle className="kinset-drawer-handle" />
        <header className="sheet-head">
          {onBack && <button type="button" className="sheet-back" aria-label="Back" onClick={onBack}><ChevronLeft size={22}/></button>}
          <Drawer.Title id={labelledBy}>{title}</Drawer.Title>
          <Drawer.Close asChild><button type="button" className="sheet-close" aria-label={`Close ${title}`}><X size={22}/></button></Drawer.Close>
        </header>
        <div className="sheet-body" data-vaul-no-drag>{children}</div>
        {footer && <footer className="sheet-footer" data-vaul-no-drag>{footer}</footer>}
      </Drawer.Content>
    </Drawer.Portal>
  </Drawer.Root>;
}
export default Sheet;
