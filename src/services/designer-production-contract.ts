/** Contract only. No client in this module invokes a database or storage endpoint. */
export type ProductionStatus = 'unclaimed' | 'arranging' | 'waiting' | 'completed';
export type ProductionTask = {
  stageId: string;
  requestId: string;
  itemId: string | null;
  status: ProductionStatus;
  creator: string;
  agent: string;
  itemName: string;
  eventDate: string | null;
  requirements: string | null;
  ownerProfileId: string | null;
  ownerName: string | null;
  completedAt: string | null;
  claimedAt: string | null;
  expectedCompletionDate: string | null;
  note: string | null;
  confirmedDesignSubmissionId: string | null;
  tiktokId?: string | null;
  douyinId?: string | null;
};

/** Keep unavailable/ambiguous history separate from the four actionable states. */
export type ProductionUnavailable = {
  stageId: string;
  reason: string;
};

/** Release opt-in is explicit and defaults to disabled. */
export const productionFeatureEnabled = import.meta.env.VITE_DESIGNER_PRODUCTION_ENABLED === 'true'
  || (import.meta.env.DEV && import.meta.env.VITE_DESIGNER_PRODUCTION_LOCAL_ACCEPTANCE === 'true'
    && typeof window !== 'undefined'
    && ['localhost', '127.0.0.1', '::1', '[::1]'].includes(window.location.hostname));

/** Results require a separate reviewed upload/Storage release. */
export const productionResultsEnabled = false as const;
export type ProductionAttachment = { id: string; name: string; contentType: string; storagePath: string };
export type ProductionEvent = { eventType: string; occurredAt: string; actorName: string | null };
export type ProductionFinalAsset = { id: string; contentType: string };
