import { supabase } from '../lib/supabase';
import { productionFeatureEnabled, productionResultsEnabled, type ProductionAttachment, type ProductionEvent, type ProductionFinalAsset, type ProductionTask } from './designer-production-contract';

type RpcClient = { rpc(name: string, args?: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }> };
const client = supabase as unknown as RpcClient;
type PendingUpload = { operationId: string; stageId: string; userId: string };
export type PendingProductionUpload = { operationId: string; name: string; state: 'object_present' | 'object_missing' };
const journalKey = (userId: string, stageId: string) => `dy-production-upload-v1:${userId}:${stageId}`;
function readPending(userId: string, stageId: string): PendingUpload | null {
  const value = localStorage.getItem(journalKey(userId, stageId));
  if (!value) return null;
  try {
    const entry: unknown = JSON.parse(value);
    if (entry && typeof entry === 'object') {
      const row = entry as Record<string, unknown>;
      if (row.userId === userId && row.stageId === stageId && typeof row.operationId === 'string' && /^[0-9a-f-]{36}$/i.test(row.operationId)) return row as PendingUpload;
    }
  } catch { /* A corrupt record must block a new upload. */ }
  throw new Error('本地上传记录无法读取，请联系管理员核对后处理。');
}
async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('登录状态不可用，请重新登录。');
  return data.user.id;
}
function ensureEnabled() { if (!productionFeatureEnabled) throw new Error('制作进度尚未启用。'); }
function ensureResultsEnabled() { ensureEnabled(); if (!productionResultsEnabled) throw new Error('制作成果功能尚未启用。'); }
async function call(name: string, args?: Record<string, unknown>): Promise<unknown> {
  ensureEnabled();
  const { data, error } = await client.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}
type FinalManifestAsset = ProductionFinalAsset & { storagePath: string };
async function loadFinalManifest(stageId: string): Promise<FinalManifestAsset[]> {
  const data = await call('read_designer_production_final_manifest', { p_stage_id: stageId });
  if (!Array.isArray(data) || !data.every((raw: unknown) => {
    if (!raw || typeof raw !== 'object') return false;
    const row = raw as Record<string, unknown>;
    return typeof row.id === 'string' && /^[0-9a-f-]{36}$/i.test(row.id)
      && typeof row.storagePath === 'string' && row.storagePath.length > 0
      && typeof row.contentType === 'string' && ['image/jpeg','image/png','image/webp','application/pdf'].includes(row.contentType);
  })) throw new Error('最终设计图不可读取。');
  return data as FinalManifestAsset[];
}
export const designerProductionService = {
  async list(): Promise<ProductionTask[]> {
    const data = await call('list_designer_production_tasks');
    if (!Array.isArray(data)) throw new Error('制作任务数据格式无效。');
    const valid = data.every((task: unknown) => {
      if (!task || typeof task !== 'object') return false;
      const row = task as Record<string, unknown>;
      return typeof row.stageId === 'string' && typeof row.requestId === 'string' && typeof row.creator === 'string'
        && typeof row.agent === 'string' && typeof row.itemName === 'string'
        && ['unclaimed', 'arranging', 'waiting', 'completed'].includes(String(row.status));
    });
    if (!valid) throw new Error('制作任务数据格式无效，请联系管理员。');
    return data as ProductionTask[];
  },
  async claim(stageId: string): Promise<void> {
    await call('claim_designer_production_stage', { p_stage_id: stageId });
  },
  async finalManifest(stageId: string): Promise<ProductionFinalAsset[]> {
    return (await loadFinalManifest(stageId)).map(({ id, contentType }) => ({ id, contentType }));
  },
  async readFinalDesign(stageId: string, asset: ProductionFinalAsset): Promise<Blob> {
    const first = (await loadFinalManifest(stageId)).find(item => item.id === asset.id && item.contentType === asset.contentType);
    if (!first) throw new Error('最终设计图不可读取。');
    const { data, error } = await supabase.storage.from('designer-stage-deliverables').download(first.storagePath);
    if (error || !(data instanceof Blob)) throw new Error('最终设计图核对失败或不可读取。');
    const latest = (await loadFinalManifest(stageId)).find(item => item.id === first.id && item.storagePath === first.storagePath && item.contentType === first.contentType);
    if (!latest) throw new Error('最终设计图或访问权限已变化。');
    return new Blob([data], { type: asset.contentType });
  },
  async saveArrangement(stageId: string, date: string | null, note: string): Promise<void> {
    await call('save_designer_production_arrangement', { p_stage_id: stageId, p_expected_date: date, p_note: note });
  },
  async confirmArrangement(stageId: string, date: string, note: string): Promise<void> {
    await call('confirm_designer_production_with_arrangement', { p_stage_id: stageId, p_expected_date: date, p_note: note });
  },
  async uploadResult(stageId: string, file: File): Promise<void> {
    ensureResultsEnabled();
    const extensions: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'application/pdf': 'pdf' };
    if (!extensions[file.type] || file.size <= 0 || file.size > 10 * 1024 * 1024) throw new Error('请选择不超过 10 MB 的 JPG、PNG、WebP 或 PDF 文件。');
    if (!crypto?.randomUUID) throw new Error('浏览器不支持安全上传。');
    const userId = await currentUserId();
    if (readPending(userId, stageId)) throw new Error('此任务存在未确认的上传，请先核对上传状态。');
    if ((await this.listPendingResults(stageId)).length) throw new Error('此任务存在未完成的上传，请先核对上传状态。');
    const operationId = crypto.randomUUID();
    // Persist before the first network request: even an ambiguous prepare response is traceable.
    localStorage.setItem(journalKey(userId, stageId), JSON.stringify({ operationId, stageId, userId }));
    try {
      const path = await call('prepare_designer_production_upload', { p_stage_id: stageId, p_operation_id: operationId, p_name: file.name, p_content_type: file.type, p_size: file.size });
      if (typeof path !== 'string' || !path) throw new Error('上传会话返回无效路径。');
      const { error } = await supabase.storage.from('designer-production-results').upload(path, file, { upsert: false, contentType: file.type });
      if (error) throw error;
      await call('register_designer_production_upload', { p_operation_id: operationId });
      localStorage.removeItem(journalKey(userId, stageId));
    } catch (error) {
      throw new Error(`上传结果未确认，请联系管理员核对操作 ${operationId}；不要重复上传。${error instanceof Error ? error.message : ''}`);
    }
  },
  hasPendingResult(userId: string, stageId: string): boolean { return Boolean(readPending(userId, stageId)); },
  async listPendingResults(stageId: string): Promise<PendingProductionUpload[]> {
    ensureResultsEnabled();
    const data = await call('list_designer_production_pending_uploads', { p_stage_id: stageId });
    if (!Array.isArray(data) || !data.every(x => x && typeof x.operationId === 'string' && /^[0-9a-f-]{36}$/i.test(x.operationId) && typeof x.name === 'string' && ['object_present', 'object_missing'].includes(x.state))) throw new Error('未完成上传记录格式无效。');
    return data as PendingProductionUpload[];
  },
  async recoverResultOperation(stageId: string, operationId: string): Promise<void> {
    ensureResultsEnabled();
    const sessions = await this.listPendingResults(stageId);
    if (!sessions.some(item => item.operationId === operationId)) throw new Error('上传记录不可用，请刷新成果列表。');
    const state = await call('inspect_designer_production_upload', { p_operation_id: operationId });
    if (state === 'object_present') await call('register_designer_production_upload', { p_operation_id: operationId });
    else if (state !== 'registered') throw new Error('上传对象尚未确认，请联系管理员核对；不要重复上传。');
    const userId = await currentUserId();
    if (readPending(userId, stageId)?.operationId === operationId) localStorage.removeItem(journalKey(userId, stageId));
  },
  async recoverResult(stageId: string): Promise<void> {
    ensureResultsEnabled();
    const userId = await currentUserId(); const pending = readPending(userId, stageId);
    if (!pending) throw new Error('当前浏览器没有待核对的上传记录。');
    const result = await call('inspect_designer_production_upload', { p_operation_id: pending.operationId });
    if (result === 'registered') { localStorage.removeItem(journalKey(userId, stageId)); return; }
    if (result === 'object_present') {
      await call('register_designer_production_upload', { p_operation_id: pending.operationId });
      localStorage.removeItem(journalKey(userId, stageId)); return;
    }
    throw new Error(`上传尚未确认，请联系管理员核对操作 ${pending.operationId}；不要重复上传。`);
  },
  async complete(stageId: string): Promise<void> { await call('complete_designer_production_task', { p_stage_id: stageId }); },
  async listResults(stageId: string): Promise<ProductionAttachment[]> {
    ensureResultsEnabled(); const data = await call('list_designer_production_results', { p_stage_id: stageId });
    if (!Array.isArray(data) || !data.every(x => x && typeof x.id === 'string' && typeof x.name === 'string' && typeof x.contentType === 'string' && typeof x.storagePath === 'string')) throw new Error('制作成果数据格式无效。');
    return data as ProductionAttachment[];
  },
  async resultUrl(path: string): Promise<string> {
    ensureResultsEnabled(); const { data, error } = await supabase.storage.from('designer-production-results').createSignedUrl(path, 60);
    if (error || !data?.signedUrl) throw new Error(error?.message ?? '无法读取成果附件。');
    return data.signedUrl;
  },
  async history(stageId: string): Promise<ProductionEvent[]> {
    const data = await call('list_designer_production_history', { p_stage_id: stageId });
    if (!Array.isArray(data) || !data.every(x => x && typeof x.eventType === 'string' && typeof x.occurredAt === 'string' && (x.actorName === null || typeof x.actorName === 'string'))) throw new Error('处理记录数据格式无效。');
    return data as ProductionEvent[];
  },
};
