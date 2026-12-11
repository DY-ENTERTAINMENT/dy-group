import { useEffect, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronRight, SearchX } from 'lucide-react';
import { HandbookArticleBody, handbookCategories } from '../handbook/HandbookArticleBody';
import { HandbookSearch } from '../handbook/HandbookSearch';
import { NotificationRecordDot, NotificationTargetDot, useReadNotification } from '../components/NotificationState';
import { listVisibleHandbookArticles, type HandbookArticle } from '../services/handbook.service';
import '../styles/handbook.css';

export function HandbookLivePage() {
  const [articles, setArticles] = useState<HandbookArticle[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<HandbookArticle['category'] | null>(null);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [mobileListOpen, setMobileListOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const query = search.trim();

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    const timer = window.setTimeout(async () => {
      try {
        const result = await listVisibleHandbookArticles(query);
        if (active) setArticles(result);
      } catch (cause) {
        if (active) {
          setArticles([]);
          setError(cause instanceof Error ? `无法读取文章：${cause.message}` : '无法读取文章，请检查访问权限或稍后重试。');
        }
      } finally {
        if (active) setLoading(false);
      }
    }, query ? 240 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query]);

  const category = selectedCategory ?? articles[0]?.category ?? 'company_policy';
  const list = articles.filter((article) => article.category === category);
  const article = list.find((item) => item.article_id === selected) ?? list[0];
  const opened = !loading && !error && !mobileListOpen && article?.article_id === selected ? article : undefined;
  useReadNotification('employee-handbook', opened?.article_id, 'handbook', opened?.version_id);
  const emptyTitle = query ? '没有找到匹配的文章' : articles.length ? '此分类暂无文章' : '暂无可阅读的文章';

  return (
    <section className="hb" aria-label="员工手册">
      <div className="hb-reader-tools">
        <nav className="hb-tabs" aria-label="手册分类">
          {(Object.keys(handbookCategories) as HandbookArticle['category'][]).map(key => (
            <button
              key={key}
              type="button"
              className={category === key ? 'active' : ''}
              aria-pressed={category === key}
              onClick={() => { setSelectedCategory(key); setSelected(null); }}
            >
              {handbookCategories[key]}<NotificationTargetDot targets={[{ menu: 'employee-handbook', tab: key }]} />
            </button>
          ))}
        </nav>
        <HandbookSearch
          label="搜索员工手册"
          placeholder="搜索文章标题或正文"
          value={search}
          onChange={value => { setSearch(value); setSelected(null); setMobileListOpen(true); }}
        />
      </div>
      {loading ? (
        <p className="hb-list hb-empty hb-state" role="status">正在读取文章…</p>
      ) : error ? (
        <p className="hb-error" role="alert">{error}</p>
      ) : article ? (
        <div className={`hb-layout${mobileListOpen ? '' : ' selected'}`}>
          <div className="hb-list" aria-label="文章列表">
            {list.map(item => (
              <button
                key={item.article_id}
                type="button"
                className={`hb-item${article.article_id === item.article_id ? ' active' : ''}`}
                aria-current={article.article_id === item.article_id ? 'true' : undefined}
                onClick={() => { setSelected(item.article_id); setMobileListOpen(false); }}
              >
                <BookOpen size={18} aria-hidden="true" />
                <span><b>{item.title}<NotificationRecordDot menu="employee-handbook" record={item.article_id} /></b><small>版本 {item.version_label} · 更新 {item.updated_at.slice(0, 10)}</small></span>
                <ChevronRight size={17} aria-hidden="true" />
              </button>
            ))}
          </div>
          <article className="hb-detail">
            <button className="hb-back" type="button" onClick={() => setMobileListOpen(true)}>
              <ArrowLeft size={16} aria-hidden="true" /> 返回文章列表
            </button>
            <span className="hb-tag">{handbookCategories[category]}</span>
            <h2>{article.title}</h2>
            <div className="hb-meta hb-article-meta">
              <span>版本 {article.version_label}</span>
              <span>生效日期 {article.effective_date}</span>
              <span>更新时间 {article.updated_at.slice(0, 10)}</span>
            </div>
            <hr />
            {article.body.trim() ? <HandbookArticleBody body={article.body} /> : <p className="hb-sub">本篇文章暂无正文。</p>}
          </article>
        </div>
      ) : (
        <div className="hb-list hb-empty hb-state" role="status">
          {query ? <SearchX size={24} aria-hidden="true" /> : <BookOpen size={24} aria-hidden="true" />}
          <strong>{emptyTitle}</strong>
          {query && <span>试试其他关键词，或切换分类。</span>}
        </div>
      )}
    </section>
  );
}
