import { supabase } from '../lib/supabase';
import { validateHandbookPdf } from '../handbook/pdf';

/** Contract for the review-only handbook migration; never falls back to mock data. */
export type HandbookArticle = {
  article_id: string;
  version_id: string;
  category: 'company_policy' | 'system_guide';
  title: string;
  body: string;
  version_label: string;
  effective_date: string;
  updated_at: string;
};

export async function listVisibleHandbookArticles(search = ''): Promise<HandbookArticle[]> {
  return handbookRpc('handbook_list_visible', { p_search: search.trim() || null });
}

export type HandbookDraft = {
  id: string; title: string; body: string; version_label: string;
  effective_date: string | null; region_scope: 'all' | 'selected'; region_ids: string[];
};
export type HandbookManagementArticle = {
  id: string; category: 'company_policy' | 'system_guide'; revision: number;
  sort_order?: number;
  is_withdrawn: boolean; draft: HandbookDraft | null;
  current_version: (HandbookDraft & { status: 'published' }) | null;
  latest_version: (HandbookDraft & { status: 'published' }) | null;
};
export type HandbookOrderChange = {
  category: HandbookManagementArticle['category'];
  expected: { id: string; sort_order: number }[];
  article_ids: string[];
};
export type HandbookDraftInput = {
  article_id?: string; revision?: number; category: HandbookManagementArticle['category'];
  title: string; body: string; version_label: string; effective_date: string | null;
  region_scope: 'all' | 'selected'; region_ids: string[];
};

type HandbookManagementAccess = {
  can_use: boolean;
  can_manage_all_regions: boolean;
  regions: { id: string; name: string }[];
};

type HandbookRpcName = 'handbook_list_visible' | 'handbook_management_access' |
  'handbook_management_list' | 'handbook_management_history' | 'handbook_manage' |
  'handbook_attachment_action' | 'handbook_save_order';

async function handbookRpc<T>(name: HandbookRpcName, args?: Record<string, unknown>): Promise<T> {
  // Generated types do not yet include the review candidate's RPCs.
  const client = supabase as unknown as { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }> };
  const { data, error } = await client.rpc(name, args);
  if (error) {
    if (name === 'handbook_save_order' && error.code === '40001') {
      throw new Error('文章顺序或管理范围已更新。请取消并重新进入自由排序。');
    }
    throw new Error(error.message);
  }
  if (data === null) throw new Error('服务器未返回手册数据');
  return data;
}
export function listHandbookManagement(): Promise<HandbookManagementArticle[]> {
  return handbookRpc('handbook_management_list');
}
export function saveHandbookOrder(changes: HandbookOrderChange[]): Promise<boolean> {
  return handbookRpc('handbook_save_order', { p_changes: changes });
}
export function getHandbookManagementAccess(): Promise<HandbookManagementAccess> {
  return handbookRpc('handbook_management_access');
}
export type HandbookHistoryVersion = HandbookDraft & { status: 'draft' | 'published'; created_at: string; updated_at: string };
export function listHandbookHistory(articleId: string): Promise<HandbookHistoryVersion[]> {
  return handbookRpc('handbook_management_history', { p_article_id: articleId });
}
export function saveHandbookDraft(draft: HandbookDraftInput) {
  return handbookRpc<{ article_id: string; revision: number }>('handbook_manage', {
    p_action: draft.article_id ? 'save' : 'create', p_payload: draft,
  });
}
type HandbookArticleRevision = Pick<HandbookManagementArticle, 'id' | 'revision'>;

export function changeHandbookState(action: 'publish' | 'withdraw' | 'delete_draft' | 'delete', article: HandbookArticleRevision) {
  return handbookRpc<{ article_id: string; revision: number }>('handbook_manage', {
    p_action: action, p_payload: { article_id: article.id, revision: article.revision },
  });
}
export function restoreHandbookArticle(article: HandbookArticleRevision, versionId: string) {
  return handbookRpc<{ article_id: string; revision: number }>('handbook_manage', {
    p_action: 'restore', p_payload: { article_id: article.id, revision: article.revision, version_id: versionId },
  });
}
export type HandbookAttachment = { id: string; original_name: string; size_bytes: number };
function attachmentAction<T>(action: string, payload: Record<string, unknown>): Promise<T> {
  return handbookRpc<T>('handbook_attachment_action', { p_action: action, p_payload: payload });
}
export function listHandbookAttachments(versionId: string): Promise<HandbookAttachment[]> {
  return attachmentAction('list', { version_id: versionId });
}
export async function uploadHandbookPdf(articleId: string, versionId: string, revision: number, file: File): Promise<void> {
  const validation = validateHandbookPdf(file);
  if (validation) throw new Error(validation);
  const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
  if (header.length !== 5 || String.fromCharCode(...header) !== '%PDF-') throw new Error('文件内容不是有效的 PDF。');
  void articleId; void versionId; void revision;
  throw new Error('附件上传尚未启用：服务端授权和文件安全校验尚待完成。');
}
export async function openHandbookPdf(attachmentId: string, download = false): Promise<string> {
  void attachmentId; void download;
  throw new Error('附件访问尚未启用：服务端权限校验尚待完成。');
}
export async function removeHandbookPdf(attachmentId: string, articleId: string, revision: number): Promise<void> {
  void attachmentId; void articleId; void revision;
  throw new Error('附件移除尚未启用：服务端权限校验尚待完成。');
}
