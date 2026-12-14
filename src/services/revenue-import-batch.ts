export function flagDuplicateUids<T extends { uid: string; issue?: string }>(rows: T[]): T[] {
  const counts = new Map<string, number>();
  for (const row of rows) if (row.uid) counts.set(row.uid, (counts.get(row.uid) ?? 0) + 1);
  return rows.map(row => row.uid && (counts.get(row.uid) ?? 0) > 1
    ? { ...row, issue: [row.issue, '文件内 UID 重复'].filter(Boolean).join('；') }
    : row);
}
export const REVENUE_RPC_MAX_ROWS = 500;
export const REVENUE_RPC_MAX_BYTES = 512 * 1024;

export type RevenueImportAmount = { uid: string; amount: string };

const encoder = new TextEncoder();
const ARRAY_OVERHEAD = 16;

function rpcRowBytes({ uid, amount }: RevenueImportAmount): number {
  // Include only fields sent to Postgres. The margin covers JSONB object,
  // array-entry and varlena overhead beyond UTF-8 JSON.
  return encoder.encode(JSON.stringify({ uid, amount })).byteLength + 64;
}

export function withinRevenueRpcLimits(rows: readonly RevenueImportAmount[]): boolean {
  return rows.length > 0 && rows.length <= REVENUE_RPC_MAX_ROWS &&
    rows.reduce((size, row) => size + rpcRowBytes(row), ARRAY_OVERHEAD) <= REVENUE_RPC_MAX_BYTES;
}

export function splitImportBatches<T extends RevenueImportAmount>(rows: readonly T[]): T[][] {
  const batches: T[][] = [];
  let batch: T[] = [];
  let size = ARRAY_OVERHEAD;
  for (const row of rows) {
    const bytes = rpcRowBytes(row);
    if (bytes + ARRAY_OVERHEAD > REVENUE_RPC_MAX_BYTES) throw new Error('单行数据超过服务器大小限制。');
    if (batch.length === REVENUE_RPC_MAX_ROWS || size + bytes > REVENUE_RPC_MAX_BYTES) {
      batches.push(batch);
      batch = [];
      size = ARRAY_OVERHEAD;
    }
    batch.push(row);
    size += bytes;
  }
  if (batch.length) batches.push(batch);
  return batches;
}
