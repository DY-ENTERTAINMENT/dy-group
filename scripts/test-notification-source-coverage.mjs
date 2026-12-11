import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { build } from 'esbuild';

const { outputFiles } = await build({
  stdin: {
    contents: [
      "export { notificationService } from './src/services/notification.service';",
      "export { notificationCoverageCapability, notificationRequestMenu, workTimeReviewNotification } from './src/services/notification-contract';",
    ].join('\n'),
    resolveDir: process.cwd(),
  },
  bundle: true,
  platform: 'node',
  format: 'esm',
  write: false,
  plugins: [{
    name: 'offline-notification-rpc',
    setup(bundle) {
      bundle.onResolve({ filter: /lib\/supabase$/ }, () => ({ path: 'supabase', namespace: 'stub' }));
      bundle.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({
        contents: 'export const supabase = { rpc: (...args) => globalThis.notificationCoverageRpc(...args) };',
      }));
    },
  }],
});
const { notificationService, notificationCoverageCapability, notificationRequestMenu, workTimeReviewNotification } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64'),
);

const actor = '00000000-0000-4000-8000-000000000001';
const dateId = '00000000-0000-4000-8000-000000000002';
const parentId = '00000000-0000-4000-8000-000000000003';
const groups = [{ source: 'work-time-approval', menu: 'work-time-adjustment', tab: 'pending', kind: 'pending', count: 1 }];
const records = [{ ...groups[0], record: dateId, parent: parentId, version: '' }];
const coveredSources = ['leave-approval', 'replacement-approval', 'registration', 'work-time-approval'];
const calls = [];
let payload;
globalThis.notificationCoverageRpc = (method, args) => {
  calls.push([method, args]);
  return Promise.resolve({ data: payload, error: null });
};
try {
  payload = { mode: 'ready', etag: 'zero', covered_sources: coveredSources, groups: [], records: [] };
  const zero = await notificationService.summary(actor, null, null, ['handbook']);
  assert.equal(zero.mode, 'ready');
  assert.deepEqual(zero.signals, []);
  assert.deepEqual(zero.coveredSources, coveredSources);
  assert.deepEqual(calls[0], ['get_my_notifications_v1', {
    p_actor: actor, p_menu: null, p_etag: null, p_features: ['handbook', notificationCoverageCapability],
  }]);

  assert.equal(notificationRequestMenu('attendance-management', 'work-hours', true), 'work-time-adjustment');
  assert.equal(notificationRequestMenu('attendance-management', 'work-hours', false), 'attendance-management');
  assert.equal(notificationRequestMenu('attendance-management', 'outgoing', true), 'attendance-management');
  assert.equal(notificationRequestMenu('leave', 'work-hours', true), 'leave');
  assert.equal(notificationRequestMenu(null, null, false), null);

  payload = {
    mode: 'ready', etag: 'work', covered_sources: coveredSources, groups: [
      ...groups, { source: 'outgoing-approval', menu: 'attendance-management', tab: 'outgoing', kind: 'pending', count: 5 },
    ], records,
  };
  const workTime = await notificationService.summary(actor, workTimeReviewNotification.rpcMenu, null, []);
  assert.equal(workTime.signals.length, 2, 'A response record cannot elect an uncovered source');
  for (const signal of workTime.signals) {
    assert.equal(signal.menu, workTimeReviewNotification.menu);
    assert.equal(signal.tab, workTimeReviewNotification.tab);
  }
  assert.equal(workTime.signals[0].summary, true);
  assert.equal(workTime.signals[1].summary, false);
  assert.equal(workTime.signals[1].record, dateId);
  assert.equal(workTime.signals[1].parent, parentId);

  const { covered_sources, ...oldReply } = payload;
  payload = oldReply;
  assert.deepEqual(await notificationService.summary(actor, null, null, []), { mode: 'unsupported' });
  payload = { ...oldReply, covered_sources: ['leave-approval', 1] };
  assert.deepEqual(await notificationService.summary(actor, null, null, []), { mode: 'unsupported' });
  payload = { mode: 'disabled' };
  assert.deepEqual(await notificationService.summary(actor, null, null, []), { mode: 'disabled' });
  payload = { mode: 'unchanged' };
  assert.deepEqual(await notificationService.summary(actor, null, 'zero', []), { mode: 'unchanged' });
  assert.equal(calls.at(-1)[1].p_etag, 'zero');
} finally {
  delete globalThis.notificationCoverageRpc;
}

const sql = await readFile(new URL('../supabase/migrations/202612110001_notifications_source_coverage.sql', import.meta.url), 'utf8');
assert.match(sql, /create or replace function public\.get_my_notifications_v1\(/i);
assert.equal([...sql.matchAll(/create or replace function /gi)].length, 1);
assert.match(sql, /if not coalesce\('source-coverage-v1' = any\(client_features\), false\) then\s+return jsonb_build_object\('mode','disabled'\)/);
assert.match(sql, /\('leave-approval', array\['leave-approval','replacement-approval'\]\)/);
assert.match(sql, /\('outgoing', array\['outgoing-approval','outgoing-exception','outgoing-result','outgoing-exception-result','outgoing-action'\]\)/);
assert.match(sql, /may_view_work_hours := public\.current_user_has_permission\('attendance-management','view'\)\s+and public\.current_user_has_permission\('work-time-adjustment','view'\);/);
assert.match(sql, /s\.source <> 'work-time-approval' or may_view_work_hours/);
assert.match(sql, /'covered_sources',to_jsonb\(covered_sources\)[\s\S]*fingerprint := md5\(snapshot::text\)/);
assert.doesNotMatch(sql, /^\s*(?:update|insert|delete|alter|drop|grant|revoke)\b/im);
assert.match(sql, /commit;\s*$/i);
console.log('Notification coverage, work-hours routing and migration contracts passed offline.');
