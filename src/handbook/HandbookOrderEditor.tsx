import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react';
import { handbookCategories } from './HandbookArticleBody';
import type { HandbookManagementArticle, HandbookOrderChange } from '../services/handbook.service';

export type SortableHandbookArticle = HandbookManagementArticle & { sort_order: number };
type Category = SortableHandbookArticle['category'];
const categories = Object.keys(handbookCategories) as Category[];

type Props = {
  articles: SortableHandbookArticle[];
  initialCategory: Category;
  onCancel: () => void;
  onSave: (changes: HandbookOrderChange[]) => Promise<void>;
};

function getOrder(articles: SortableHandbookArticle[]) {
  return {
    company_policy: articles.filter(article => article.category === 'company_policy'),
    system_guide: articles.filter(article => article.category === 'system_guide'),
  };
}

function getScrollParent(element: HTMLElement): Element {
  for (let parent = element.parentElement; parent; parent = parent.parentElement) {
    if (parent.scrollHeight > parent.clientHeight && /auto|scroll/.test(getComputedStyle(parent).overflowY)) {
      return parent;
    }
  }
  return document.scrollingElement ?? document.documentElement;
}

export function HandbookOrderEditor({ articles, initialCategory, onCancel, onSave }: Props) {
  const [baseline] = useState(() => getOrder(articles));
  const [orders, setOrders] = useState(baseline);
  const [category, setCategory] = useState(initialCategory);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [dropEdge, setDropEdge] = useState('');
  const listRef = useRef<HTMLOListElement>(null);
  const drag = useRef<{ id: string; pointerId: number; x: number; y: number; scrollParent: Element } | null>(null);
  const scrollFrame = useRef<number | null>(null);
  const rows = orders[category];
  const changedCategories = categories.filter(key => orders[key].some((article, index) => article.id !== baseline[key][index].id));

  function move(id: string, targetId: string, after: boolean) {
    if (saving || id === targetId) return;
    setOrders(previous => {
      const list = previous[category];
      const article = list.find(item => item.id === id);
      if (!article) return previous;
      const next = list.filter(item => item.id !== id);
      const target = next.findIndex(item => item.id === targetId);
      if (target === -1) return previous;
      next.splice(target + (after ? 1 : 0), 0, article);
      return { ...previous, [category]: next };
    });
  }

  useEffect(() => () => {
    if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
  }, []);

  function getDropTarget(x: number, y: number) {
    const row = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-hb-order-id]');
    const id = row?.dataset.hbOrderId;
    if (!row || !id || !listRef.current?.contains(row) || id === drag.current?.id) return null;
    const rect = row.getBoundingClientRect();
    return { id, after: y > rect.top + rect.height / 2 };
  }

  function highlightDropTarget(x: number, y: number) {
    const target = getDropTarget(x, y);
    setDropEdge(target ? target.id + (target.after ? ':after' : '') : '');
  }

  function scrollDuringDrag() {
    const active = drag.current;
    if (!active) return;
    const { x, y, scrollParent } = active;
    const bounds = scrollParent.getBoundingClientRect();
    const top = scrollParent === document.scrollingElement ? 0 : Math.max(0, bounds.top);
    const bottom = scrollParent === document.scrollingElement ? window.innerHeight : Math.min(window.innerHeight, bounds.bottom);
    const edge = 56;
    const speed = y < top + edge ? (y - top - edge) / 4 : Math.max(0, y - bottom + edge) / 4;
    if (speed) {
      scrollParent.scrollTop += Math.max(-18, Math.min(18, speed));
      highlightDropTarget(x, y);
    }
    scrollFrame.current = requestAnimationFrame(scrollDuringDrag);
  }

  function beginDrag(event: PointerEvent<HTMLSpanElement>, id: string) {
    if (saving || drag.current || event.button !== 0 || !event.isPrimary) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = {
      id, pointerId: event.pointerId, x: event.clientX, y: event.clientY,
      scrollParent: getScrollParent(event.currentTarget),
    };
    scrollFrame.current = requestAnimationFrame(scrollDuringDrag);
  }

  function trackDrag(event: PointerEvent<HTMLSpanElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    active.x = event.clientX;
    active.y = event.clientY;
    highlightDropTarget(active.x, active.y);
  }

  function endDrag() {
    drag.current = null;
    if (scrollFrame.current !== null) cancelAnimationFrame(scrollFrame.current);
    scrollFrame.current = null;
    setDropEdge('');
  }

  function drop(event: PointerEvent<HTMLSpanElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const target = getDropTarget(event.clientX, event.clientY);
    if (target) move(active.id, target.id, target.after);
    endDrag();
  }

  async function save() {
    if (saving || !changedCategories.length) return;
    setSaving(true);
    setError('');
    endDrag();
    try {
      await onSave(changedCategories.map(key => ({
        category: key,
        expected: baseline[key].map(({ id, sort_order }) => ({ id, sort_order })),
        article_ids: orders[key].map(article => article.id),
      })));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '无法保存排序，请稍后重试。');
      setSaving(false);
    }
  }

  return (
    <section className="hb-order hb-admin" aria-labelledby="hb-order-title" aria-busy={saving}>
      <header className="hb-order-header">
        <h2 id="hb-order-title">自由排序</h2>
        <p className="hb-sub">拖动或使用上下箭头调整顺序。这里显示当前分类中你可管理的全部文章，保存后员工阅读顺序同步更新。</p>
        <nav className="hb-tabs" aria-label="排序分类">
          {categories.map(key => (
            <button key={key} type="button" disabled={saving} aria-pressed={category === key}
              className={category === key ? 'active' : ''} onClick={() => { endDrag(); setCategory(key); }}>
              {handbookCategories[key]}
            </button>
          ))}
        </nav>
      </header>
      {rows.length ? (
        <ol ref={listRef} className="hb-order-list" aria-label={`${handbookCategories[category]}排序列表`}>
          {rows.map((article, index) => {
            const { id } = article;
            const title = article.draft?.title ?? article.latest_version?.title ?? '未命名文章';
            return (
              <li key={id} data-hb-order-id={id}
                className={`hb-order-row${dropEdge === id ? ' drop-before' : dropEdge === id + ':after' ? ' drop-after' : ''}`}>
                <span className="hb-order-grip" title="拖动排序" aria-hidden="true"
                  onPointerDown={event => beginDrag(event, id)} onPointerMove={trackDrag}
                  onPointerUp={drop} onPointerCancel={endDrag} onLostPointerCapture={endDrag}>
                  <GripVertical size={20} />
                </span>
                <span className="hb-order-number" aria-label={`第 ${index + 1} 位`}>{index + 1}</span>
                <span className="hb-row-info">
                  <b>{title}</b>
                  <small>{article.is_withdrawn ? '已下架' : article.current_version ? '已发布' : '尚未生效'}{article.draft ? ' · 有草稿' : ''}</small>
                </span>
                <div className="hb-order-move">
                  <button type="button" disabled={saving || index === 0} aria-label={`上移 ${title}`}
                    onClick={() => move(id, rows[index - 1].id, false)}><ArrowUp size={18} aria-hidden="true" /></button>
                  <button type="button" disabled={saving || index === rows.length - 1} aria-label={`下移 ${title}`}
                    onClick={() => move(id, rows[index + 1].id, true)}><ArrowDown size={18} aria-hidden="true" /></button>
                </div>
              </li>
            );
          })}
        </ol>
      ) : <p className="hb-empty" role="status">此分类暂无可管理的文章。</p>}
      <footer className="hb-order-footer">
        {error && <p className="hb-error" role="alert">{error}</p>}
        <div className="hb-actions">
          <button type="button" disabled={saving} onClick={onCancel}>取消</button>
          <button type="button" className="hb-primary" disabled={saving || !changedCategories.length} onClick={() => void save()}>
            {saving ? '保存中…' : '保存排序'}
          </button>
        </div>
      </footer>
    </section>
  );
}
