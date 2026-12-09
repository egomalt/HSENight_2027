import { useEffect, useRef, useState } from 'react';
import './poster-topbar.css';

const links = [
  ['/', 'Главная'],
  ['/schedule', 'Расписание'],
  ['/game', 'Мини-игра'],
] as const;

export function PosterTopbar({ current }: { current: '/' | '/account' }) {
  const [open, setOpen] = useState(false);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent | FocusEvent) {
      if (event.target instanceof Node && !header.current?.contains(event.target)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        toggle.current?.focus();
      }
    }
    const desktop = window.matchMedia('(min-width: 40rem)');
    const onResize = () => setOpen(false);
    desktop.addEventListener('change', onResize);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      desktop.removeEventListener('change', onResize);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <header className="poster-topbar" ref={header}>
      <button ref={toggle} type="button" className="poster-toggle" aria-controls="poster-links"
        aria-expanded={open} onClick={() => setOpen(value => !value)}>
        Меню <span aria-hidden="true" />
      </button>
      <nav className="poster-nav" id="poster-links" aria-label="Основная навигация" data-open={open}>
        {links.map(([href, label]) => (
          <a key={href} href={href} aria-current={href === current ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <a className="poster-account" href="/account" aria-label="Заявка" title="Заявка"
        aria-current={current === '/account' ? 'page' : undefined}>
        <span className="poster-account-icon" aria-hidden="true" />
      </a>
    </header>
  );
}
