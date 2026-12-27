import { previewHref } from '../preview';
import { useEffect, useRef, useState } from 'react';
import signature from '../afisha/signature.svg';

const links = [
  ['/', 'Главная'],
  ['/schedule', 'Расписание'],
] as const;

export function PosterTopbar({
  current,
}: {
  current?: '/' | '/account' | '/schedule' | '/help' | '/account/activities';
}) {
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
    const desktop = window.matchMedia('(min-width: 931px)');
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
    <header className="afisha-header" ref={header}>
      <div className="wrap bar">
        <a className="logo" href="/" aria-label="26PM, главная">
          <img src={signature} width="68" height="56" alt="26PM" />
        </a>
        <nav id="nav" className={open ? 'show' : ''} aria-label="Разделы">
          {links.map(([href, label]) => (
            <a key={href} href={previewHref(href)} aria-current={current === href ? 'page' : undefined}>
              {label}
            </a>
          ))}
        </nav>
        <a
          className="user"
          href="/account"
          aria-current={location.pathname.startsWith('/account') ? 'page' : undefined}
        >
          Личный кабинет
        </a>
        <button
          ref={toggle}
          className="menubtn"
          aria-label="Меню"
          aria-controls="nav"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <i />
          <i />
        </button>
      </div>
    </header>
  );
}
