import { useEffect, useMemo, useState } from 'react';
import {
  designerManagementService,
  type DesignerManagementRequest,
  type DesignerManagementSubmittedDeliverable,
  type ManagementDesignStageResult,
} from '../services/designer-management.service';

export type ManagementResults =
  | { state: 'loading' | 'error' }
  | { state: 'ready'; stages: ManagementDesignStageResult[] };

function matchesStage(file: DesignerManagementSubmittedDeliverable, stage: ManagementDesignStageResult) {
  return file.request_id === stage.request_id && file.stage_id === stage.stage_id
    && file.request_item_id === stage.request_item_id;
}

export function useManagementResults(requests: DesignerManagementRequest[], enabled: boolean) {
  const [revision, setRevision] = useState(0);
  const [loaded, setLoaded] = useState<{
    requests: DesignerManagementRequest[];
    revision: number;
    results: Map<string, ManagementResults>;
  }>();

  useEffect(() => {
    if (!enabled || !requests.length) return;
    let active = true;
    const legacy = requests.filter(request => !request.request_items.length).map(request => request.id);
    const items = requests.filter(request => request.request_items.length).map(request => request.id);
    const save = (results: Map<string, ManagementResults>) => {
      if (!active) return;
      setLoaded(current => ({
        requests, revision,
        results: new Map([...(current?.requests === requests && current.revision === revision ? current.results : []), ...results]),
      }));
    };

    if (legacy.length) void designerManagementService.listSubmittedDeliverables(legacy).then(files => {
      save(new Map(requests.filter(request => legacy.includes(request.id)).map(request => {
        const stages = request.stages.filter(stage => stage.stage_type === 'design' && stage.request_item_id === null).map(stage => {
          const result: ManagementDesignStageResult = {
            request_id: request.id, stage_id: stage.id, request_item_id: null, review_mode: 'off',
            status: stage.status, submitted_at: stage.submitted_at, final_submission_id: null, files: [],
          };
          result.files = files.filter(file => matchesStage(file, result));
          return result;
        });
        return [request.id, { state: 'ready', stages }];
      })));
    }).catch(() => save(new Map(legacy.map(id => [id, { state: 'error' }]))));

    if (items.length) void designerManagementService.listItemResults(items).then(rows => {
      save(new Map<string, ManagementResults>(requests.filter(request => items.includes(request.id)).map(request => {
        const expected = request.stages.filter(stage => stage.stage_type === 'design');
        const stages = rows.filter(row => row.request_id === request.id);
        if (stages.length !== expected.length || expected.some(stage => (
          !request.request_items.some(item => item.id === stage.request_item_id)
          || stages.filter(row => row.stage_id === stage.id && row.request_item_id === stage.request_item_id
            && ['off', 'active', 'paused'].includes(row.review_mode) && Array.isArray(row.files)
            && row.files.every(file => matchesStage(file, row))).length !== 1
        ))) return [request.id, { state: 'error' }];
        return [request.id, { state: 'ready', stages }];
      })));
    }).catch(() => save(new Map(items.map(id => [id, { state: 'error' }]))));

    return () => { active = false; };
  }, [requests, enabled, revision]);

  const results = useMemo(() => enabled && loaded?.requests === requests && loaded.revision === revision
    ? loaded.results : new Map<string, ManagementResults>(), [enabled, loaded, requests, revision]);
  return { results, retry: () => setRevision(value => value + 1) };
}

export function latestManagementResult(result: ManagementResults | undefined) {
  if (!result || result.state === 'loading') return '读取中…';
  if (result.state !== 'ready') return '成果读取失败';
  const latest = result.stages.flatMap(stage => {
    const newestFile = stage.files.reduce<DesignerManagementSubmittedDeliverable | undefined>((latest, file) =>
      !latest || file.version_number > latest.version_number ? file : latest, undefined);
    const legacySubmission = newestFile && (!stage.submitted_at
      || Date.parse(newestFile.submitted_at) >= Date.parse(stage.submitted_at)) ? newestFile.submission_id : null;
    const submissionId = stage.final_submission_id
      ?? (stage.request_item_id === null ? legacySubmission : stage.latest_submission_id);
    const count = stage.files.filter(file => file.submission_id === submissionId).length;
    const submittedAt = stage.submitted_at || newestFile?.submitted_at;
    return submittedAt || submissionId ? [{ stage, count, submittedAt }] : [];
  }).sort((a, b) => (Date.parse(b.submittedAt ?? '') || 0) - (Date.parse(a.submittedAt ?? '') || 0))[0];
  if (!latest) return '未提交';
  const status = latest.stage.final_submission_id ? '已定稿'
    : latest.stage.status === 'revision' ? '退回修改'
    : latest.stage.status === 'awaiting_agent_confirmation' ? '待审核' : '已提交';
  return latest.count ? `${status} · ${latest.count} 个文件` : `${status}（无文件）`;
}
