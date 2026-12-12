import { previewHref } from '../preview';
import { useEffect, useRef, useState } from 'react';
import './poster-topbar.css';

const links = [
  ['/', 'Главная'],
  ['/schedule', 'Расписание'],
] as const;

export function PosterTopbar({ current }: { current?: '/' | '/account' | '/schedule' | '/help' | '/account/activities' }) {
  const [open, setOpen] = useState(false);
  const [pastTop, setPastTop] = useState(false);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (current !== '/') return;
    const update = () => setPastTop(window.scrollY > 24);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [current]);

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
    <header className="poster-topbar" ref={header} data-over-cover={current === '/' && !pastTop && !open}>
      <button ref={toggle} type="button" className="poster-toggle" aria-controls="poster-links"
        aria-expanded={open} onClick={() => setOpen(value => !value)}>
        Меню <span aria-hidden="true" />
      </button>
      <nav className="poster-nav" id="poster-links" aria-label="Основная навигация" data-open={open}>
        {links.map(([href, label]) => (
          <a key={href} href={previewHref(href)} aria-current={href === current ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <a className="poster-account" href={previewHref('/account/profile')} aria-label="Личный кабинет" title="Личный кабинет"
        aria-current={location.pathname === '/account/profile' ? 'page' : undefined}>
        <span className="poster-account-icon" aria-hidden="true" />
      </a>
    </header>
  );
}
