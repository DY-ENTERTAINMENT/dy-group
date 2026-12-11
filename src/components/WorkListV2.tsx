import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { NotificationDot } from './NotificationDot';
import { NotificationTargetDot, SeenResourceNotifications, useAuthoritativeNotifications, useNotificationSource, type NotificationSignal } from './NotificationState';
import type { WorkCategory as Category } from '../services/work-list-v2.service';
import { PeoplePicker, SharedSummary, StaffOverview, WorkDetails, WorkDialog } from './WorkListCollaboration';
import { WorkListTaskEditor } from './WorkListTaskEditor';
import { addFeedback, assignmentStatus, canManage, employeeName, emptyPeople, followsReadCursor, formatTime, inbox, isUnread, peopleWithAccess, permitted, preserveIncoming, readyFor, removesLastUnconfirmed, requiresConfirmation, setPeople, workType,
  type Assignment, type CollaborationPreview, type Data, type Employee, type People, type Progress, type Task, type WorkListSaveOptions, type WorkStatus, type WorkType } from './work-list-collaboration';
import { Check, ClipboardList, Clock, Users, ChevronDown, ChevronRight, Folder, FolderPlus, GripVertical, MessageSquare, MoreHorizontal, Plus, RefreshCw, X } from 'lucide-react';

type Drag = { type: 'outer' | 'task' | 'sub'; id: string; taskId?: string };
const uid = () => crypto.randomUUID();
const todayMalaysia = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const emptyData: Data = { categories: [], tasks: [], outer: [] };
function reorder<T>(arr:T[], from:number, to:number) { const copy = [...arr]; if (from < 0 || to < 0 || from === to) return copy; const [item] = copy.splice(from,1); copy.splice(to,0,item); return copy; }

type Backend = {
  load: (options?: { accept: () => boolean }) => Promise<{ data: Data; revision: string; collaboration?: CollaborationPreview }>;
  save: (before: Data, after: Data, revision: string, options?: WorkListSaveOptions) => Promise<string>;
  collaborationVersion?: (id: string) => string;
};
const workTypes = [['all','全部工作'],['personal','个人工作'],['published','我发布的'],['assigned','分配给我'],['shared','共享给我']] as const;

function needsAssignedWork(task: Task, actor: Employee) {
  return !task.done && task.collaboration?.assignments.some(item =>
    item.employee === actor.id && item.canView !== false && !item.confirmation && item.progress < 100) === true;
}

export function WorkListV2({ backend, collaboration: previewOverride }: { backend: Backend; collaboration?: CollaborationPreview }) {
  const authoritativeNotifications = useAuthoritativeNotifications();
  const [serverCollaboration, setServerCollaboration] = useState<CollaborationPreview>();
  const preview = previewOverride ?? serverCollaboration;
  const preferenceOwner = useRef(previewOverride?.actor.id);
  const notificationActor = useRef<string>();
  const [data,renderData] = useState<Data>(emptyData);
  const current = useRef<Data>(emptyData);
  const revision = useRef('0');
  const confirmed = useRef<Data>(emptyData);
  const pending = useRef<Promise<void>>(Promise.resolve());
  const failed = useRef(false);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const pendingCount = useRef(0);
  const [error,setError] = useState('');
  const refreshing = useRef(false);
  const backgroundRefresh = useRef(() => {});
  const reload = useCallback(async (background = false) => {
    if (refreshing.current) return;
    refreshing.current = true;
    if (!background) setLoading(true);
    try {
      await pending.current;
      const before = current.current;
      const accept = () => !failed.current && !pendingCount.current && current.current === before && !drag.current;
      const loaded = await backend.load(background ? { accept } : undefined);
      if (background && !accept()) return;
      const context = loaded.collaboration;
      if (!previewOverride && preferenceOwner.current !== context?.actor.id) {
        preferenceOwner.current = context?.actor.id;
        setFilter(context?.preferences.status ?? 'open');
        setTypeFilter(context?.preferences.type ?? 'all');
        setDirectory([]);
      }
      setServerCollaboration(context);
      setDetailDialog(id => loaded.data.tasks.some(task => task.id === id && task.collaboration) ? id : null);
      const actor = previewOverride?.actor ?? context?.actor;
      const previousActor = notificationActor.current;
      const previous = new Map(before.tasks.map(task => [task.id, task.collaboration]));
      const next = actor && previousActor === actor.id ? {
        ...loaded.data,
        tasks: loaded.data.tasks.map(task => task.collaboration && permitted(task.collaboration, actor)
          ? { ...task, collaboration: preserveIncoming(task.collaboration, previous.get(task.id), actor) } : task),
      } : loaded.data;
      notificationActor.current = actor?.id;
      current.current=next; confirmed.current=next; revision.current=loaded.revision; renderData(next); failed.current=false; setError('');
    }
    catch(e) { if (!background) setError(e instanceof Error ? e.message : '读取工作清单失败，请稍后重试。'); }
    finally {
      refreshing.current = false;
      if (!background) setLoading(false);
    }
  }, [backend, previewOverride]);
  function setData(update: Data | ((old:Data)=>Data), options?: WorkListSaveOptions): Promise<boolean> {
    if (failed.current || loading) return Promise.resolve(false);
    const before=current.current;
    const next=typeof update==='function'?update(before):update;
    if(next===before || JSON.stringify(next)===JSON.stringify(before)) return Promise.resolve(false);
    current.current=next; renderData(next); pendingCount.current++; setSaving(true);
    const saved = pending.current.then(async()=>{
      if(failed.current) return false;
      try { revision.current = await backend.save(before,next,revision.current,options); confirmed.current=next; return true; }
      catch(e) { failed.current=true; current.current=confirmed.current; renderData(confirmed.current); setError('本次更改未保存，已恢复至上次保存状态：'+(e instanceof Error ? e.message : '保存失败')+'。请刷新并重新操作。'); return false; }
    }).finally(()=>{ pendingCount.current--; if (!pendingCount.current) setSaving(false); });
    pending.current = saved.then(() => {});
    return saved;
  }
  const [filter,setFilter] = useState<WorkStatus>(preview?.preferences.status ?? 'open');
  const [typeFilter,setTypeFilter] = useState<WorkType>(preview?.preferences.type ?? 'all');
  const [people,setPeopleDraft] = useState<People>(emptyPeople);
  const [directory,setDirectory] = useState<Employee[]>([]);
  const [directoryError,setDirectoryError] = useState('');
  const [accessError,setAccessError] = useState('');
  const pickerEmployees = [...new Map([...(preview?.employees ?? []), ...directory].map(person => [person.id, person])).values()];
  const [access,setAccess] = useState<{ task?: string; category?: string; selected: string[]; review: boolean } | null>(null);
  const [detailDialog,setDetailDialog] = useState<string | null>(null);
  const [completion,setCompletion] = useState<{ task: string; item: Assignment; reviewRevision?: string } | null>(null);
  const [overview,setOverview] = useState(false);
  useEffect(() => { preview?.savePreferences(filter, typeFilter); }, [preview, filter, typeFilter]);
  const [closed,setClosed] = useState<string[]>([]);
  const [expanded,setExpanded] = useState<string[]>([]);
  const [menu,setMenu] = useState<string | null>(null);
  const [editor,setEditor] = useState<{ task: Task; existing: boolean } | null>(null);
  const [categoryEditor,setCategoryEditor] = useState<Category | null>(null);
  const [deleteTask,setDeleteTask] = useState<string | null>(null);
  const [dragging,setDragging] = useState(false);
  const [hover,setHover] = useState('');
  const drag = useRef<Drag | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expandTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const expandId = useRef('');
  const startPoint = useRef({x:0,y:0});
  const [ghost,setGhost] = useState<{x:number;y:number;label:string} | null>(null);
  const position = useRef<'before'|'after'>('before');
  const pointer = useRef({x:0,y:0});
  const scrollFrame = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => { void reload(); }, [reload]);
  useEffect(() => {
    backgroundRefresh.current = () => {
      if (preview && !document.hidden && !loading && !pendingCount.current && !failed.current && !drag.current) void reload(true);
    };
  });
  useEffect(() => {
    const refresh = () => backgroundRefresh.current();
    const interval = window.setInterval(refresh, 12_000);
    window.addEventListener('focus', refresh);
    return () => { window.clearInterval(interval); window.removeEventListener('focus', refresh); };
  }, []);
  const tasks = data.tasks;
  const committedTasks = saving ? confirmed.current.tasks : tasks;
  const confirmCount = preview ? tasks.reduce((count, task) => count + readyFor(task, preview.actor), 0) : 0;
  const workSignals = useMemo(() => {
    if (!preview || loading || error) return null;
    const { actor } = preview;
    const signals: NotificationSignal[] = [];
    for (const task of committedTasks) {
      const work = task.collaboration;
      if (!work || !permitted(work, actor)) continue;
      const confirmationCount = readyFor(task, actor);
      if (confirmationCount) signals.push({ menu: 'dashboard', tab: 'confirm', record: task.id, id: `work:confirm:${task.id}`, kind: 'pending', count: confirmationCount });
      if (needsAssignedWork(task, actor)) signals.push({ menu: 'dashboard', tab: 'assigned', record: task.id, id: `work:assigned:${task.id}`, kind: 'pending' });
      if (isUnread(work, actor)) signals.push({ menu: 'dashboard', tab: workType(task, actor), record: task.id, id: `work:discussion:${task.id}`, kind: 'unread' });
    }
    return signals;
  }, [preview, loading, error, committedTasks]);
  useNotificationSource('work-list', workSignals);
  const pendingTaskIds = new Set(workSignals?.filter(signal => signal.kind === 'pending').map(signal => signal.record));
  const counts = { open:tasks.filter(t=>!t.done).length, today:tasks.filter(t=>!t.done && t.date===todayMalaysia()).length, overdue:tasks.filter(t=>!t.done && t.date && t.date<todayMalaysia()).length, completed:tasks.filter(t=>t.done).length, categories:data.categories.length };
  const visible = (t:Task) => {
    if (filter === 'confirm' && preview) return readyFor(t, preview.actor) > 0;
    if (preview && typeFilter !== 'all' && workType(t, preview.actor) !== typeFilter) return false;
    return filter==='completed' ? t.done : !t.done && ((filter==='open' || filter==='categories') || filter==='today' && t.date===todayMalaysia() || filter==='overdue' && !!t.date && t.date<todayMalaysia());
  };
  const updateTask = (id:string, fn:(t:Task)=>Task, options?: WorkListSaveOptions) =>
    setData(d=>({...d,tasks:d.tasks.map(t=>t.id===id?fn(t):t)}), options);
  function markRead(id: string, event: string) {
    if (document.hidden || pendingCount.current) return;
    updateTask(id, task => {
      const work = task.collaboration;
      return work && followsReadCursor(event, work.seen)
        ? { ...task, collaboration: { ...work, seen: event } } : task;
    });
  }
  function openAccess(task?: Task, category?: string) {
    loadDirectory();
    setAccessError('');
    setPeopleDraft(peopleWithAccess(task?.collaboration));
    setAccess({ task: task?.id, category, selected: [], review: false });
    setMenu(null);
  }
  function loadDirectory() {
    setDirectoryError('');
    if (preview?.loadDirectory) void preview.loadDirectory().then(setDirectory).catch(() => setDirectoryError('无法读取员工目录，请重试。'));
  }
  function eligible(task: Task, category: string) {
    return task.category === category && !task.done && (!task.collaboration || task.collaboration.publisher === preview?.actor.id);
  }
  function saveAccess() {
    if (!preview || !access) return;
    const selected = current.current.tasks.find(task => task.id === access.task);
    if (removesLastUnconfirmed(selected?.collaboration, people)) {
      setAccessError('请保留一位未确认负责人，或在同一次修改中指定接手人。取消分配不会完成工作。');
      return;
    }
    setData(d => ({ ...d, tasks: d.tasks.map(task => {
      if (task.id === access.task) return setPeople(task, preview.actor, people);
      if (!access.category || !access.review || !access.selected.includes(task.id) || !eligible(task, access.category)) return task;
      const work = task.collaboration;
      return setPeople(task, preview.actor, { ...peopleWithAccess(work), viewers: [...work?.viewers ?? [], ...people.viewers] });
    }) }), access.category ? { categoryShare: { category: access.category, tasks: access.selected, viewers: people.viewers } } : undefined);
    setAccess(null);
  }
  const moveTask = (id:string, category:string | null, before?:string, outerBefore?:string) => setData(d => { const task=d.tasks.find(t=>t.id===id); if(!task || id===before) return d; const rest=d.tasks.filter(t=>t.id!==id); const target=before ? rest.findIndex(t=>t.id===before) : -1; rest.splice(target<0?rest.length:target,0,{...task,category}); const outer=d.outer.filter(x=>x!==id); if(category===null) { const index=outerBefore ? outer.indexOf(outerBefore) : before ? outer.indexOf(before) : -1; outer.splice(index<0?outer.length:index,0,id); } if(task.category===category && JSON.stringify(d.outer)===JSON.stringify(outer) && JSON.stringify(d.tasks.filter(t=>t.category===category).map(t=>t.id))===JSON.stringify(rest.filter(t=>t.category===category).map(t=>t.id))) return d; return {...d,tasks:rest,outer}; });
  const shift = (type:'outer'|'task'|'sub', id:string, direction:number, taskId?:string) => setData(d=> { if(type==='outer') { const i=d.outer.indexOf(id); const j=i+direction; return j<0||j>=d.outer.length?d:{...d,outer:reorder(d.outer,i,j)}; } if(type==='sub') return {...d,tasks:d.tasks.map(t=> { if(t.id!==taskId)return t; const i=t.subs.findIndex(s=>s.id===id), j=i+direction; return j<0||j>=t.subs.length?t:{...t,subs:reorder(t.subs,i,j)}; })}; const task=d.tasks.find(t=>t.id===id); if(!task)return d; const siblings=d.tasks.filter(t=>t.category===task.category); const i=siblings.findIndex(t=>t.id===id), target=siblings[i+direction]; if(!target)return d; const a=d.tasks.findIndex(t=>t.id===id), b=d.tasks.findIndex(t=>t.id===target.id); return {...d,tasks:reorder(d.tasks,a,b)}; });
  function drop(target:HTMLElement | null) {
    const source=drag.current; if(!source || !target)return;
    let kind=target.dataset.drop, id=target.dataset.id || '';
    if(target.classList.contains('wv-category-body')) { kind='category'; id=target.parentElement?.dataset.id || ''; }
    const after=position.current==='after';
    if(source.type==='sub' && kind==='sub' && target.dataset.task===source.taskId && id!==source.id) {
      setData(d=>({...d,tasks:d.tasks.map(t=>{ if(t.id!==source.taskId)return t; const item=t.subs.find(s=>s.id===source.id), list=t.subs.filter(s=>s.id!==source.id), i=list.findIndex(s=>s.id===id); if(!item||i<0)return t; list.splice(i+(after?1:0),0,item); return {...t,subs:list}; })}));
    } else if(source.type==='outer' && kind==='outer' && id!==source.id) {
      setData(d=>{const list=d.outer.filter(x=>x!==source.id), i=list.indexOf(id); if(i<0)return d; list.splice(i+(after?1:0),0,source.id); return {...d,outer:list};});
    } else if(source.type==='task') {
      if(kind==='category') moveTask(source.id,id);
      else if(kind==='task' && id!==source.id) { const dest=current.current.tasks.find(t=>t.id===id); if(dest) { const siblings=current.current.tasks.filter(t=>t.category===dest.category && t.id!==source.id); const i=siblings.findIndex(t=>t.id===id); const before=after?siblings[i+1]?.id:id; const outer=current.current.outer.filter(x=>x!==source.id); const oi=outer.indexOf(id); moveTask(source.id,dest.category,before,dest.category===null?(after?outer[oi+1]:id):undefined); } }
      else if(kind==='unassigned') moveTask(source.id,null);
    }
  }
  function targetAt(x:number,y:number) {
    const hit=document.elementFromPoint(x,y), source=drag.current; if(!source)return null;
    const selector=source.type==='outer'?'.wv-category[data-drop="outer"],.wv-independent[data-drop="outer"]':source.type==='task'?'[data-drop="task"],[data-drop="category"],[data-drop="unassigned"],.wv-category-body':'[data-drop="sub"]';
    const direct=hit?.closest<HTMLElement>(selector); if(direct && !direct.classList.contains('wv-category-body'))return direct;
    // The animated insertion gap has no element of its own. Resolve it to its closest edge.
    const list=listRef.current; if(!list || !hit || !list.contains(hit))return null;
    const candidates=Array.from(list.querySelectorAll<HTMLElement>(source.type==='outer'?'.wv-category[data-drop="outer"],.wv-independent[data-drop="outer"]':source.type==='task'?'[data-drop="task"]':'[data-drop="sub"]'));
    let nearest:HTMLElement | null=null, distance=32;
    for(const item of candidates) { const r=item.getBoundingClientRect(); if(x<r.left-10 || x>r.right+10)continue; const d=Math.min(Math.abs(y-r.top),Math.abs(y-r.bottom)); if(d<distance){distance=d;nearest=item;} }
    return nearest || direct || null;
  }
  function updateDragTarget(x:number,y:number) {
    const el=targetAt(x,y); const after=!!el && y>el.getBoundingClientRect().top+el.getBoundingClientRect().height/2;
    position.current=after?'after':'before';
    const kind=el?.classList.contains('wv-category-body')?'category':el?.dataset.drop, id=el?.classList.contains('wv-category-body')?el.parentElement?.dataset.id:el?.dataset.id;
    setHover(el && !(id===drag.current?.id && (kind==='task' || kind==='outer' || kind==='sub'))?`${kind}:${id || ''}:${position.current}`:'');
    const category=drag.current?.type==='task'?document.elementFromPoint(x,y)?.closest<HTMLElement>('.wv-category')?.dataset.id:undefined;
    if(category!==expandId.current){if(expandTimer.current)clearTimeout(expandTimer.current);expandId.current=category || '';if(category)expandTimer.current=setTimeout(()=>setClosed(a=>a.filter(item=>item!==category)),650);}
  }
  function autoScroll() {
    if(!drag.current){scrollFrame.current=null;return;}
    const {x,y}=pointer.current; const edge=80;
    let moved=false;
    for(const el of document.elementsFromPoint(x,Math.max(0,Math.min(window.innerHeight-1,y)))) {
      if(!(el instanceof HTMLElement) || el===document.body || el===document.documentElement)continue;
      const style=getComputedStyle(el), rect=el.getBoundingClientRect();
      if(!/(auto|scroll)/.test(style.overflowY) || el.scrollHeight<=el.clientHeight)continue;
      const velocity=y<rect.top+edge?-Math.ceil((rect.top+edge-y)/5):y>rect.bottom-edge?Math.ceil((y-(rect.bottom-edge))/5):0;
      if(velocity){const before=el.scrollTop;el.scrollTop+=Math.max(-22,Math.min(22,velocity));if(el.scrollTop!==before){moved=true;break;}}
    }
    if(!moved) {const velocity=y<edge?-Math.ceil((edge-y)/5):y>window.innerHeight-edge?Math.ceil((y-(window.innerHeight-edge))/5):0; if(velocity){const before=window.scrollY;window.scrollBy(0,Math.max(-22,Math.min(22,velocity)));moved=window.scrollY!==before;}}
    if(moved)updateDragTarget(x,y);
    scrollFrame.current=requestAnimationFrame(autoScroll);
  }
  function cleanup() { if(timer.current)clearTimeout(timer.current); if(expandTimer.current)clearTimeout(expandTimer.current); if(scrollFrame.current!==null)cancelAnimationFrame(scrollFrame.current); scrollFrame.current=null; expandId.current=''; drag.current=null; setDragging(false); setHover(''); setGhost(null); }
  useEffect(()=>{ const key=(e:KeyboardEvent)=>{if(e.key==='Escape')cleanup();}; window.addEventListener('keydown',key); return ()=>{window.removeEventListener('keydown',key); if(timer.current)clearTimeout(timer.current); if(expandTimer.current)clearTimeout(expandTimer.current); if(scrollFrame.current!==null)cancelAnimationFrame(scrollFrame.current);}; },[]);
  function handlePointer(e:PointerEvent<HTMLButtonElement>, source:Drag) { if(e.button!==0 || loading || failed.current)return; const handle=e.currentTarget, x=e.clientX, y=e.clientY; startPoint.current={x,y}; pointer.current={x,y}; const label=source.type==='outer'?current.current.categories.find(c=>c.id===source.id)?.name:source.type==='task'?current.current.tasks.find(t=>t.id===source.id)?.title:current.current.tasks.find(t=>t.id===source.taskId)?.subs.find(s=>s.id===source.id)?.title; const start=()=>{drag.current=source;setDragging(true);setGhost({x:pointer.current.x,y:pointer.current.y,label:label || '移动'});scrollFrame.current=requestAnimationFrame(autoScroll);}; if(e.pointerType==='touch') timer.current=setTimeout(start,350); else start(); handle.setPointerCapture(e.pointerId); }
  function pointerMove(e:PointerEvent<HTMLButtonElement>) { pointer.current={x:e.clientX,y:e.clientY}; if(!drag.current){if(Math.hypot(e.clientX-startPoint.current.x,e.clientY-startPoint.current.y)>8 && timer.current)clearTimeout(timer.current);return;} e.preventDefault(); setGhost(g=>g?{...g,x:e.clientX,y:e.clientY}:g); updateDragTarget(e.clientX,e.clientY); }
  function pointerUp(e:PointerEvent<HTMLButtonElement>) { if(drag.current){updateDragTarget(e.clientX,e.clientY);drop(targetAt(e.clientX,e.clientY));} cleanup(); }
  const grip = (source:Drag) => <button type="button" className="wv-grip" aria-label="按住拖动排序" title="按住拖动排序" onPointerDown={e=>handlePointer(e,source)} onPointerMove={pointerMove} onPointerUp={pointerUp} onPointerCancel={cleanup}><GripVertical size={16}/></button>;
  const dropClass = (type:string,id:string) => hover===`${type}:${id}:before`?' wv-drop-before':hover===`${type}:${id}:after`?' wv-drop-after':'';
  function saveTask(draft: Task, selectedPeople?: People) {
    if (!editor || !draft.title.trim() || loading || failed.current || pendingCount.current) return;
    const previous = current.current.tasks.find(task => task.id === draft.id);
    if (editor.existing && !previous) return '工作已更新，请关闭后重新打开。';
    if (selectedPeople && removesLastUnconfirmed(previous?.collaboration, selectedPeople)) {
      return '请保留一位未确认负责人，或在同一次修改中指定接手人。取消分配不会完成工作。';
    }
    let saved = previous ? { ...draft, done: previous.done, collaboration: previous.collaboration } : draft;
    if (preview) {
      if (!previous) saved = { ...saved, title: saved.title.trim() };
      if (selectedPeople) saved = setPeople(saved, preview.actor, selectedPeople);
    }
    setData(data => {
      const outer = data.outer.filter(id => id !== saved.id);
      if (!saved.category) {
        const index = data.outer.indexOf(saved.id);
        outer.splice(index < 0 ? outer.length : Math.min(index, outer.length), 0, saved.id);
      }
      const tasks = previous ? data.tasks.map(task => task.id === saved.id ? saved : task) : [...data.tasks, saved];
      return { ...data, tasks, outer };
    });
    setEditor(null);
  }
  const newTask = () => setEditor({ existing: false, task: { id: uid(), title: '', category: null, date: '', priority: '普通', note: '', done: false, subs: [] } });
  function taskRow(t:Task) {
    const isExpanded=expanded.includes(t.id);
    const confirmThroughCollaboration = requiresConfirmation(t.collaboration);
    const shared = Boolean(preview && t.collaboration);
    const owned = !t.collaboration || t.collaboration.publisher === preview?.actor.id;
    const canDelete = !t.collaboration || Boolean(preview && canManage(t.collaboration, preview.actor));
    const editorForTask = () => {
      if (t.collaboration) loadDirectory();
      setEditor({ task: t, existing: true });
      setMenu(null);
    };
    return <div className={'wv-task-wrap'+dropClass('task',t.id)} key={t.id} data-drop="task" data-id={t.id}><div className="wv-task">
    {grip({type:'task',id:t.id})}{owned && !confirmThroughCollaboration && <input type="checkbox" aria-label={`完成 ${t.title}`} checked={t.done} disabled={t.done && Boolean(t.collaboration)} title={t.done && t.collaboration ? '已完成的协作工作不能重新打开' : undefined} onChange={()=>updateTask(t.id,x=>({...x,done:!x.done}))}/>}
    {(!owned || confirmThroughCollaboration) && t.done && <Check size={16} className="wvc-done" aria-label="已完成"/>}<button className={'wv-task-name'+(t.done?' done':'')} onClick={shared ? () => setDetailDialog(t.id) : editorForTask} aria-haspopup={shared ? 'dialog' : undefined}>{t.title}{authoritativeNotifications
      ? <NotificationTargetDot targets={['work-assigned', 'work-confirm', 'work-shared'].map(source => ({ menu: 'dashboard', record: t.id, source }))} />
      : <NotificationDot pending={pendingTaskIds.has(t.id)} />}</button>
    {!shared && t.note && <button className="wv-small-icon" aria-label="查看备注" onClick={editorForTask}><MessageSquare size={15}/></button>}{t.date && <span className="wv-date">{t.date.slice(5)}</span>}{owned && t.subs.length>0 && <button className="wv-sub-toggle" onClick={()=>setExpanded(a=>isExpanded?a.filter(x=>x!==t.id):[...a,t.id])}>{t.subs.filter(s=>s.done).length}/{t.subs.length} {isExpanded?<ChevronDown size={15}/>:<ChevronRight size={15}/>}</button>}
    <div className="wv-menu-wrap"><button className="wv-small-icon" aria-label={`${t.title} 更多操作`} onClick={()=>setMenu(menu===t.id?null:t.id)}><MoreHorizontal size={18}/></button>{menu===t.id && <div className="wv-menu"><button onClick={()=>{shift(t.category?'task':'outer',t.id,-1);setMenu(null);}}>上移</button><button onClick={()=>{shift(t.category?'task':'outer',t.id,1);setMenu(null);}}>下移</button><button onClick={()=>{moveTask(t.id,null);setMenu(null);}}>移为独立工作</button>{data.categories.filter(c=>c.id!==t.category).map(c=><button key={c.id} onClick={()=>{moveTask(t.id,c.id);setMenu(null);}}>移动至 {c.name}</button>)}{owned && <button onClick={editorForTask}>编辑</button>}
    {preview && (!t.done && owned || t.collaboration && canManage(t.collaboration, preview.actor)) && <button onClick={()=>openAccess(t)}>分配与共享</button>}
    {canDelete && <button className="wv-danger" onClick={()=>{setDeleteTask(t.id);setMenu(null);}}>删除</button>}</div>}</div></div>
    {shared && preview && <SharedSummary task={t} preview={preview} open={() => setDetailDialog(t.id)}/>}
    {owned && isExpanded && <div className="wv-subs"><div className="wv-sub-heading">子任务 <span>{t.subs.filter(s=>s.done).length}/{t.subs.length} · {Math.round(t.subs.filter(s=>s.done).length/t.subs.length*100)}%</span></div><div className="wv-progress"><i style={{width:`${t.subs.filter(s=>s.done).length/t.subs.length*100}%`}}/></div>{t.subs.map(s=><div className={'wv-sub'+dropClass('sub',s.id)} key={s.id} data-drop="sub" data-id={s.id} data-task={t.id}>{grip({type:'sub',id:s.id,taskId:t.id})}<input type="checkbox" aria-label={`完成 ${s.title}`} checked={s.done} onChange={()=>updateTask(t.id,x=>({...x,subs:x.subs.map(a=>a.id===s.id?{...a,done:!a.done}:a)}))}/><span>{s.title}</span><button onClick={()=>shift('sub',s.id,-1,t.id)} aria-label="子任务上移">↑</button><button onClick={()=>shift('sub',s.id,1,t.id)} aria-label="子任务下移">↓</button><button onClick={editorForTask}>编辑</button></div>)}</div>}</div>; }
  const accessTask = tasks.find(task => task.id === access?.task);
  const scopedTasks = access?.category ? tasks.filter(task => eligible(task, access.category!)) : [];
  const selectedTask = tasks.find(task => task.id === detailDialog);
  const deletingTask = tasks.find(task => task.id === deleteTask);
  const confirmingTask = tasks.find(task => task.id === completion?.task);
  const confirmingWork = confirmingTask?.collaboration;
  const stillCurrent = completion && completion.reviewRevision === backend.collaborationVersion?.(completion.task) &&
    confirmingWork?.assignments.some(item => item.employee === completion.item.employee &&
      item.version === completion.item.version && item.progress === 100 && !item.confirmation);
  return <div className={'dashboard-panel todo-panel wv-panel' + (preview ? ' wvc-enabled' : '')}><div className="wv-header"><div><h3>我的工作清单</h3><p>安排工作，掌握每一天的进度 </p></div><div className="wv-actions"><button title="刷新" aria-label="刷新工作清单" disabled={loading || saving} onClick={()=>void reload()}><RefreshCw size={17}/></button><button disabled={loading || !!error} onClick={()=>setCategoryEditor({id:uid(),name:'',color:'#8b6bdc'})}><FolderPlus size={16}/> 新增分类</button><button className="wv-primary" disabled={loading || !!error} onClick={newTask}><Plus size={16}/> 新增工作</button></div></div>
  {error && <p className="form-alert" role="alert">{error}</p>}
  {loading && <p className="wv-empty">正在读取工作清单...</p>}
  {saving && <p className="wv-empty" role="status">正在保存...</p>}
  <div className="wv-stats">
    <button type="button" className="wv-stat wv-stat-open" aria-pressed={filter==='open'} onClick={()=>setFilter('open')}><span className="wv-stat-icon" aria-hidden="true"><ClipboardList size={21}/></span><div className="wv-stat-content"><span className="wv-stat-label">待完成工作</span><div className="wv-stat-value"><strong>{counts.open}</strong><span>项</span></div></div></button>
    <button type="button" className="wv-stat wv-stat-category" aria-pressed={filter==='categories'} onClick={()=>setFilter('categories')}><span className="wv-stat-icon" aria-hidden="true"><Folder size={21}/></span><div className="wv-stat-content"><span className="wv-stat-label">工作分类</span><div className="wv-stat-value"><strong>{data.categories.length}</strong><span>个</span></div></div></button>
    {preview && <button type="button" className="wv-stat wvc-stat-confirm" aria-pressed={filter==='confirm'} onClick={()=>setFilter('confirm')}><span className="wv-stat-icon" aria-hidden="true"><Clock size={21}/></span><div className="wv-stat-content"><span className="wv-stat-label">待我确认{authoritativeNotifications ? <NotificationTargetDot targets={[{ menu: 'dashboard', tab: 'confirm' }]} /> : <NotificationDot pending={workSignals?.some(signal => signal.tab === 'confirm')} />}</span><div className="wv-stat-value"><strong>{confirmCount}</strong><span>项</span></div></div></button>}
    <button type="button" className="wv-stat wv-stat-completed" aria-pressed={filter==='completed'} onClick={()=>setFilter('completed')}><span className="wv-stat-icon" aria-hidden="true"><Check size={22}/></span><div className="wv-stat-content"><span className="wv-stat-label">已完成</span><div className="wv-stat-value"><strong>{counts.completed}</strong><span>项</span></div></div></button>
  </div>
  <div className="wv-filters">{([['open','待办'],['today','今天'],['overdue','逾期'],['categories','分类'],['completed','已完成']] as const).map(([id,label])=><button key={id} className={filter===id?'active':''} onClick={()=>setFilter(id)}>{label} <span>{counts[id]}</span></button>)}</div>
  {preview && <div className="wvc-toolbar">
    <select aria-label="工作类型" value={typeFilter} onChange={event => { setTypeFilter(event.target.value as WorkType); if (filter === 'confirm') setFilter('open'); }}>
      {workTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
    </select>
    <button className="wvc-button" onClick={() => setOverview(true)}><Users size={16}/> 员工进度总览</button>
  </div>}
  <div ref={listRef} className={'wv-list'+(dragging?' wv-is-dragging':'')} aria-busy={loading || saving} style={{pointerEvents:loading || !!error ? 'none' : undefined}}>{data.outer.map(id=> { const c=data.categories.find(x=>x.id===id); if(!c) { const t=tasks.find(x=>x.id===id); return filter!=='categories' && t && visible(t) ? <div key={id} className={'wv-independent'+dropClass('outer',id)} data-drop="outer" data-id={id}>{taskRow(t)}</div> : null; } const all=tasks.filter(t=>t.category===c.id), shown=all.filter(visible), done=all.filter(t=>t.done).length, percent=all.length?Math.round(done/all.length*100):0, isClosed=closed.includes(c.id); return <div className={'wv-category'+dropClass('outer',id)+dropClass('category',id)} key={id} data-drop="outer" data-id={id}><div className="wv-category-head" data-drop="category" data-id={id}>{grip({type:'outer',id})}<button className="wv-fold" aria-label={`${isClosed?'展开':'收起'} ${c.name}`} onClick={()=>setClosed(a=>isClosed?a.filter(x=>x!==id):[...a,id])}>{isClosed?<ChevronRight size={17}/>:<ChevronDown size={17}/>}</button><Folder size={21} fill={c.color} color={c.color}/><button className="wv-category-name" onClick={()=>setClosed(a=>isClosed?a.filter(x=>x!==id):[...a,id])}>{c.name}</button><span className="wv-count">{done}/{all.length}</span><div className="wv-progress"><i style={{width:`${percent}%`,background:c.color}}/></div><span className="wv-percent">{percent}%</span><div className="wv-menu-wrap"><button className="wv-small-icon" aria-label={`${c.name} 更多操作`} onClick={()=>setMenu(menu===id?null:id)}><MoreHorizontal size={18}/></button>{menu===id && <div className="wv-menu"><button onClick={()=>{shift('outer',id,-1);setMenu(null);}}>上移</button><button onClick={()=>{shift('outer',id,1);setMenu(null);}}>下移</button>{preview && c.id !== inbox && <button onClick={()=>openAccess(undefined,c.id)}>共享分类</button>}{c.id !== inbox && <><button onClick={()=>{setCategoryEditor({...c});setMenu(null);}}>编辑分类</button><button className="wv-danger" onClick={()=>{if(window.confirm(`删除「${c.name}」？内部工作会保留为独立工作。`)) setData(d=>({...d,categories:d.categories.filter(x=>x.id!==id),tasks:d.tasks.map(t=>t.category===id?{...t,category:null}:t),outer:d.outer.flatMap(x=>x===id?d.tasks.filter(t=>t.category===id).map(t=>t.id):[x])}));setMenu(null);}}>删除分类</button></>}</div>}</div></div>{!isClosed && <div className={'wv-category-body'+dropClass('category',id)}>{shown.length?shown.map(taskRow):<div className="wv-empty">{all.length?'此筛选下暂无工作':'暂无工作，可拖动工作到此分类'}</div>}</div>}</div>; })}<div className={'wv-unassigned'+(dragging?' visible':'')+dropClass('unassigned','')} data-drop="unassigned">拖放到这里，移为独立工作</div></div>
  {ghost && <div className="wv-drag-ghost" style={{left:ghost.x+12,top:ghost.y+12}}>{ghost.label}</div>}
  {editor && <WorkListTaskEditor key={editor.task.id} task={editor.task} existing={editor.existing} categories={data.categories}
    publisher={editor.task.collaboration?.publisher ?? preview?.actor.id} employees={pickerEmployees}
    directoryError={directoryError} loadDirectory={loadDirectory} saving={saving} blocked={loading || Boolean(error)}
    close={() => setEditor(null)} save={saveTask}/>}
  {categoryEditor && <div className="wv-overlay" onClick={()=>setCategoryEditor(null)}><section className="wv-dialog wv-dialog-small" onClick={e=>e.stopPropagation()}><header><h3>编辑分类</h3><button onClick={()=>setCategoryEditor(null)} aria-label="关闭"><X/></button></header><div className="wv-dialog-body"><label>分类名称<input autoFocus value={categoryEditor.name} onChange={e=>setCategoryEditor({...categoryEditor,name:e.target.value})}/></label><label>分类颜色<input type="color" value={categoryEditor.color} onChange={e=>setCategoryEditor({...categoryEditor,color:e.target.value})}/></label></div><footer><button onClick={()=>setCategoryEditor(null)}>取消</button><button className="wv-primary" disabled={!categoryEditor.name.trim()} onClick={()=>{setData(d=>{const exists=d.categories.some(c=>c.id===categoryEditor.id);return {...d,categories:exists?d.categories.map(c=>c.id===categoryEditor.id?categoryEditor:c):[...d.categories,categoryEditor],outer:exists?d.outer:[...d.outer,categoryEditor.id]};});setCategoryEditor(null);}}>保存</button></footer></section></div>}
  {deletingTask && <div className="wv-overlay"><section className="wv-dialog wv-dialog-small" role="alertdialog" aria-modal="true" aria-label="删除工作"><header><h3>删除工作</h3></header>
    <div className="wv-dialog-body">{deletingTask.collaboration
      ? `确定删除「${deletingTask.title}」？删除后会从所有人员的清单中移除，讨论、进度及确认记录会保留。`
      : `确定删除「${deletingTask.title}」及其子任务吗？`}</div>
    <footer><button autoFocus onClick={()=>setDeleteTask(null)}>取消</button><button className="wv-primary" disabled={saving || loading || !!error} onClick={() => {
      void setData(d => ({ ...d, tasks: d.tasks.filter(t => t.id !== deletingTask.id), outer: d.outer.filter(id => id !== deletingTask.id) }));
      setDeleteTask(null);
    }}>确定删除</button></footer></section></div>}
  {preview && access && <WorkDialog title={access.category ? access.review ? '确认分类共享范围' : '共享分类' : '分配与共享'} close={() => setAccess(null)}
    footer={<><button onClick={() => access.review ? setAccess({ ...access, review: false }) : setAccess(null)}>{access.review ? '返回' : '取消'}</button>
      <button className="wv-primary" disabled={saving || Boolean(access.category && (!access.selected.length || !people.viewers.length))}
        onClick={() => access.category && !access.review ? setAccess({ ...access, review: true }) : saveAccess()}>{access.category ? access.review ? '确认共享' : '预览共享范围' : '保存'}</button></>}>
    {accessTask && <strong>{accessTask.title}</strong>}
    {access.category && (access.review ? <div className="wvc-scope"><strong>将共享 {access.selected.length} 项工作</strong>
      <ul>{scopedTasks.filter(task => access.selected.includes(task.id)).map(task => <li key={task.id}>{task.title}</li>)}</ul>
      <strong>共享给 {people.viewers.map(id => employeeName(pickerEmployees, id)).join('、')}</strong>
      <p>查阅权限仅覆盖上面选定的工作。</p></div> : <fieldset className="wvc-picker"><legend>选择要共享的工作</legend><div>
      {scopedTasks.map(task => <label key={task.id}><input type="checkbox" checked={access.selected.includes(task.id)} onChange={event =>
        setAccess({ ...access, selected: event.target.checked ? [...access.selected, task.id] : access.selected.filter(id => id !== task.id) })}/>{task.title}</label>)}
      {!scopedTasks.length && <p>此分类暂无可共享的未完成工作。</p>}</div></fieldset>)}
    {!access.review && <PeoplePicker people={people} change={value => { setPeopleDraft(value); setAccessError(''); }} employees={pickerEmployees} publisher={accessTask?.collaboration?.publisher ?? preview.actor.id}
      confirmed={accessTask?.collaboration?.assignments.filter(item => item.confirmation).map(item => item.employee)}
      viewersOnly={Boolean(access.category)} assignmentsClosed={accessTask?.done}/>}
    {accessError && <p className="form-alert" role="alert">{accessError}</p>}
    {directoryError && <button className="wvc-button" onClick={loadDirectory}>{directoryError}</button>}
  </WorkDialog>}
  {preview && overview && <StaffOverview data={data} preview={preview} close={() => setOverview(false)} showTask={task => {
    setOverview(false); setDetailDialog(task.id);
  }}/>}
  {preview && selectedTask?.collaboration && !completion && <WorkDialog discussion title={selectedTask.title} close={() => setDetailDialog(null)}>
    <SeenResourceNotifications menu="dashboard" record={selectedTask.id} sources={['work-shared']} />
    <WorkDetails key={selectedTask.id} task={selectedTask} preview={preview} saving={saving || loading || !!error}
      saveError={error} refresh={() => void reload()} read={event => markRead(selectedTask.id, event)}
      submit={(note: string, progress?: Progress) => updateTask(selectedTask.id, task =>
        addFeedback(task, preview.actor, progress === undefined ? null : preview.actor.id, note, progress))}
      confirm={item => setCompletion({ task: selectedTask.id, item, reviewRevision: backend.collaborationVersion?.(selectedTask.id) })}/>
  </WorkDialog>}
  {preview && completion && <WorkDialog title="确认完成" close={() => setCompletion(null)} footer={<>
    <button onClick={() => setCompletion(null)}>取消</button><button className="wv-primary" disabled={!stillCurrent || saving || loading || !!error} onClick={() => {
      updateTask(completion.task, task => addFeedback(task, preview.actor, completion.item.employee, '', undefined, completion.item.version),
        { confirmationRevision: completion.reviewRevision });
      setCompletion(null);
    }}>确认此负责人完成</button></>}>
    <strong>{confirmingTask?.title}</strong>
    <div>{employeeName(preview.employees, completion.item.employee)} · {completion.item.progress}% · {assignmentStatus(completion.item)}</div>
    {completion.item.latest && <div className="wvc-review-note"><strong>负责人记录中的最新反馈</strong><p>{completion.item.latest.note || '更新进度至 100%'}</p>
      <small>{completion.item.latest.authorName ?? employeeName(preview.employees, completion.item.latest.author)} · {formatTime(completion.item.latest.at)}</small></div>}
    {confirmingWork?.latest && confirmingWork.latest.id !== completion.item.latest?.id && <div className="wvc-review-note"><strong>整项工作的最新反馈</strong>
      <p>{confirmingWork.latest.note || '更新了进度'}</p><small>{confirmingWork.latest.authorName ?? employeeName(preview.employees, confirmingWork.latest.author)} · {formatTime(confirmingWork.latest.at)}</small></div>}
    {!stillCurrent && <p role="alert">进度或反馈已更新，请重新查看后确认。</p>}
  </WorkDialog>}
  </div>;
}

