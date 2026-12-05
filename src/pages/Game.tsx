import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { FacadePicture } from '../components/SiteChrome';

const FLOORS = [1, 2, 3, 4, 5] as const;
type Floor = typeof FLOORS[number];
const STORAGE_KEY = 'solyanka-floors-v1';
const desktopCutoffs = [73, 60, 47, 34, 19, 19];
const mobileCutoffs = [65, 57, 49, 42, 34, 34];

function requestedFloor(): Floor {
  const query = new URLSearchParams(window.location.search);
  const value = Number(query.get('floor') ?? query.get('window'));
  return FLOORS.includes(value as Floor) ? value as Floor : 1;
}

function savedFloors(): Floor[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    if (!Array.isArray(stored)) return [];
    const completed: Floor[] = [];
    for (const floor of FLOORS) {
      if (!stored.includes(floor)) break;
      completed.push(floor);
    }
    return completed;
  } catch {
    return [];
  }
}

type FloorStoryProps = {
  floor: Floor;
  locked: boolean;
  passed: boolean;
  onComplete: (floor: Floor) => void;
  onClose: () => void;
};

function FloorStory({ floor, locked, passed, onComplete, onClose }: FloorStoryProps) {
  if (floor === 1) {
    return <>
      <div className="story-visual"><img src="/assets/disco-corridor.webp" alt="Пустой ночной коридор с диско-шаром" /></div>
      <div className="story-caption">
        <span className="story-number">ЭТАЖ 01 / 05</span>
        <div><h2>Пока играет свет</h2><p>В пустом коридоре медленно вращается диско-шар. Музыка ещё не началась, а её отражения уже добрались до каждой двери.</p></div>
        <div className="floor-actions">
          <label className="complete-check"><input type="checkbox" className="floor-complete" checked={passed} disabled={passed} onChange={event => { if (event.target.checked) onComplete(floor); }} /><span>Задание пройдено</span></label>
          <button type="button" className="story-back" onClick={onClose}>← К фасаду</button>
        </div>
      </div>
    </>;
  }
  return <div className="blank-floor">
    <button type="button" className="story-back blank-back" onClick={onClose}>← К фасаду</button>
    <label className="complete-check blank-check"><input type="checkbox" className="floor-complete" checked={passed} disabled={passed || locked} onChange={event => { if (event.target.checked) onComplete(floor); }} /><span>Задание пройдено</span></label>
  </div>;
}

export function Game() {
  const [completed, setCompleted] = useState<Floor[]>(savedFloors);
  const [selected, setSelected] = useState<Floor>(requestedFloor);
  const [activeFloor, setActiveFloor] = useState<Floor | null>(null);
  const [shutterKey, setShutterKey] = useState(0);
  const [message, setMessage] = useState('Начни с первого этажа');
  const timer = useRef<number | null>(null);
  const opening = useRef(false);
  const storyRef = useRef<HTMLDivElement>(null);
  const unlocked = Math.min(completed.length + 1, 5);

  useEffect(() => () => { if (timer.current !== null) window.clearTimeout(timer.current); }, []);
  useEffect(() => {
    if (activeFloor !== null) storyRef.current?.querySelector<HTMLButtonElement>('.story-back')?.focus();
  }, [activeFloor]);

  function focusFloor(floor: Floor) {
    window.requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`.floor-zone[data-floor="${floor}"]`)?.focus());
  }

  function closeFloor() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    opening.current = false;
    setActiveFloor(null);
    setMessage(completed.length === 5 ? 'Все пять этажей пройдены' : `Открыт этаж ${unlocked}`);
    focusFloor(selected);
  }

  function completeFloor(floor: Floor) {
    if (completed.includes(floor) || floor > unlocked) return;
    const nextCompleted = [...completed, floor];
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(nextCompleted)); } catch { /* Browser storage is optional. */ }
    setCompleted(nextCompleted);
    const next = Math.min(floor + 1, 5) as Floor;
    setSelected(next);
    window.history.replaceState(null, '', `/game?floor=${next}`);
    setActiveFloor(null);
    opening.current = false;
    setMessage(nextCompleted.length === 5 ? 'Все пять этажей пройдены' : `Открыт этаж ${next}`);
    focusFloor(next);
  }

  function openFloor(floor: Floor) {
    if (opening.current) return;
    opening.current = true;
    setSelected(floor);
    window.history.replaceState(null, '', `/game?floor=${floor}`);
    setShutterKey(value => value + 1);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setActiveFloor(floor);
      setMessage(floor > unlocked ? `Сначала пройди этаж ${unlocked}` : `Этаж ${floor} из 5`);
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 150);
  }

  function resetProgress() {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    opening.current = false;
    try { localStorage.removeItem(STORAGE_KEY); } catch { /* Browser storage is optional. */ }
    setCompleted([]);
    setSelected(1);
    setActiveFloor(null);
    setShutterKey(0);
    setMessage('Прогресс сброшен. Начни с первого этажа');
    window.history.replaceState(null, '', '/game?floor=1');
  }

  const censorStyle = {
    '--desktop-bottom': `${desktopCutoffs[completed.length]}%`,
    '--mobile-bottom': `${mobileCutoffs[completed.length]}%`,
    opacity: completed.length === 5 ? 0 : 1,
  } as CSSProperties;

  return <main className="game-page" aria-label="Мини-игра">
    <div className="game-frame" id="game-frame">
      <div className="facade-stage" id="facade-stage" hidden={activeFloor !== null}>
        <FacadePicture className="game-picture" />
        <div className="facade-lights" aria-hidden="true"><span className="window-glow glow-1" /><span className="window-glow glow-2" /><span className="window-glow glow-3" /></div>
        <div className="wet-reflections" aria-hidden="true"><span /><span /><span /></div>
        <div className="building-censor" id="building-censor" aria-hidden="true" style={censorStyle}>
          <picture><source media="(max-width: 700px)" srcSet="/assets/facade-front-mobile-censored.webp" /><img src="/assets/facade-front-desktop-censored.webp" alt="" /></picture>
        </div>
        <div className="floor-zones" id="floor-zones" aria-label="Этажи игры">
          {FLOORS.map(floor => {
            const locked = floor > unlocked;
            const passed = completed.includes(floor);
            const state = locked ? 'скрыт' : passed ? 'пройден' : 'открыт';
            return <button key={floor} type="button" className={`floor-zone floor-zone-${floor} ${locked ? 'is-locked' : 'is-open'}${passed ? ' is-passed' : ''}${floor === selected ? ' is-selected' : ''}`} data-floor={floor} aria-label={`Этаж ${floor}: ${state}`} onClick={() => openFloor(floor)}>
              <span className="floor-zone-label">ЭТАЖ 0{floor}</span><span className="floor-zone-state">{state}</span>
            </button>;
          })}
        </div>
      </div>
      <div className="story-stage" id="story-stage" ref={storyRef} hidden={activeFloor === null}>
        {activeFloor !== null && <FloorStory floor={activeFloor} locked={activeFloor > unlocked} passed={completed.includes(activeFloor)} onComplete={completeFloor} onClose={closeFloor} />}
      </div>
      <div className={`shutter${shutterKey ? ' flash' : ''}`} key={shutterKey} id="shutter" aria-hidden="true"><span /><span /></div>
    </div>
    <div className="game-bar">
      <div className="game-bar-progress"><span className="game-progress" id="game-progress" aria-live="polite">{completed.length} / 5</span><button type="button" className="game-reset" id="game-reset" aria-label="Сбросить прогресс" onClick={resetProgress}><span className="reset-long">Сбросить прогресс</span><span className="reset-short">Сбросить</span></button></div>
      <span className="game-instruction" id="game-instruction" aria-live="polite">{message}</span>
      <a href="/schedule" className="game-schedule">Расписание <span aria-hidden="true">↗</span></a>
    </div>
  </main>;
}
