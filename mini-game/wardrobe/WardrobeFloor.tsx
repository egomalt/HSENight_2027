import { memo, useEffect, useRef, useState } from 'react';
import { newWardrobeRound, wardrobeItems } from './data';
import './wardrobe.css';

const assetUrls = import.meta.glob<string>('./assets/*.svg', { eager: true, query: '?url', import: 'default' });
const asset = (name: string) => assetUrls[`./assets/${name}`];
const ROUND_SECONDS = 90;
const SPOTS = ['Записка в кармане', 'Чек во внутреннем кармане', 'Значок на подкладке'] as const;
type Spot = 0 | 1 | 2;

type WardrobeFloorProps = {
  passed: boolean;
  onComplete: () => void;
  onClose: () => void;
};

const CensoredFact = memo(function CensoredFact({ text, revealed }: { text: string; revealed: boolean }) {
  const row = useRef<HTMLParagraphElement>(null);
  const pixelCanvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let active = true;
    const draw = () => {
      const element = row.current;
      const canvas = pixelCanvas.current;
      if (!element || !canvas || !active) return;
      const width = Math.ceil(element.clientWidth);
      const height = Math.ceil(element.clientHeight);
      if (!width || !height) return;

      // Draw the actual handwritten sentence, then sample it into large pixels.
      // Transparency stays transparent, so the paper remains visible between letters.
      const source = document.createElement('canvas');
      source.width = width * 2;
      source.height = height * 2;
      const ink = source.getContext('2d');
      if (!ink) return;
      ink.scale(2, 2);
      ink.font = '600 27px Caveat';
      ink.fillStyle = '#423653';
      ink.filter = 'blur(2.5px)';
      ink.textBaseline = 'top';
      const words = text.split(' ');
      const lines: string[] = [];
      let line = '';
      for (const word of words) {
        const next = line ? `${line} ${word}` : word;
        if (line && ink.measureText(next).width > width - 8) {
          lines.push(line);
          line = word;
        } else line = next;
      }
      if (line) lines.push(line);
      lines.forEach((value, index) => ink.fillText(value, 3, 3 + index * 27));

      const samples = document.createElement('canvas');
      samples.width = Math.max(1, Math.ceil(width / 11));
      samples.height = Math.max(1, Math.ceil(height / 11));
      const sampleInk = samples.getContext('2d');
      const output = canvas.getContext('2d');
      if (!sampleInk || !output) return;
      sampleInk.drawImage(source, 0, 0, samples.width, samples.height);
      canvas.width = width;
      canvas.height = height;
      output.clearRect(0, 0, width, height);
      output.imageSmoothingEnabled = false;
      output.drawImage(samples, 0, 0, width, height);
    };
    document.fonts.load('600 27px Caveat', text).then(draw).catch(draw);
    const observer = new ResizeObserver(draw);
    if (row.current) observer.observe(row.current);
    return () => { active = false; observer.disconnect(); };
  }, [text]);

  return <p className={`wardrobe-fact${revealed ? ' is-revealed' : ''}`} ref={row} aria-label={revealed ? undefined : 'Факт скрыт мозаикой'}>
    <span aria-hidden={!revealed}>{text}</span>
    <canvas ref={pixelCanvas} aria-hidden="true" />
  </p>;
});

function FoundObject({ item }: { item: keyof typeof wardrobeItems }) {
  const found = wardrobeItems[item];
  if (item.startsWith('receipt-')) {
    const [drink, detail] = found.detail.split(' · ');
    return <div className="wardrobe-find-receipt" key={item}>
      <strong>НОЧНОЙ КОФЕ</strong><span>ЧЕК ИЗ КАРМАНА</span><p>{drink}</p><small>{detail}</small><div className="wardrobe-receipt-rule" /><em>20 / 21 · 02 · 27</em>
    </div>;
  }
  if (item.startsWith('note-')) return <div className="wardrobe-find-note" key={item}><span>напомнить себе</span><p>{found.detail}</p><i aria-hidden="true">✳</i></div>;
  return <div className="wardrobe-find-pin" key={item}><span>ЗНАЧОК НА ПОДКЛАДКЕ</span><div><img src={asset(found.image)} alt="" /><p>{found.detail}</p></div></div>;
}

export function WardrobeFloor({ passed, onComplete, onClose }: WardrobeFloorProps) {
  const [round, setRound] = useState(newWardrobeRound);
  const [seconds, setSeconds] = useState(ROUND_SECONDS);
  const [mistakes, setMistakes] = useState(0);
  const [selectedCoat, setSelectedCoat] = useState<number | null>(null);
  const [selectedSpot, setSelectedSpot] = useState<Spot | null>(null);
  const [noteOpen, setNoteOpen] = useState(false);
  const [result, setResult] = useState<'ready' | 'playing' | 'won' | 'lost'>('ready');
  const [startFlash, setStartFlash] = useState(false);
  const [feedback, setFeedback] = useState(false);
  const [errorBurst, setErrorBurst] = useState<{ index: number; key: number } | null>(null);
  const noteTab = useRef<HTMLButtonElement>(null);
  const noteClose = useRef<HTMLButtonElement>(null);
  const zoomNote = useRef<HTMLButtonElement>(null);
  const itemClose = useRef<HTMLButtonElement>(null);
  const burstTimer = useRef<number | null>(null);
  const flashTimer = useRef<number | null>(null);
  const deadline = useRef(0);

  useEffect(() => () => {
    if (burstTimer.current !== null) window.clearTimeout(burstTimer.current);
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
  }, []);

  useEffect(() => {
    if (result !== 'playing') return;
    const interval = window.setInterval(() => {
      const current = Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000));
      setSeconds(value => value === current ? value : current);
    }, 200);
    return () => window.clearInterval(interval);
  }, [result]);

  useEffect(() => { if (seconds === 0 && result === 'playing' && !feedback) setResult('lost'); }, [seconds, result, feedback]);
  useEffect(() => { if (noteOpen) noteClose.current?.focus(); }, [noteOpen]);
  useEffect(() => { if (selectedSpot !== null && !noteOpen) itemClose.current?.focus(); }, [selectedSpot, noteOpen]);
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (noteOpen) { setNoteOpen(false); (selectedCoat === null ? noteTab : zoomNote).current?.focus(); }
      else if (selectedSpot !== null) setSelectedSpot(null);
      else if (selectedCoat !== null) closeCoat();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [noteOpen, selectedCoat, selectedSpot]);

  function openCoat(index: number) {
    setSelectedSpot(null);
    setSelectedCoat(index);
  }

  function closeCoat() {
    setSelectedCoat(null);
    setSelectedSpot(null);
  }

  function chooseCoat() {
    if (selectedCoat === null || result !== 'playing' || feedback) return;
    if (round.coats[selectedCoat].id === round.target.id) {
      closeCoat();
      setNoteOpen(false);
      setResult('won');
      return;
    }
    const nextMistakes = mistakes + 1;
    setMistakes(nextMistakes);
    deadline.current -= 10_000;
    setSeconds(Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000)));
    setErrorBurst({ index: selectedCoat, key: Date.now() });
    setFeedback(true);
    closeCoat();
    burstTimer.current = window.setTimeout(() => {
      burstTimer.current = null;
      setErrorBurst(null);
      setFeedback(false);
      if (nextMistakes >= 3) setResult('lost');
      else setNoteOpen(true);
    }, 850);
  }

  function startRound() {
    deadline.current = performance.now() + ROUND_SECONDS * 1000;
    setSeconds(ROUND_SECONDS);
    setResult('playing');
    setStartFlash(true);
    flashTimer.current = window.setTimeout(() => { setStartFlash(false); flashTimer.current = null; }, 700);
  }

  function restart() {
    if (burstTimer.current !== null) window.clearTimeout(burstTimer.current);
    if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    setRound(newWardrobeRound());
    deadline.current = 0;
    setSeconds(ROUND_SECONDS);
    setMistakes(0);
    closeCoat();
    setNoteOpen(false);
    setErrorBurst(null);
    setFeedback(false);
    setStartFlash(false);
    setResult('ready');
  }

  const inspected = selectedCoat === null ? null : round.coats[selectedCoat];
  const inspectedItem = inspected && selectedSpot !== null ? inspected.items[selectedSpot] : null;
  const timeText = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;

  return <div className={`wardrobe-screen${result === 'playing' ? ' is-running' : ''}${seconds <= 25 && result === 'playing' ? ' is-urgent' : ''}${feedback ? ' is-feedback' : ''}`}>
    <img className="wardrobe-room" src={asset('room.svg')} alt="" />
    <div className="wardrobe-crowd wardrobe-crowd-left" aria-hidden="true"><img src={asset('passing-student.svg')} alt="" /><img src={asset('passing-student.svg')} alt="" /></div>
    <div className="wardrobe-crowd wardrobe-crowd-right" aria-hidden="true"><img src={asset('passing-student.svg')} alt="" /><img src={asset('passing-student.svg')} alt="" /></div>
    <div className="wardrobe-topline">
      <button type="button" className="story-back wardrobe-back" onClick={onClose}>← К фасаду</button>
      <strong>Найди свою куртку</strong>
    </div>
    <div className="wardrobe-timer-track" aria-hidden="true"><span style={{ transform: `scaleX(${seconds / ROUND_SECONDS})` }} /></div>
    <div className="wardrobe-timer-hud" role="timer" aria-label={`До выхода ${seconds} секунд`}>
      <span>ДО ВЫХОДА</span>
      <strong className="wardrobe-clock" key={seconds}>{timeText}</strong>
      <div className="wardrobe-timer-hud-track" aria-hidden="true"><i style={{ transform: `scaleX(${seconds / ROUND_SECONDS})` }} /></div>
    </div>
    <span className="wardrobe-scene-label">ПОСЛЕ ДИСКОТЕКИ</span>
    <div className="wardrobe-coats" aria-label="Пять курток">
      {round.coats.map((coat, index) => <button key={coat.id} className="wardrobe-coat" type="button" style={{ left: `${9.2 + index * 16.2}%` }} onClick={() => openCoat(index)} disabled={result !== 'playing' || feedback} aria-label={`Осмотреть куртку ${index + 1}`}>
        <img src={asset('coat.svg')} alt="" /><span>{index + 1}</span>
      </button>)}
    </div>
    <button className="wardrobe-note-tab" ref={noteTab} type="button" onClick={() => setNoteOpen(true)} disabled={result !== 'playing' || feedback} aria-label="Открыть записку о владельце" aria-expanded={noteOpen}><span>записка</span></button>
    <div className="wardrobe-errors" aria-live="polite">ОШИБКИ {mistakes} / 3</div>
    <div className="wardrobe-edge-hit" aria-hidden="true" />
    {errorBurst && <div className="wardrobe-error-burst" key={errorBurst.key} style={{ left: `${15.5 + errorBurst.index * 16.2}%` }} role="status"><span>✕</span><strong>НЕ ТА КУРТКА</strong><small>−10 СЕК</small><i /><i /><i /><i /></div>}
    {startFlash && <div className="wardrobe-start-flash" aria-hidden="true" />}

    {inspected && result === 'playing' && <div className="wardrobe-zoom" role="dialog" aria-modal="true" aria-label={`Осмотр куртки ${selectedCoat! + 1}`}>
      <div className="wardrobe-zoom-top"><button type="button" onClick={closeCoat}>← К курткам</button><strong>КУРТКА {selectedCoat! + 1} / 05</strong><span>{timeText}</span></div>
      <div className="wardrobe-zoom-stage">
        <div className="wardrobe-zoom-coat"><img src={asset('coat.svg')} alt="Куртка крупным планом" />
          {SPOTS.map((label, index) => <button key={label} type="button" className={`wardrobe-object-target wardrobe-object-${index + 1}`} onClick={() => setSelectedSpot(index as Spot)} aria-label={`Осмотреть ${label}`}>
            {index === 2 ? <span className="wardrobe-object-pin" aria-hidden="true">✳</span> : <img src={asset(index === 0 ? 'note-run.svg' : 'receipt-americano.svg')} alt="" />}
            <span className="wardrobe-object-label" aria-hidden="true">{index === 0 ? 'ЗАПИСКА' : index === 1 ? 'ЧЕК' : 'ЗНАЧОК'}</span>
          </button>)}
        </div>
        <button ref={zoomNote} type="button" className="wardrobe-zoom-dossier" onClick={() => setNoteOpen(true)}>Досье ↗</button>
        <button type="button" className="wardrobe-choose" onClick={chooseCoat}>Забрать эту куртку ↗</button>
      </div>
      {inspectedItem && <div className="wardrobe-item-view" role="dialog" aria-modal="true" aria-label={SPOTS[selectedSpot!]}>
        <div className="wardrobe-zoom-top"><button type="button" onClick={() => setSelectedSpot(null)}>← К куртке</button><strong>{selectedSpot === 0 ? 'ЗАПИСКА' : selectedSpot === 1 ? 'ЧЕК' : 'ЗНАЧОК'}</strong><span>{timeText}</span></div>
        <div className="wardrobe-item-scene"><img className="wardrobe-item-ghost" src={asset('coat.svg')} alt="" /><div className={`wardrobe-item-focus is-${selectedSpot === 0 ? 'note' : selectedSpot === 1 ? 'receipt' : 'pin'}`}><FoundObject item={inspectedItem} /><button ref={itemClose} className="wardrobe-item-close" type="button" onClick={() => setSelectedSpot(null)} aria-label="Закрыть предмет" title="Закрыть">×</button></div></div>
      </div>}
    </div>}

    <div className={`wardrobe-scrim wardrobe-note-overlay${noteOpen ? ' is-open' : ''}`} aria-hidden={!noteOpen} onMouseDown={event => { if (event.target === event.currentTarget) setNoteOpen(false); }}>
      <section className="wardrobe-note" role="dialog" aria-modal={noteOpen} aria-label="Записка о владельце">
        <button type="button" className="wardrobe-note-close" ref={noteClose} onClick={() => { setNoteOpen(false); (selectedCoat === null ? noteTab : zoomNote).current?.focus(); }} aria-label="Закрыть записку">×</button>
        <div className="wardrobe-note-person"><img src={asset(round.target.avatar)} alt="" /><div><span>ищем куртку</span><strong>{round.target.name}</strong></div></div>
        <div className="wardrobe-facts">{round.target.facts.map((fact, index) => <CensoredFact key={fact} text={fact} revealed={index === 0 || mistakes >= index} />)}</div>
      </section>
    </div>

    {result === 'ready' && <div className="wardrobe-scrim wardrobe-start" role="dialog" aria-modal="true" aria-label="Начало игры">
      <div className="wardrobe-start-card"><span>ЭТАЖ 01 / 05</span><h2>Гардероб закрывается.</h2><p>Найди свою куртку, пока толпа не вышла из лицея.</p><div className="wardrobe-start-rules"><b>01:30</b><b>3 ошибки</b></div><button type="button" onClick={startRound}>Начать ↗</button></div>
    </div>}

    {(result === 'won' || result === 'lost') && <div className={`wardrobe-scrim wardrobe-result${result === 'won' ? ' is-win' : ''}`} role="dialog" aria-modal="true" aria-label={result === 'won' ? 'Куртка найдена' : 'Попытка закончилась'}>
      {result === 'won' && <div className="wardrobe-confetti" aria-hidden="true">{Array.from({ length: 48 }, (_, index) => <i key={index} style={{ left: `${(index * 37 + 11) % 100}%`, animationDelay: `-${((index * 13) % 39) / 10}s`, animationDuration: `${2.9 + ((index * 7) % 16) / 10}s` }} />)}</div>}
      <div className={`wardrobe-result-card${result === 'won' ? ' is-win' : ''}`}><span>{result === 'won' ? 'КУРТКА НАЙДЕНА' : mistakes >= 3 ? 'ТРИ ОШИБКИ' : 'ВРЕМЯ ВЫШЛО'}</span>{result === 'won' && <div className="wardrobe-win-emblem" aria-hidden="true"><img src={asset('coat.svg')} alt="" /><b>✓</b></div>}<h2>{result === 'won' ? 'Это она!' : 'Толпа уже у выхода.'}</h2>{result === 'won' && <p>Успел до того, как гардероб опустел.</p>}<button type="button" onClick={result === 'won' ? (passed ? onClose : onComplete) : restart}>{result === 'won' ? 'К фасаду ↗' : 'Попробовать ещё раз ↗'}</button></div>
    </div>}
  </div>;
}
