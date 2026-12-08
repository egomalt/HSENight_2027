import './poster-topbar.css';

const links = [
  ['/', 'Главная'],
  ['/schedule', 'Расписание'],
  ['/game', 'Мини-игра'],
] as const;

export function PosterTopbar({ current }: { current: '/' | '/account' }) {
  return (
    <div className="poster-topbar">
      <nav className="poster-nav" aria-label="Основная навигация">
        {links.map(([href, label]) => (
          <a key={href} href={href} aria-current={href === current ? 'page' : undefined}>
            {label}
          </a>
        ))}
      </nav>
      <a className="poster-account" href="/account" aria-current={current === '/account' ? 'page' : undefined}>
        Заявка
      </a>
    </div>
  );
}
