import { useState } from 'react';

const links = [
  ['/', 'Главная'],
  ['/schedule', 'Расписание'],
  ['/game', 'Мини-игра'],
  ['/about', 'О событии'],
] as const;

export function SiteHeader({ route }: { route: string }) {
  const [menuOpen, setMenuOpen] = useState(false);
  return (
    <header className="site-header">
      <a className="brand" href="/" aria-label="26PM — на главную">26PM<span className="brand-dot">.</span></a>
      <button
        className="menu-toggle"
        type="button"
        aria-label={menuOpen ? 'Закрыть меню' : 'Открыть меню'}
        aria-controls="site-nav"
        aria-expanded={menuOpen}
        onClick={() => setMenuOpen(value => !value)}
      ><span /><span /></button>
      <nav className={`site-nav${menuOpen ? ' is-open' : ''}`} id="site-nav" aria-label="Основное меню">
        {links.map(([href, label]) => <a key={href} href={href} aria-current={route === href ? 'page' : undefined}>{label}</a>)}
      </nav>
    </header>
  );
}

export function SiteFooter() {
  return <footer className="site-footer"><span>Ночь Солянки · 20—21.02.2027</span><span>МатИнфо × МатФиз · 26PM</span></footer>;
}

export function FacadePicture({ className = '' }: { className?: string }) {
  return (
    <picture className={className}>
      <source media="(max-width: 700px)" srcSet="/assets/facade-front-mobile.webp" />
      <img src="/assets/facade-front-desktop.webp" alt="Ночной лицей с центральным входом и пятью этажами." fetchPriority="high" />
    </picture>
  );
}
