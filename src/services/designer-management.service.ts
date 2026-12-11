import { supabase } from '../lib/supabase';
import { designerRequestService, type DesignerReferenceAttachment, type DesignerStage, type DisplayEmployee, type DesignType, type TaskType, type WorkMode } from './designer-request.service';

export type DesignerManagementItem = { id: string; item_type: string; item_name: string | null; content: string | null; special_content: string | null; style: string | null; color: string | null; specification: string | null; sort_order: number };
export type DesignerManagementSubmittedDeliverable = { id: string; request_id: string; stage_id: string; request_item_id: string | null; storage_path: string; original_name: string; content_type: 'image/jpeg' | 'image/png' | 'image/webp' | 'application/pdf'; size_bytes: number; submission_id: string; version_number: number; created_at: string; submitted_at: string };
export type DesignerManagementRequest = { id: string; creator_profile_id: string | null; request_type: DesignType; task_type: TaskType | null; other_design_type: string | null; work_mode: WorkMode | null; status: string; creator_name: string | null; platform_user_id: string | null; platform_public_id?: string | null; platform?: string | null; platform_account: string | null; event_start_at: string | null; event_end_at: string | null; design_content: string | null; special_content: string | null; style: string | null; color: string | null; specification: string | null; live_room: string | null; reference_material_status: 'not_required' | 'provided'; reference_note: string | null; reference_urls: string[]; design_urls: string[]; created_at: string; applicant: DisplayEmployee | null; creator: { manager: DisplayEmployee | null } | null; region: { name: string | null } | null; stages: DesignerStage[]; request_items: DesignerManagementItem[]; reference_attachments: DesignerReferenceAttachment[] };
type Snapshot = { requests?: DesignerManagementRequest[] };
export type ManagementDesignStageResult = {
  request_id: string;
  stage_id: string;
  request_item_id: string | null;
  review_mode: 'active' | 'paused' | 'off';
  status: DesignerStage['status'];
  submitted_at: string | null;
  latest_submission_id?: string | null;
  final_submission_id: string | null;
  files: DesignerManagementSubmittedDeliverable[];
};
type Result<T> = { data: T[] | null; error: unknown };
type LegacyResultsQuery = PromiseLike<Result<DesignerManagementSubmittedDeliverable>> & {
  in(column: 'request_id', values: string[]): LegacyResultsQuery;
  order(column: 'id'): LegacyResultsQuery;
  range(from: number, to: number): LegacyResultsQuery;
};
type SubmittedDeliverablesRpcClient = {
  rpc(name: 'list_management_designer_submitted_deliverables'): LegacyResultsQuery;
  rpc(name: 'list_management_designer_item_review_results', args: { p_request_ids: string[] }): PromiseLike<Result<ManagementDesignStageResult>>;
};
const normalize = (request: DesignerManagementRequest): DesignerManagementRequest => ({ ...request, stages: request.stages ?? [], request_items: request.request_items ?? [], reference_attachments: request.reference_attachments ?? [], reference_urls: request.reference_urls ?? [], design_urls: request.design_urls ?? [] });
const submittedDeliverablesRpc = supabase as unknown as SubmittedDeliverablesRpcClient;

export const designerManagementService = {
  async listRequests() { const { data, error } = await supabase.rpc('list_management_designer_requests'); if (error) throw error; return ((data as Snapshot | null)?.requests ?? []).map(normalize); },
  async listSubmittedDeliverables(requestIds: string[]) {
    const files: DesignerManagementSubmittedDeliverable[] = [];
    const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await submittedDeliverablesRpc.rpc('list_management_designer_submitted_deliverables')
        .in('request_id', requestIds).order('id').range(offset, offset + pageSize - 1);
      if (error) throw error;
      if (!Array.isArray(data)) throw new Error('旧版成果返回数据无效。');
      files.push(...data);
      if (data.length < pageSize) return files;
    }
  },
  async listItemResults(requestIds: string[]) {
    const { data, error } = await submittedDeliverablesRpc.rpc('list_management_designer_item_review_results', { p_request_ids: requestIds });
    if (error) throw error;
    if (!Array.isArray(data)) throw new Error('项目成果返回数据无效。');
    return data;
  },
  async getSubmittedDeliverableSignedUrl(path: string, download?: string) { const { data, error } = await supabase.storage.from('designer-stage-deliverables').createSignedUrl(path, 60, download ? { download } : undefined); if (error) throw error; return data.signedUrl; },
  getReferenceSignedUrl: designerRequestService.getReferenceSignedUrl,
  getReferenceDownloadSignedUrl: designerRequestService.getReferenceDownloadSignedUrl,
};
