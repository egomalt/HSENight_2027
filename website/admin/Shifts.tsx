import { roomTitle } from '../roomTitle';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { accountKey, draftKey, instant, readPlan, roles, rooms, sample, type Role, type Shift } from '../shifts/model';
import { ShiftView } from '../shifts/ShiftView';
import './shifts-admin.css';

type Person = { id:number; name:string; team_role:Role; account_email?:string; account_username?:string; assignment?:string };
type Settings = Record<string,{access:string}>;
const identity = (p:Person)=>p.account_username || p.account_email || '';
const demo:Person={id:0,name:'Аня · пример',team_role:'volunteer'};
const saved=(person:Person)=>readPlan(draftKey(person.id))?.shifts ?? (person.id===0?sample.shifts:[]);
const empty:Shift={start:'',end:'',room:'',task:''};

function Editor({ person, settings, refresh, edit }: { person:Person; settings:Settings; refresh:()=>void; edit:()=>void }) {
  const [shifts,setShifts]=useState(()=>saved(person));
  const [editing,setEditing]=useState<number|null>(null);
  const [draft,setDraft]=useState(empty);
  const [error,setError]=useState('');
  const [preview,setPreview]=useState(false);
  function store(next:Shift[]) {
    const key=draftKey(person.id);
    try {
      localStorage.setItem(key,JSON.stringify({role:person.team_role,shifts:next}));
      if (import.meta.env.DEV && identity(person)) {
        const link=accountKey(identity(person));
        if (next.length) localStorage.setItem(link,key);
        else localStorage.removeItem(link);
      }
    } catch {setError('Браузер не смог сохранить программу.');return;}
    setShifts(next); setEditing(null); setError(''); refresh();
  }
  function save() {
    const a=instant(draft.start), b=instant(draft.end);
    if (!(a<b)) return setError('Конец смены должен быть позже начала.');
    const room=rooms.find(r=>r.name===draft.room);
    if (!room || (settings[room.name]?.access ?? room.access)==='blocked') return setError('Выбери доступное помещение.');
    if (!draft.task.trim()) return setError('Укажи задачу на посту.');
    const rest=shifts.filter((_,i)=>i!==editing);
    const clash=rest.find(s=>instant(s.start)<b && instant(s.end)>a);
    if (clash) return setError('Уже есть пост «'+roomTitle(clash.room)+'» с '+clash.start+' до '+clash.end+'.');
    store([...rest,{...draft,task:draft.task.trim()}].sort((x,y)=>instant(x.start)-instant(y.start)));
  }
  function open(i:number) {
    setDraft(shifts[i]??{...empty,start:shifts.at(-1)?.end??''});
    setEditing(i);setError('');setPreview(false);
  }
  return <div className="shift-editor">
    <h2>{person.name}</h2>
    <p>{roles[person.team_role]} · {identity(person)|| (person.id?'Аккаунт не привязан':'Демонстрационная программа')}</p>
    {person.assignment && <p>{person.assignment}</p>}
    <div className="actions">
      <button className="primary" onClick={()=>open(-1)} disabled={editing!==null}>Добавить пост</button>
      <button disabled={editing!==null} onClick={()=>setPreview(!preview)}>{preview?'К редактору':'Как видит сотрудник'}</button>
      {!!person.id && <button onClick={edit}>Карточка человека</button>}
    </div>
    {preview ? <ShiftView settings={settings} name={person.name} plan={{role:person.team_role,shifts}}/> : <>
      {editing!==null && <form onSubmit={e=>{ e.preventDefault();save(); }}>
        {(['start','end'] as const).map(field=><label key={field}>{field==='start'?'Начало':'Конец'} · {draft[field] && draft[field]<'12:00'?'21':'20'} фев.
          <input required type="time" value={draft[field]} onChange={e=>setDraft({...draft,[field]:e.target.value})}/></label>)}
        <label>Место<select required value={draft.room} onChange={e=>setDraft({...draft,room:e.target.value})}>
          <option value="">Выбери пост</option>
          {rooms.map(r=><option key={r.name} value={r.name} disabled={(settings[r.name]?.access??r.access)==='blocked'}>{r.floor} этаж · {roomTitle(r.name)}</option>)}
        </select></label>
        <label>Задача<input required maxLength={300} value={draft.task} onChange={e=>setDraft({...draft,task:e.target.value})} placeholder="Что нужно сделать на посту"/></label>
        <div className="actions"><button className="primary">Сохранить</button><button type="button" onClick={()=>{setEditing(null);setError('')}}>Отмена</button></div>
      </form>}
      {error && <p role="alert">{error}</p>}
      {!shifts.length && editing===null && <p>Постов пока нет. Добавь время, место и задачу.</p>}
      {shifts.map((s,i)=><article key={s.start}>
        <div><b>{s.start} – {s.end} · {s.start<'12:00'?'21':'20'} фев.</b>
          <h3>{roomTitle(s.room)} · {rooms.find(r=>r.name===s.room)?.floor} этаж</h3>{s.task}</div>
        <div className="actions"><button disabled={editing!==null} onClick={()=>open(i)}>Изменить</button>
        <button disabled={editing!==null} className="danger" onClick={()=>{if(confirm('Удалить пост «'+roomTitle(s.room)+'»?'))store(shifts.filter((_,j)=>i!==j))}}>Удалить</button></div>
      </article>)}
    </>}
  </div>;
}

function Planner({people,settings,openPerson}:{people:Person[];settings:Settings;openPerson:(p:Person|null)=>void}) {
  const [key,choose]=useState(people[0]?.id??0);
  const [query,search]=useState('');
  const [,refresh]=useState(0);
  const team=[...people,demo];
  const selected=team.find(p=>p.id===key)??team[0];
  const visible=team.filter(p=>[p.name,identity(p),roles[p.team_role]].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <>
    <div className="roster-head"><p className="section-intro">Черновики постов хранятся только в этом браузере. Время московское.</p>
    <button className="primary" onClick={()=>openPerson(null)}>Добавить человека</button></div>
    <div className="shift-grid"><div className="shift-team">
      <input type="search" aria-label="Поиск по команде" placeholder="Имя, логин или роль" value={query} onChange={e=>search(e.target.value)}/>
      {visible.map(p=><button key={p.id} aria-pressed={p.id===selected.id} onClick={()=>choose(p.id)}>
        <strong>{p.name}</strong><span>{roles[p.team_role]} · Постов — {saved(p).length}</span>
      </button>)}
      {!visible.length && <p>Никого не нашли</p>}
    </div>
    <Editor key={selected.id} person={selected} settings={settings} refresh={()=>refresh(n=>n+1)} edit={()=>openPerson(selected)}/>
    </div>
  </>;
}

const root=createRoot(document.getElementById('shifts')!);
let version=0;
export async function loadShifts(api:(path:string)=>Promise<{people:Person[];hasMore:boolean;roomSettings:Settings}>,openPerson:(p:Person|null)=>void) {
  const request=++version;
  try {
    const people:Person[]=[];
    for (const role of Object.keys(roles)) {
      for(let offset=0;;offset+=50){
        const page=await api('/api/admin/people?role='+role+'&offset='+offset);
        people.push(...page.people);
        if (!page.hasMore) break;
      }
    }
    const {roomSettings}=await api('/api/admin/schedule');
    if(request!==version) return;
    if(import.meta.env.DEV) {
      // Refresh local links after a person changes role or gets an account.
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith(accountKey(''))) localStorage.removeItem(key);
      }
      for (const person of people) {
        const key=draftKey(person.id);
        const plan=readPlan(key);
        if (!plan?.shifts.length || !identity(person)) continue;
        if (plan.role!==person.team_role) localStorage.setItem(key,JSON.stringify({...plan,role:person.team_role}));
        localStorage.setItem(accountKey(identity(person)),key);
      }
    }
    root.render(<Planner people={people} settings={roomSettings} openPerson={openPerson}/>);
  } catch(e) {if(request===version) root.render(<p role="alert">{(e as Error).message}</p>);}
}
