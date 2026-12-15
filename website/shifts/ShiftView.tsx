import { useEffect, useRef, useState } from 'react';
import { roomTitle } from '../roomTitle';
import { floors, rooms, roles, instant, type Plan } from './model';
import './shifts.css';

type AccessSettings = Record<string, { access: string }>;

function Floor({ room, settings }: { room: string; settings?: AccessSettings }) {
  const level = rooms.find(r => r.name === room)?.floor;
  const viewport = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(false);
  useEffect(() => {
    const box = viewport.current;
    const mark = box?.querySelector('.post-mark rect');
    if (!box || !mark) return;
    const center = () => {
      const area = mark.getBoundingClientRect();
      box.scrollLeft += area.left - box.getBoundingClientRect().left + (area.width - box.clientWidth) / 2;
    };
    center();
    const observer = new ResizeObserver(center);
    observer.observe(box);
    return () => observer.disconnect();
  }, [room, zoom]);
  if (!level) return null;
  return <figure className="post-map">
    <figcaption>
      <strong>{level} этаж</strong>
      <button type="button" onClick={()=>setZoom(!zoom)} aria-pressed={zoom}>
        <svg width="16" height="16" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
          <circle cx="8" cy="8" r="6"/><path d="M12.5 12.5L18 18 M5 8H11"/>{!zoom && <path d="M8 5V11"/>}
        </svg>{zoom?'Уместить':'Увеличить'}
      </button>
    </figcaption>
    <div ref={viewport} tabIndex={0} className="post-scroll" data-zoom={zoom}>
      <svg viewBox="0 0 840 336" role="img" aria-label={roomTitle(room) + ', этаж ' + level}>
        {floors[level].map(({ bounds:[x,y,right,bottom], name, label, kind, access },i) => {
          const w=right-x, h=bottom-y, cx=x+w/2, cy=y+h/2;
          const stairs=kind==='stairs';
          const vertical = stairs || (w < 62 && h > w);
          const text = label || name || '';
          const mode = name ? settings?.[name]?.access ?? access : kind;
          return <g key={i} data-access={mode} className={name===room ? 'post-mark' : kind}>
            <rect x={x} y={y} width={w} height={h}/>
            {stairs && Array.from({length:13},(_,j)=>
              <path key={j} d={`M${x+8} ${y+16+j*11}h10 M${right-18} ${y+16+j*11}h10`}/>)}
            <text x={cx} y={cy} transform={vertical ? 'rotate(-90 '+cx+' '+cy+')' : undefined}
              fontSize={stairs?15:Math.min(21, (vertical?h:w)*1.5/(text.length+1))}>{text}</text>
          </g>;
        })}
      </svg>
    </div>
    <div className="post-legend">
      <span>Мой пост</span><span>Только персонал</span><span>Закрыто</span>
    </div>
  </figure>;
}

export function ShiftView({ plan, name, settings }: { plan:Plan; name:string; settings?:AccessSettings }) {
  const [now,setNow] = useState(Date.now);
  const [selected, select] = useState<number|null>(null);
  const { shifts }=plan;
  const next=shifts.findIndex(s=>instant(s.end)>now);
  const index=selected ?? (next<0 ? shifts.length-1 : next);
  const post=shifts[index];
  useEffect(()=>{
    const boundary = shifts.flatMap(s=>[instant(s.start),instant(s.end)]).find(t=>t>now);
    if (!boundary) return;
    const timer=setTimeout(()=>setNow(Date.now()), Math.min(boundary-now, 86400000));
    return ()=>clearTimeout(timer);
  },[now, shifts]);
  return <section className="post-view">
    <header>
      <div><small>{roles[plan.role]} · {name}</small><h1>Мои посты</h1></div>
      <small>20–21 февраля · МСК</small>
    </header>
    {!post ? <p>Посты пока не назначены.</p> : <div className="post-layout">
      <div className="post-list">{shifts.map((s,i)=>{
        const done=instant(s.end)<=now;
        const status=done?'Завершён':instant(s.start)<=now?'Сейчас':i===next?'Дальше':'';
        return <button type="button" key={s.start} aria-pressed={i===index} onClick={()=>select(i===next?null:i)}>
          <small>{s.start} – {s.end}<b>{status}</b></small>
          <strong>{roomTitle(s.room)}</strong>
        </button>;
      })}</div>
      <div className="post-detail" aria-live="polite">
        <Floor room={post.room} settings={settings}/>
        <p>{post.task}</p>
      </div>
    </div>}
  </section>;
}
