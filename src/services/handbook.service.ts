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

const handbookManageFallback = '暂时无法完成操作，请稍后重试。';

function handbookManageError(error: { code?: string; message: string }): string {
  if (error.code === '40001' || error.message === 'Draft not found') {
    return '文章或草稿已更新，请刷新列表后再试。';
  }
  if (error.code === '42501') return '您没有操作此文章或所选区域的权限。';
  if (error.code === '23505') {
    if (/handbook_article_versions_article_id_version_label_key|handbook_version_label_normalized_unique/.test(error.message)) {
      return '此文章已使用该版本编号，请填写新的版本编号。';
    }
    if (error.message.includes('handbook_published_effective_date_unique')) {
      return '系统目前不支持同一篇文章使用相同的生效日期，请联系管理员。';
    }
    if (error.message.includes('handbook_one_draft_per_article')) {
      return '此文章已有草稿，请刷新后编辑现有草稿。';
    }
  }
  if (error.message === 'Effective date required') return '请先设置生效日期。';
  if (error.code === '22007' || error.code === '22008') return '请输入有效的生效日期。';
  if (error.message === 'Inactive or invalid region' || error.message === 'Invalid region scope') {
    return '请重新选择有效的适用区域。';
  }
  if (error.message === 'Title and version are required') return '请填写标题和版本编号。';
  if (error.message === 'Selected version is not the current effective version' || error.message === 'Article is not withdrawn') {
    return '文章状态已更新，请刷新列表后再试。';
  }
  if (error.message === 'Draft has protected PDF metadata; soft-delete the article or keep the draft') {
    return '此草稿包含受保护的附件，无法单独删除。';
  }
  return handbookManageFallback;
}

async function handbookRpc<T>(name: HandbookRpcName, args?: Record<string, unknown>): Promise<T> {
  // Generated types do not yet include the review candidate's RPCs.
  const client = supabase as unknown as { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: T | null; error: { code?: string; message: string } | null }> };
  const { data, error } = await Promise.resolve().then(() => client.rpc(name, args)).catch((cause: unknown) => {
    if (name === 'handbook_manage') throw new Error(handbookManageFallback);
    throw cause;
  });
  if (error) {
    if (name === 'handbook_manage') throw new Error(handbookManageError(error));
    if (name === 'handbook_save_order' && error.code === '40001') {
      throw new Error('文章顺序或管理范围已更新。请取消并重新进入自由排序。');
    }
    throw new Error(error.message);
  }
  if (data === null) throw new Error(name === 'handbook_manage' ? handbookManageFallback : '服务器未返回手册数据');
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
export type HandbookVersionState = 'draft' | 'current' | 'historical' | 'scheduled' | 'withdrawn';
export type HandbookHistoryVersion = HandbookDraft & {
  status: 'draft' | 'published'; display_status?: HandbookVersionState; created_at: string; updated_at: string;
};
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
