import { useEffect, useId, useRef } from 'react';
import type { HandbookDraftInput } from '../services/handbook.service';
import { HandbookArticleBody, handbookCategories } from './HandbookArticleBody';

type HandbookPublishPreviewProps = {
  draft: HandbookDraftInput;
  regionNames: string[];
  onClose: () => void;
  onPublish: () => void;
};

export function HandbookPublishPreview({ draft, regionNames, onClose, onPublish }: HandbookPublishPreviewProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  return (
    <dialog
      className="hb-publish-dialog"
      ref={dialog}
      aria-labelledby={headingId}
      onCancel={event => { event.preventDefault(); onClose(); }}
    >
      <header className="hb-publish-header"><h2 id={headingId}>发布前预览</h2></header>
      <article className="hb-publish-content">
        <span className="hb-tag">{handbookCategories[draft.category]}</span>
        <h3>{draft.title}</h3>
        <div className="hb-meta hb-article-meta">
          <span>版本 {draft.version_label}</span>
          <span>生效日期 {draft.effective_date}</span>
          <span>适用区域 {draft.region_scope === 'all' ? '全部区域' : regionNames.join('、')}</span>
        </div>
        {draft.body.trim() ? <HandbookArticleBody body={draft.body} /> : <p className="hb-sub">本篇文章暂无正文。</p>}
      </article>
      <footer className="hb-actions hb-publish-actions">
        <button type="button" onClick={onClose} autoFocus>返回</button>
        <button type="button" className="hb-primary" onClick={onPublish}>确认发布</button>
      </footer>
    </dialog>
  );
}
