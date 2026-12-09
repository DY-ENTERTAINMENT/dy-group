import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ChevronDown, MessageSquare, Search, Share2, X } from 'lucide-react';
import {
  assignmentStatus, employeeName, formatTime, isUnread, progressOptions, requiresConfirmation,
  type Assignment, type CollaborationPreview, type Data, type Employee, type Feedback, type People, type Progress, type Task,
} from './work-list-collaboration';

export function WorkDialog({ title, close, children, footer, wide }: {
  title: string; close: () => void; children: ReactNode; footer?: ReactNode; wide?: boolean;
}) {
  useEffect(() => {
    const dismiss = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    window.addEventListener('keydown', dismiss);
    return () => window.removeEventListener('keydown', dismiss);
  }, [close]);
  return <div className="wv-overlay" onClick={close}>
    <section className={'wv-dialog wvc-dialog' + (wide ? ' wvc-dialog-wide' : '')} role="dialog" aria-modal="true" aria-label={title} onClick={event => event.stopPropagation()}>
      <header><h3>{title}</h3><button autoFocus onClick={close} aria-label="关闭"><X size={20}/></button></header>
      <div className="wv-dialog-body">{children}</div>
      {footer && <footer>{footer}</footer>}
    </section>
  </div>;
}

export function PeoplePicker({ people, change, employees, publisher, confirmed = [], viewersOnly = false, assignmentsClosed = false, searchable = false }: {
  people: People; change: (value: People) => void; employees: Employee[]; publisher: string;
  confirmed?: string[]; viewersOnly?: boolean; assignmentsClosed?: boolean; searchable?: boolean;
}) {
  // A deleted account may still have a pending assignment that must be removable.
  const known = new Set(employees.map(person => person.id));
  const missing = [...new Set([...people.assignees, ...people.viewers, ...confirmed])].filter(id => !known.has(id));
  const options = [...employees, ...missing.map(id => ({ id, name: `员工账号已不可用（${id.slice(0, 8)}）` }))];
  function toggle(key: keyof People, id: string) {
    const selected = people[key];
    change({ ...people, [key]: selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id] });
  }
  function group(key: keyof People, title: string, other: keyof People) {
    const candidates = options.filter(person => person.id !== publisher && !confirmed.includes(person.id));
    const isDisabled = (id: string) => people[other].includes(id) || !known.has(id) && !people[key].includes(id);
    if (searchable) return <SearchablePeopleGroup title={title}
      hint={key === 'assignees' ? '负责人可更新个人工作进度及提交反馈。' : '可查看工作进度及留言，无需负责完成工作。'}
      kind={key} candidates={candidates} selected={people[key]} disabled={key === 'assignees' && assignmentsClosed}
      isDisabled={isDisabled} toggle={id => toggle(key, id)}/>;
    return <fieldset className="wvc-picker" disabled={key === 'assignees' && assignmentsClosed}><legend>{title}</legend><div>
      {candidates.map(person => {
        const checked = people[key].includes(person.id);
        return <label key={person.id}><input type="checkbox" checked={checked}
          disabled={isDisabled(person.id)}
          onChange={() => toggle(key, person.id)}/>
          {person.name}</label>;
      })}
    </div></fieldset>;
  }
  return <>{!viewersOnly && group('assignees', '工作负责人', 'viewers')}{group('viewers', '共享查阅人员', 'assignees')}
    {!viewersOnly && confirmed.length > 0 && <fieldset className="wvc-picker">
      <legend>已确认负责人的查阅权限</legend>
      <p>取消勾选只撤销查阅权限，原进度、确认和反馈保留。</p>
      <div>{options.filter(person => confirmed.includes(person.id)).map(person => <label key={person.id}>
        <input type="checkbox" checked={people.assignees.includes(person.id)}
          disabled={!known.has(person.id) && !people.assignees.includes(person.id)}
          onChange={() => toggle('assignees', person.id)}/>
        {person.name}
      </label>)}</div>
    </fieldset>}</>;
}

function SearchablePeopleGroup({ title, hint, kind, candidates, selected, disabled, isDisabled, toggle }: {
  title: string; hint: string; kind: keyof People; candidates: Employee[]; selected: string[]; disabled: boolean;
  isDisabled: (id: string) => boolean; toggle: (id: string) => void;
}) {
  const id = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const search = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const chosen = candidates.filter(person => selected.includes(person.id));
  const searchTerm = query.trim().toLocaleLowerCase();
  const matches = candidates.filter(person => person.name.toLocaleLowerCase().includes(searchTerm));

  useEffect(() => {
    if (!open) return;
    search.current?.focus();
    function dismiss(event: PointerEvent) {
      if (root.current?.contains(event.target as Node)) return;
      setOpen(false);
      setQuery('');
    }
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open]);

  function close() {
    setOpen(false);
    setQuery('');
  }

  return <div className="wv-people" ref={root} data-kind={kind}
    onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) close(); }}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !open) return;
      event.preventDefault();
      close();
      trigger.current?.focus();
    }}>
    <div className="wv-people-heading"><strong id={`${id}-label`}>{title}</strong><span aria-live="polite">已选 {chosen.length} 人</span></div>
    <div className="wv-people-control" data-open={open}>
      {chosen.length > 0 && <ul className="wv-people-tags" aria-label={`已选${title}`}>
        {chosen.map(person => <li key={person.id}>{person.name}
          {!disabled && <button type="button" aria-label={`移除 ${person.name}`} onClick={() => toggle(person.id)}><X size={14}/></button>}
        </li>)}
      </ul>}
      <button type="button" className="wv-people-trigger" ref={trigger} disabled={disabled} aria-expanded={open}
        aria-controls={open ? `${id}-options` : undefined} aria-describedby={`${id}-hint`}
        onClick={() => open ? close() : setOpen(true)}>
        {disabled ? '工作已完成' : `选择${title}`}<ChevronDown size={16} aria-hidden="true"/>
      </button>
      {open && <div className="wv-people-menu" id={`${id}-options}`}>
        <div className="wv-people-search"><Search size={16} aria-hidden="true"/>
          <input type="search" ref={search} aria-label={`搜索${title}`} placeholder="搜索员工姓名" value={query}
            onChange={event => setQuery(event.target.value)} onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}/>
        </div>
        <div className="wv-people-options" role="group" aria-labelledby={`${id}-label`}>
          {matches.length ? matches.map(person => <label key={person.id}>
            <input type="checkbox" checked={selected.includes(person.id)} disabled={isDisabled(person.id)} onChange={() => toggle(person.id)}/>
            <span>{person.name}</span>
          </label>) : <p role="status">{searchTerm ? '未找到匹配的员工，请试试其他姓名。' : '暂无可选员工。'}</p>}
        </div>
        <button type="button" className="wv-people-finish" onClick={() => { close(); trigger.current?.focus(); }}>完成选择</button>
      </div>}
    </div>
    <p className="wv-people-hint" id={`${id}-hint`}>{hint}</p>
  </div>;
}

function FeedbackLine({ feedback, preview }: { feedback: Feedback; preview: CollaborationPreview }) {
  return <div className="wvc-feedback">
    {feedback.note && <p>{feedback.note}</p>}
    <small>{feedback.authorName ?? employeeName(preview.employees, feedback.author)} · {formatTime(feedback.at)}</small>
  </div>;
}

export function SharedSummary({ task, preview, toggle, open }: { task: Task; preview: CollaborationPreview; toggle: () => void; open: boolean }) {
  const work = task.collaboration!;
  const assignments = work.assignments;
  const confirmed = assignments.filter(item => item.confirmation).length;
  const awaiting = assignments.filter(item => item.progress === 100 && !item.confirmation).length;
  const mine = assignments.find(item => item.employee === preview.actor.id);
  const percent = mine?.progress ?? (assignments.length ? Math.round(assignments.reduce((total, item) => total + item.progress, 0) / assignments.length) : 0);
  const state = mine ? assignmentStatus(mine) : assignments.length ? (confirmed === assignments.length ? '已完成' :
    awaiting ? '待确认' : percent ? '进行中' : '待开始') : task.done ? '已完成' : requiresConfirmation(work) ? '待重新分配' : '共享查阅';
  return <div className="wvc-summary">
    <div className="wvc-summary-top">
      <Share2 size={14} aria-label="共享工作"/>
      <span>{assignments.length > 1 ? `${assignments.length} 位负责人` : assignments[0] ? employeeName(preview.employees, assignments[0].employee) : requiresConfirmation(work) ? '暂无负责人' : '共享查阅'}</span>
      {assignments.length > 0 && <><div className="wv-progress" role="progressbar" aria-label="工作进度" aria-valuenow={percent}><i style={{ width: `${percent}%` }}/></div><strong>{percent}%</strong></>}
      <span className="wvc-state" data-state={state}>{state}</span>
      <button type="button" className="wv-small-icon wvc-comments" aria-label="查看工作反馈" aria-expanded={open} onClick={toggle}>
        <MessageSquare size={15}/>{work.count}{isUnread(work, preview.actor) && <i aria-label="有未读反馈"/>}
      </button>
    </div>
    {work.latest && <FeedbackLine feedback={work.latest} preview={preview}/>}
  </div>;
}

export function WorkDetails({ task, preview, submit, confirm, saving }: {
  task: Task; preview: CollaborationPreview;
  submit: (recipient: string | null, note: string, progress?: Progress) => void;
  confirm: (item: Assignment) => void;
  saving: boolean;
}) {
  const work = task.collaboration!;
  const [thread, setThread] = useState<Feedback[] | null>(null);
  const loadedCount = useRef<number | null>(null);
  const [showHistory, setShowHistory] = useState(false);
  const [historyError, setHistoryError] = useState(false);
  const mine = work.assignments.find(item => item.employee === preview.actor.id);
  const [target, setTarget] = useState(mine && !mine.confirmation ? mine.employee : '');
  const [note, setNote] = useState('');
  const [progress, setProgress] = useState<Progress | null>(null);
  const closed = work.assignments.length ? work.assignments.every(item => item.confirmation) : task.done;
  const currentTarget = work.assignments.some(item => item.employee === target && !item.confirmation) ? target : '';
  const recipient = work.assignments.find(item => item.employee === currentTarget) ?? null;
  const canWrite = Boolean(work.publisher === preview.actor.id || mine || work.viewers.includes(preview.actor.id));
  useEffect(() => {
    if (!showHistory || saving || loadedCount.current === work.count) return;
    let cancelled = false;
    void preview.history(task.id).then(events => {
      if (!cancelled) {
        loadedCount.current = work.count;
        setThread(events);
      }
    }).catch(() => { if (!cancelled) setHistoryError(true); });
    return () => { cancelled = true; };
  }, [showHistory, preview, task.id, work.count, saving]);
  return <div className="wvc-details">
    <div className="wvc-attribution">发布人 {employeeName(preview.employees, work.publisher)}
      {work.viewers.length > 0 && <> · 共享查阅 {work.viewers.map(id => employeeName(preview.employees, id)).join('、')}</>}
    </div>
    {task.note && <p className="wvc-task-note">{task.note}</p>}
    {!task.done && requiresConfirmation(work) && !work.assignments.length && <p className="wvc-task-note">取消分配不会完成工作。请分配负责人，再由发布人确认。</p>}
    {work.assignments.map(item => <div className="wvc-assignment" key={item.employee}>
      <div><strong>{employeeName(preview.employees, item.employee)}</strong> · {item.progress}% · {assignmentStatus(item)}</div>
      {item.latest && <FeedbackLine feedback={item.latest} preview={preview}/>}
      {item.confirmation && <small>{employeeName(preview.employees, item.confirmation.by)} · {formatTime(item.confirmation.at)} 确认{item.canView === false && ' · 查阅已撤销'}</small>}
      {work.publisher === preview.actor.id && item.progress === 100 && !item.confirmation && <button className="wvc-button" disabled={saving} onClick={() => confirm(item)}>确认完成</button>}
    </div>)}
    {!closed && canWrite && <form className="wvc-form" onSubmit={event => {
      event.preventDefault();
      submit(recipient?.employee ?? null, note, recipient === mine ? progress ?? undefined : undefined);
      setNote(''); setProgress(null);
    }}>
      <div className="wvc-form-selects">
        <label>反馈对象<select value={currentTarget} onChange={event => { setTarget(event.target.value); setProgress(null); }}>
          <option value="">整项工作</option>
          {work.assignments.filter(item => !item.confirmation).map(item => <option key={item.employee} value={item.employee}>{employeeName(preview.employees, item.employee)}{item === mine ? '（我）' : ''}</option>)}
        </select></label>
        {recipient && recipient === mine && <label>我的进度<select value={progress ?? mine.progress} onChange={event => setProgress(Number(event.target.value) as Progress)}>
          {progressOptions.map(value => <option key={value} value={value}>{value}% · {assignmentStatus({ ...mine, progress: value })}</option>)}
        </select></label>}
      </div>
      <textarea aria-label="文字反馈" placeholder={work.publisher === preview.actor.id ? '输入回复…' : '添加文字反馈…'} value={note} onChange={event => setNote(event.target.value)} rows={2} maxLength={4000}/>
      <button className="wvc-button" disabled={saving || !note.trim() && (recipient !== mine || progress === null || progress === mine?.progress)}>保存更新</button>
    </form>}
    <button className="wvc-text-button" aria-expanded={showHistory} disabled={!work.count} onClick={() => {
      loadedCount.current = null; setThread(null); setHistoryError(false); setShowHistory(!showHistory);
    }}>历史反馈（{work.count}）</button>
    {showHistory && (historyError ? <p role="alert">读取反馈失败，请重新打开历史反馈。</p> : thread ? <ol className="wvc-timeline">
      {thread.map(event => <li key={event.id}>
        <strong>{event.authorName ?? employeeName(preview.employees, event.author)} · {event.kind === 'confirmed' ? '确认完成' : event.kind === 'progress' ? '更新进度' : event.author === work.publisher ? '发布人回复' : '反馈'}</strong>
        <small>{event.assignee ? employeeName(preview.employees, event.assignee) + ' · ' : ''}{formatTime(event.at)}{event.before !== null ? ` · ${event.before}% → ${event.after}%` : ''}</small>
        {event.note && <p>{event.note}</p>}
      </li>)}
    </ol> : <p role="status">正在读取历史反馈…</p>)}
  </div>;
}

export function StaffOverview({ data, preview, close, showTask }: {
  data: Data; preview: CollaborationPreview; close: () => void; showTask: (task: Task) => void;
}) {
  const [employee, setEmployee] = useState('');
  const [category, setCategory] = useState('');
  const [status, setStatus] = useState('');
  const rows = data.tasks.flatMap(task => (task.collaboration?.assignments ?? []).map(item => ({ task, item })));
  const filtered = rows.filter(({ task, item }) => (!employee || item.employee === employee) &&
    (!category || (task.category ?? 'independent') === category) && (!status || assignmentStatus(item) === status))
    .sort((a, b) => (b.item.latest?.at ?? '').localeCompare(a.item.latest?.at ?? '') ||
      b.item.updatedAt.localeCompare(a.item.updatedAt));
  const confirmed = filtered.filter(({ item }) => item.confirmation).length;
  const awaiting = filtered.filter(({ item }) => assignmentStatus(item) === '待确认').length;
  const totals = [['工作总数', filtered.length], ['待确认数量', awaiting], ['已确认完成', confirmed],
    ['正式完成率', filtered.length ? `${Math.round(confirmed / filtered.length * 100)}%` : '0%']];
  return <WorkDialog title="员工进度总览" close={close} wide>
    <div className="wvc-overview-filters">
      <label>员工<select value={employee} onChange={event => setEmployee(event.target.value)}><option value="">全部员工</option>
        {preview.employees.filter(person => rows.some(row => row.item.employee === person.id)).map(person => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
      <label>分类<select value={category} onChange={event => setCategory(event.target.value)}><option value="">全部分类</option>
        <option value="independent">独立工作</option>{data.categories.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <label>状态<select value={status} onChange={event => setStatus(event.target.value)}><option value="">全部状态</option>
        {['待开始', '进行中', '待确认', '已确认完成'].map(value => <option key={value}>{value}</option>)}</select></label>
    </div>
    <div className="wvc-overview-totals">{totals.map(([label, value]) => <div key={label}><span>{label}</span><strong>{value}</strong></div>)}</div>
    <div className="wvc-table-wrap"><table className="wvc-table"><thead><tr>{['员工姓名', '工作项目', '所属分类', '当前进度', '工作状态', '最新反馈', '最后更新时间'].map(label => <th scope="col" key={label}>{label}</th>)}</tr></thead>
      <tbody>{filtered.map(({ task, item }) => <tr key={`${task.id}:${item.employee}`}>
        <td>{employeeName(preview.employees, item.employee)}</td><td><button className="wvc-text-button" onClick={() => showTask(task)}>{task.title}</button></td>
        <td>{data.categories.find(value => value.id === task.category)?.name ?? '独立工作'}</td><td>{item.progress}%</td>
        <td><span className="wvc-state" data-state={assignmentStatus(item)}>{assignmentStatus(item)}</span></td>
        <td>{item.latest ? <FeedbackLine feedback={item.latest} preview={preview}/> : '—'}</td><td>{formatTime(item.updatedAt)}</td>
      </tr>)}</tbody>
    </table>{!filtered.length && <p className="wv-empty">此筛选下暂无员工进度</p>}</div>
  </WorkDialog>;
}
