import { useEffect, useState } from 'react';
import { readReviewMode } from '../services/designer-review-mode';
import { DesignerReviewConnected, type ReviewConnectedProps } from './DesignerReviewConnected';
import { DesignerReviewWorkspace } from './DesignerReviewWorkspace';

export type Mode = 'unknown' | 'off' | 'active' | 'paused';
export async function getReviewStageMode(requestId:string, stageId:string, itemId:string):Promise<Mode> { return readReviewMode({ requestId, stageId, itemId }); }
function useReviewModeCheck(requestId: string, stageId?: string, itemId?: string | null) {
  const key = stageId && itemId ? `${requestId}:${stageId}:${itemId}` : '';
  const [state, setState] = useState<{ key: string; mode: Mode }>();
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!stageId || !itemId) return;
    let active = true;
    let sequence = 0;
    const check = async () => {
      const current = ++sequence;
      const mode = await getReviewStageMode(requestId, stageId, itemId);
      if (active && current === sequence) setState({ key, mode });
    };
    void check();
    const timer = window.setInterval(() => void check(), 15_000);
    return () => { active = false; window.clearInterval(timer); };
  }, [requestId, stageId, itemId, key, attempt]);
  return {
    mode: state?.key === key ? state.mode : 'unknown' as const,
    loading: Boolean(key && state?.key !== key),
    retry: () => { setState(undefined); setAttempt(value => value + 1); },
  };
}

export function useReviewStageMode(requestId: string, stageId?: string, itemId?: string | null): Mode {
  return useReviewModeCheck(requestId, stageId, itemId).mode;
}
/** Network failures do not imply legacy. */
export function DesignerReviewStageGate(props: ReviewConnectedProps) {
  const { requestId, stageId, itemId } = props;
  const { mode, loading, retry } = useReviewModeCheck(requestId, stageId, itemId);
  if (mode === 'active' || mode === 'paused') return <DesignerReviewConnected {...props} paused={mode === 'paused'} />;
  return <DesignerReviewWorkspace role={props.role} status={loading ? 'loading' : mode === 'off' ? 'off' : 'unavailable'} pictures={[]} note="" submittedNote={null}
    feedback={null} revisionCount={0} onRetryRead={mode === 'unknown' && !loading ? retry : undefined}
    disabledReason={loading ? '正在读取审核模式…' : mode === 'off' ? '该设计阶段尚未启用审核。' : '无法确认该阶段的审核模式。'} />;
}
