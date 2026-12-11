import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { BookOpen, ListOrdered, SearchX } from 'lucide-react';
import { handbookCategories } from '../handbook/HandbookArticleBody';
import { HandbookBodyEditor } from '../handbook/HandbookBodyEditor';
import { HandbookOrderEditor, type SortableHandbookArticle } from '../handbook/HandbookOrderEditor';
import { HandbookPublishPreview } from '../handbook/HandbookPublishPreview';
import { HandbookSearch } from '../handbook/HandbookSearch';
import {
  changeHandbookState, getHandbookManagementAccess, listHandbookHistory,
  listHandbookManagement, restoreHandbookArticle, saveHandbookDraft, saveHandbookOrder,
  type HandbookDraftInput, type HandbookHistoryVersion, type HandbookManagementArticle, type HandbookOrderChange, type HandbookVersionState,
} from '../services/handbook.service';
import { malaysiaDateKey } from '../utils/attendance-effective-day';
import '../styles/handbook.css';

const emptyDraft = (canManageAllRegions: boolean): HandbookDraftInput => ({
  category: 'company_policy', title: '', body: '', version_label: 'V1.0',
  effective_date: malaysiaDateKey(new Date()), region_scope: canManageAllRegions ? 'all' : 'selected', region_ids: [],
});

function suggestVersion(label: string): string { const match = /^v(\d+)\.(\d+)$/i.exec(label.trim()); return match ? `V${match[1]}.${Number(match[2]) + 1}` : 'V1.0'; }
function validateDraft(draft: HandbookDraftInput): string {
  if (!draft.title.trim() || !draft.version_label.trim()) return '请填写标题和版本。';
  if (draft.region_scope === 'selected' && !draft.region_ids.length) return '请至少选择一个适用区域。';
  return '';
}

const versionStateLabels: Record<HandbookVersionState, string> = {
  draft: '草稿', current: '当前生效', historical: '历史版本', scheduled: '等待生效', withdrawn: '已下架',
};

function scheduledVersion(article: HandbookManagementArticle) {
  return article.latest_version?.id !== article.current_version?.id ? article.latest_version : null;
}

function historyState(version: HandbookHistoryVersion, article: HandbookManagementArticle): HandbookVersionState {
  if (version.display_status) return version.display_status;
  if (version.status === 'draft') return 'draft';
  if (version.effective_date && version.effective_date > malaysiaDateKey(new Date())) return 'scheduled';
  if (version.id === article.current_version?.id) return article.is_withdrawn ? 'withdrawn' : 'current';
  return 'historical';
}

type PublicationPreview = {
  draft: HandbookDraftInput;
  savedArticle?: HandbookManagementArticle;
};

export function HandbookManagementLivePage() {
  const [articles, setArticles] = useState<HandbookManagementArticle[]>([]);
  const [access, setAccess] = useState<Awaited<ReturnType<typeof getHandbookManagementAccess>> | null>(null);
  const canManage = access?.can_use === true;
  const canManageAllRegions = access?.can_manage_all_regions === true;
  const regions = access?.regions ?? [];
  const [editor, setEditor] = useState<HandbookDraftInput | null>(null);
  const [orderArticles, setOrderArticles] = useState<SortableHandbookArticle[] | null>(null);
  const [openingOrder, setOpeningOrder] = useState(false);
  const [preview, setPreview] = useState<PublicationPreview | null>(null);
  const [deleting, setDeleting] = useState<HandbookManagementArticle | null>(null);
  const [deleteArticle, setDeleteArticle] = useState<HandbookManagementArticle | null>(null);
  const [historyArticle, setHistoryArticle] = useState<HandbookManagementArticle | null>(null);
  const [history, setHistory] = useState<HandbookHistoryVersion[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [restoring, setRestoring] = useState<HandbookManagementArticle | null>(null);
  const [restoreVersion, setRestoreVersion] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const reload = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [items, nextAccess] = await Promise.all([listHandbookManagement(), getHandbookManagementAccess()]);
      setArticles(items);
      setAccess(nextAccess);
    } catch (cause) {
      setArticles([]);
      setAccess(null);
      setError(cause instanceof Error ? `无法读取手册管理资料：${cause.message}` : '无法读取手册管理资料，请检查权限或稍后重试。');
    }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  async function openOrderEditor() {
    if (busy || loading || openingOrder || !canManage) return;
    setOpeningOrder(true);
    setError('');
    try {
      const [items, nextAccess] = await Promise.all([listHandbookManagement(), getHandbookManagementAccess()]);
      setArticles(items);
      setAccess(nextAccess);
      if (!nextAccess.can_use) throw new Error('您没有操作手册的权限。');
      if (!items.every((item): item is SortableHandbookArticle => Number.isSafeInteger(item.sort_order))) {
        throw new Error('数据库尚未启用手册排序。');
      }
      setOrderArticles(items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法读取排序列表，请稍后重试。');
    } finally {
      setOpeningOrder(false);
    }
  }

  async function saveOrder(changes: HandbookOrderChange[]) {
    await saveHandbookOrder(changes);
    await reload();
    setOrderArticles(null);
  }

  function edit(article: HandbookManagementArticle) {
    const version = article.draft ?? article.latest_version;
    if (!version) { setError('找不到可编辑的版本。'); return; }
    setEditor({ article_id: article.id, revision: article.revision, category: article.category, title: version.title,
      body: version.body, version_label: article.draft ? version.version_label : suggestVersion(version.version_label), effective_date: version.effective_date,
      region_scope: version.region_scope, region_ids: version.region_ids });
    setError('');
  }
  async function run(operation: () => Promise<unknown>, failureMessage = '操作失败') {
    if (!canManage) { setError('您没有操作手册的权限。'); return; }
    if (busy) return;
    setBusy(true); setError('');
    try { await operation(); setEditor(null); setDeleting(null); setDeleteArticle(null); setRestoring(null); await reload(); }
    catch (cause) { setError(`${failureMessage}：${cause instanceof Error ? cause.message : '请稍后重试。'}`); }
    finally { setBusy(false); }
  }
  async function openHistory(article: HandbookManagementArticle) {
    setHistoryArticle(article); setHistory([]); setHistoryError(''); setHistoryLoading(true);
    try { setHistory(await listHandbookHistory(article.id)); }
    catch (cause) { setHistoryError(cause instanceof Error ? `无法读取版本历史：${cause.message}` : '无法读取版本历史。'); }
    finally { setHistoryLoading(false); }
  }
  function submitEditor(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || !canManage || busy) return;
    if ((event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'preview') {
      openPublicationPreview(editor);
      return;
    }
    const problem = validateDraft(editor);
    if (problem) { setError(problem); return; }
    void persistDraft(editor);
  }

  async function persistDraft(draft: HandbookDraftInput, publish = false) {
    setBusy(true); setError('');
    let saved = false;
    try {
      const result = await saveHandbookDraft({ ...draft, title: draft.title.trim(), version_label: draft.version_label.trim() });
      saved = true;
      if (publish) {
        setEditor({ ...draft, article_id: result.article_id, revision: result.revision });
        await changeHandbookState('publish', { id: result.article_id, revision: result.revision });
      }
      setEditor(null); await reload();
    } catch (cause) {
      const detail = cause instanceof Error ? cause.message : '请稍后重试。';
      if (saved && publish) await reload();
      setError(saved && publish ? `草稿已保存，但发布失败：${detail}` : `操作失败：${detail}`);
    } finally { setBusy(false); }
  }

  function openPublicationPreview(draft: HandbookDraftInput, savedArticle?: HandbookManagementArticle) {
    if (!canManage || busy) return;
    const problem = validateDraft(draft) || (!draft.effective_date ? '发布前请设置生效日期。' : '');
    if (problem) { setError(problem); return; }
    setError('');
    setPreview({
      draft: { ...draft, title: draft.title.trim(), version_label: draft.version_label.trim() },
      savedArticle,
    });
  }

  function previewSavedDraft(article: HandbookManagementArticle) {
    if (!article.draft) return;
    openPublicationPreview({ ...article.draft, category: article.category }, article);
  }

  function confirmPublication() {
    if (!preview || busy || !canManage) return;
    setPreview(null);
    if (preview.savedArticle) {
      const article = preview.savedArticle;
      void run(() => changeHandbookState('publish', article), '草稿发布失败');
    } else {
      void persistDraft(preview.draft, true);
    }
  }

  const searchTitle = query.trim().toLocaleLowerCase();
  const filteredArticles = articles.filter(article => {
    const versions = [article.draft, article.current_version, article.latest_version];
    const matchesStatus = statusFilter === 'all'
      || statusFilter === 'draft' && Boolean(article.draft)
      || statusFilter === 'current' && !article.is_withdrawn && Boolean(article.current_version)
      || statusFilter === 'scheduled' && Boolean(scheduledVersion(article))
      || statusFilter === 'withdrawn' && article.is_withdrawn;
    return matchesStatus && (categoryFilter === 'all' || article.category === categoryFilter)
      && (!searchTitle || versions.some(version => version?.title.toLocaleLowerCase().includes(searchTitle)));
  });
  const hasFilters = Boolean(searchTitle || categoryFilter !== 'all' || statusFilter !== 'all');
  return <section className="hb"><div className="hb-heading"><div><h1>手册管理</h1><p className="hb-sub">管理手册文章与分类。</p></div>{!editor && !orderArticles && (
    <div className="hb-actions hb-management-actions">
      <button type="button" disabled={busy || loading || openingOrder || !canManage || !articles.length} onClick={() => void openOrderEditor()}>
        <ListOrdered size={18} aria-hidden="true" /> {openingOrder ? '正在读取…' : '自由排序'}
      </button>
      <button type="button" className="hb-primary" disabled={busy || loading || openingOrder || !canManage || (!canManageAllRegions && !regions.length)} onClick={() => { setError(''); setEditor(emptyDraft(canManageAllRegions)); }}>＋ 新增文章</button>
    </div>
  )}</div>
    {loading && <p>加载中…</p>}{error && <p role="alert" className="hb-error">{error}</p>}
    {orderArticles ? (
      <HandbookOrderEditor
        articles={orderArticles}
        initialCategory={categoryFilter === 'system_guide' ? 'system_guide' : 'company_policy'}
        onCancel={() => setOrderArticles(null)}
        onSave={saveOrder}
      />
    ) : editor ? (
      <form className="hb-editor" onSubmit={submitEditor}>
        <h2>{editor.article_id ? '编辑文章' : '新增文章'}</h2>
        <p className="hb-sub">保存草稿不会改变已发布版本。同一生效日期可以发布多个版本，以最后发布的版本为准。</p>
        <fieldset className="hb-editor-fields" disabled={busy || !canManage}>
          <div className="hb-field-grid">
            <label className="hb-field-title">
              标题
              <input required value={editor.title} onChange={e => setEditor({ ...editor, title: e.target.value })} />
            </label>
            <label>
              分类
              <select disabled={Boolean(editor.article_id)} value={editor.category} onChange={e => setEditor({ ...editor, category: e.target.value as HandbookDraftInput['category'] })}>
                <option value="company_policy">{handbookCategories.company_policy}</option>
                <option value="system_guide">{handbookCategories.system_guide}</option>
              </select>
            </label>
            <label>版本<input required value={editor.version_label} onChange={e => setEditor({ ...editor, version_label: e.target.value })} /></label>
            <label>生效日期<input type="date" value={editor.effective_date ?? ''} onChange={e => setEditor({ ...editor, effective_date: e.target.value || null })} /></label>
            <label>
              适用区域
              <select value={editor.region_scope} onChange={e => setEditor({ ...editor, region_scope: e.target.value as 'all' | 'selected', region_ids: [] })}>
                {canManageAllRegions && <option value="all">全部区域</option>}
                <option value="selected">指定区域</option>
              </select>
            </label>
          </div>
          {editor.region_scope === 'selected' && (
            <fieldset className="hb-region-list">
              <legend>选择区域</legend>
              {regions.map(region => (
                <label key={region.id}>
                  <input
                    type="checkbox"
                    checked={editor.region_ids.includes(region.id)}
                    onChange={e => setEditor({
                      ...editor,
                      region_ids: e.target.checked ? [...editor.region_ids, region.id] : editor.region_ids.filter(id => id !== region.id),
                    })}
                  />
                  {region.name}
                </label>
              ))}
            </fieldset>
          )}
          <HandbookBodyEditor value={editor.body} onChange={body => setEditor({ ...editor, body })} />
        </fieldset>
        <div className="hb-actions hb-editor-actions">
          <button type="button" disabled={busy} onClick={() => setEditor(null)}>取消</button>
          <button type="submit" value="draft" disabled={busy || !canManage}>保存草稿</button>
          <button type="submit" value="preview" className="hb-primary" disabled={busy || !canManage}>预览并发布</button>
        </div>
      </form>
    ) : (
      <>
        <div className="hb-filters">
          <HandbookSearch label="搜索管理文章" placeholder="搜索文章标题" value={query} onChange={setQuery} />
          <select aria-label="筛选分类" value={categoryFilter} onChange={e => setCategoryFilter(e.target.value)}>
            <option value="all">全部分类</option><option value="company_policy">公司政策</option><option value="system_guide">系统使用指南</option>
          </select>
          <select aria-label="筛选状态" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
            <option value="all">全部状态</option><option value="current">当前生效</option><option value="scheduled">等待生效</option><option value="draft">草稿</option><option value="withdrawn">已下架</option>
          </select>
        </div>
        {!loading && !error && !filteredArticles.length && (
          <div className="hb-admin hb-empty hb-state" role="status">
            {hasFilters ? <SearchX size={24} aria-hidden="true" /> : <BookOpen size={24} aria-hidden="true" />}
            <strong>{hasFilters ? '没有符合条件的文章' : '暂无手册文章'}</strong>
            {hasFilters && <button type="button" onClick={() => { setQuery(''); setCategoryFilter('all'); setStatusFilter('all'); }}>清除筛选</button>}
          </div>
        )}
        {Boolean(filteredArticles.length) && (
          <div className="hb-admin">
            {filteredArticles.map(article => {
              const scheduled = scheduledVersion(article);
              const versions = [
                { state: article.is_withdrawn ? '已下架' : '当前生效', version: article.current_version },
                { state: '等待生效', version: scheduled },
                { state: '草稿', version: article.draft },
              ];
              return (
                <div className="hb-row" key={article.id}>
                  <span className="hb-row-info">
                    <b>{article.draft?.title ?? article.current_version?.title ?? scheduled?.title ?? '未命名文章'}</b>
                    <small>
                      <strong>{handbookCategories[article.category]}</strong>
                      {article.is_withdrawn && !article.current_version && ' · 已下架'}
                      {versions.map(({ state, version }) => version && (
                        <span key={state}><br /><strong>{state}</strong> · {version.version_label} · 生效日期 {version.effective_date ?? '未设置'}</span>
                      ))}
                    </small>
                  </span>
                  <div className="hb-actions">
                    <button disabled={busy || openingOrder || !canManage} onClick={() => edit(article)}>编辑</button>
                    {article.draft && <button disabled={busy || openingOrder || !canManage} onClick={() => previewSavedDraft(article)}>预览并发布</button>}
                    <details className="hb-more">
                      <summary>更多 <span aria-hidden="true">⋯</span></summary>
                      <div className="hb-menu">
                        {!article.is_withdrawn && article.latest_version && <button disabled={busy || openingOrder || !canManage} onClick={() => void run(() => changeHandbookState('withdraw', article))}>下架</button>}
                        {article.is_withdrawn && article.current_version && <button disabled={busy || openingOrder || !canManage} onClick={() => { setRestoreVersion(''); setRestoring(article); }}>重新上架</button>}
                        {article.draft && <button disabled={busy || openingOrder || !canManage} onClick={() => setDeleting(article)}>删除草稿</button>}
                        <button disabled={busy || openingOrder} onClick={() => void openHistory(article)}>版本历史</button>
                        <button disabled={busy || openingOrder || !canManage} onClick={() => setDeleteArticle(article)}>删除文章</button>
                      </div>
                    </details>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </>
    )}
    {preview && (
      <HandbookPublishPreview
        draft={preview.draft}
        regionNames={preview.draft.region_ids.map(id => regions.find(region => region.id === id)?.name ?? '未启用区域')}
        onClose={() => setPreview(null)}
        onPublish={confirmPublication}
      />
    )}
    {deleting && <div className="hb-overlay" role="dialog" aria-modal="true"><div className="hb-dialog"><h2>删除草稿？</h2><p>确定删除「{deleting.draft?.title}」的草稿吗？已发布版本不受影响。</p><div className="hb-actions"><button disabled={busy || !canManage} onClick={() => setDeleting(null)}>取消</button><button className="hb-primary" disabled={busy || !canManage} onClick={() => void run(() => changeHandbookState('delete_draft', deleting))}>确认删除</button></div></div></div>}
    {historyArticle && <div className="hb-overlay" role="dialog" aria-modal="true" aria-label="版本历史"><div className="hb-dialog"><h2>版本历史</h2>{historyLoading && <p>加载中…</p>}{historyError && <p role="alert">{historyError}</p>}{!historyLoading && !historyError && !history.length && <p>暂无版本记录</p>}{history.map(version => <div key={version.id}><strong>{version.version_label}</strong><p>{version.title} · {versionStateLabels[historyState(version, historyArticle)]} · 生效日期 {version.effective_date ?? '未设置'}</p></div>)}<div className="hb-actions"><button onClick={() => setHistoryArticle(null)}>关闭</button></div></div></div>}
    {deleteArticle && <div className="hb-overlay" role="dialog" aria-modal="true"><div className="hb-dialog"><h2>删除文章？</h2><p>删除后员工将无法阅读该文章，已有版本记录会保留。</p><div className="hb-actions"><button disabled={busy} onClick={() => setDeleteArticle(null)}>取消</button><button className="hb-primary" disabled={busy || !canManage} onClick={() => void run(() => changeHandbookState('delete', deleteArticle))}>确认删除</button></div></div></div>}
    {restoring?.current_version && <div className="hb-overlay" role="dialog" aria-modal="true"><div className="hb-dialog"><h2>重新上架</h2><p>请选择当前已生效的版本。未来版本仍按原定日期生效。</p><label>生效版本<select value={restoreVersion} onChange={e => setRestoreVersion(e.target.value)}><option value="">请选择</option><option value={restoring.current_version.id}>{restoring.current_version.version_label} · {restoring.current_version.effective_date}</option></select></label><div className="hb-actions"><button disabled={busy || !canManage} onClick={() => setRestoring(null)}>取消</button><button className="hb-primary" disabled={busy || !restoreVersion} onClick={() => void run(() => restoreHandbookArticle(restoring, restoreVersion))}>确认上架</button></div></div></div>}
  </section>;
}
