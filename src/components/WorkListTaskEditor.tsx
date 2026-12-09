import { useEffect, useId, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Check, Info, Plus, User, Users, X } from 'lucide-react';
import { PeoplePicker } from './WorkListCollaboration';
import { peopleWithAccess, type Employee, type People, type Task } from './work-list-collaboration';
import type { WorkCategory } from '../services/work-list-v2.service';

export function WorkListTaskEditor({ task, existing, categories, publisher, employees, directoryError, loadDirectory,
  saving, blocked, close, save }: {
  task: Task; existing: boolean; categories: WorkCategory[]; publisher?: string; employees: Employee[];
  directoryError: string; loadDirectory: () => void; saving: boolean; blocked: boolean;
  close: () => void; save: (draft: Task, people?: People) => string | void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [draft, setDraft] = useState(task);
  const [collaborative, setCollaborative] = useState(Boolean(task.collaboration));
  const [people, setPeople] = useState(() => peopleWithAccess(task.collaboration));
  const [subTitle, setSubTitle] = useState('');
  const [error, setError] = useState('');
  const confirmed = task.collaboration?.assignments.filter(item => item.confirmation).map(item => item.employee) ?? [];
  const assigneeCount = new Set([...confirmed, ...people.assignees]).size;

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  function chooseType(next: boolean) {
    setCollaborative(next);
    if (next) loadDirectory();
  }

  function updateSub(id: string, fields: Partial<Task['subs'][number]>) {
    setDraft({ ...draft, subs: draft.subs.map(sub => sub.id === id ? { ...sub, ...fields } : sub) });
  }

  function moveSub(index: number, direction: number) {
    const next = index + direction;
    const subs = [...draft.subs];
    [subs[index], subs[next]] = [subs[next], subs[index]];
    setDraft({ ...draft, subs });
  }

  function addSub() {
    const title = subTitle.trim();
    if (!title) return;
    setDraft({ ...draft, subs: [...draft.subs, { id: crypto.randomUUID(), title, done: false }] });
    setSubTitle('');
  }

  return <dialog className="wv-dialog wv-task-editor" ref={dialog} aria-labelledby={heading}
    onCancel={event => { event.preventDefault(); close(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <form className="wv-task-editor-form" onSubmit={event => {
      event.preventDefault();
      if (saving || blocked || !draft.title.trim()) return;
      setError(save(draft, collaborative ? people : undefined) ?? '');
    }}>
      <header><h3 id={heading}>{existing ? '编辑工作' : '新增工作'}</h3>
        <button type="button" onClick={close} aria-label="关闭"><X size={20}/></button>
      </header>
      <div className="wv-dialog-body">
        <fieldset className="wv-editor-type">
          <legend>工作类型</legend>
          <div>
            <button type="button" aria-pressed={!collaborative} disabled={Boolean(task.collaboration)} onClick={() => chooseType(false)}>
              <User size={18} aria-hidden="true"/><span><strong>个人工作</strong><small>仅自己处理</small></span>
              {!collaborative && <Check size={16} aria-hidden="true"/>}
            </button>
            <button type="button" aria-pressed={collaborative} disabled={!publisher || task.done && !task.collaboration} onClick={() => chooseType(true)}>
              <Users size={18} aria-hidden="true"/><span><strong>协作工作</strong><small>与其他员工共同处理</small></span>
              {collaborative && <Check size={16} aria-hidden="true"/>}
            </button>
          </div>
          {task.collaboration && <p>已有协作记录，工作类型已锁定。</p>}
        </fieldset>
        <label><span>工作名称 <b aria-hidden="true">*</b></span><input required value={draft.title}
          onChange={event => setDraft({ ...draft, title: event.target.value })} placeholder="输入工作名称"/></label>
        <label>所属分类<select value={draft.category ?? ''} onChange={event => setDraft({ ...draft, category: event.target.value || null })}>
          <option value="">独立工作</option>{categories.map(category => <option value={category.id} key={category.id}>{category.name}</option>)}
        </select></label>
        <div className="wv-form-row">
          <label>截止日期<input type="date" value={draft.date} onChange={event => setDraft({ ...draft, date: event.target.value })}/></label>
          <label>优先级<select value={draft.priority} onChange={event => setDraft({ ...draft, priority: event.target.value })}>
            <option>普通</option><option>高</option><option>低</option>
          </select></label>
        </div>
        <label><span>备注 <small>选填</small></span><textarea rows={3} value={draft.note}
          onChange={event => setDraft({ ...draft, note: event.target.value })} placeholder="添加备注（选填）"/></label>
        {collaborative && publisher && <section className="wv-editor-people" aria-label="协作人员">
          <h4>协作人员</h4>
          <PeoplePicker searchable people={people} change={value => { setPeople(value); setError(''); }} employees={employees}
            publisher={publisher} confirmed={confirmed} assignmentsClosed={task.done}/>
          {directoryError && <button className="wvc-button" type="button" onClick={loadDirectory}>{directoryError}</button>}
          <p className="wv-editor-info"><Info size={15} aria-hidden="true"/>所有负责人完成工作并由发布人逐一确认后，项目才会自动标记为已完成。</p>
        </section>}
        <div className="wv-edit-subs">
          <strong>子任务</strong>
          {draft.subs.map((sub, index) => <div key={sub.id}>
            <input type="checkbox" checked={sub.done} aria-label={`完成子任务 ${sub.title}`} onChange={event => updateSub(sub.id, { done: event.target.checked })}/>
            <input value={sub.title} aria-label="子任务名称" onChange={event => updateSub(sub.id, { title: event.target.value })}/>
            <button type="button" aria-label="子任务上移" disabled={index === 0} onClick={() => moveSub(index, -1)}><ArrowUp size={15}/></button>
            <button type="button" aria-label="子任务下移" disabled={index === draft.subs.length - 1} onClick={() => moveSub(index, 1)}><ArrowDown size={15}/></button>
            <button type="button" aria-label="移除子任务" onClick={() => setDraft({ ...draft, subs: draft.subs.filter(item => item.id !== sub.id) })}><X size={15}/></button>
          </div>)}
          <div><input placeholder="添加子任务" aria-label="添加子任务" value={subTitle} onChange={event => setSubTitle(event.target.value)}
            onKeyDown={event => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) { event.preventDefault(); addSub(); } }}/>
            <button type="button" onClick={addSub} disabled={!subTitle.trim()}><Plus size={15}/>添加</button>
          </div>
        </div>
      </div>
      <footer>
        {error && <p role="alert" className="form-alert">{error}</p>}
        <div className="wv-editor-footer-row">
          <p>{collaborative ? `协作工作 · ${assigneeCount} 名负责人 · ${people.viewers.length} 名查阅人员` : '个人工作 · 仅自己处理'}</p>
          <div><button type="button" onClick={close}>取消</button>
            <button className="wv-primary" type="submit" disabled={!draft.title.trim() || saving || blocked}>{saving ? '正在保存…' : '保存工作'}</button></div>
        </div>
      </footer>
    </form>
  </dialog>;
}
