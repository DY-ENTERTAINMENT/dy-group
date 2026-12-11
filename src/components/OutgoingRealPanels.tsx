import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { CalendarDays, CheckCircle2, Clock3, FilePlus2, Image, MapPin, Play, RefreshCw, Timer, XCircle } from 'lucide-react';
import { SystemModal } from './SystemModal';
import { NotificationRecordDot, NotificationResultDot, NotificationTargetDot, useAuthoritativeNotifications, useReadNotification } from './NotificationState';
import { notificationTime } from '../services/notification-contract';
import {
  lifecycleStatus,
  outgoingRealAdapter,
  type OutgoingLifecycleStatus,
  type OutgoingRequestFormValues,
  type OutgoingRequestWithEvent,
} from '../services/outgoing-real-adapter.service';
import { getOutgoingEvent } from '../services/outgoing-event-relation';
import type { AttendanceEmployee } from '../services/attendanceManagement.service';
import type { OutgoingRequestEvidence, OutgoingType, Region } from '../types/database';

type EmployeePanelProps = {
  regionId: string | null;
  onChanged: () => void;
};

type ManagementPanelProps = {
  regions: Region[];
  employees: AttendanceEmployee[];
  canApprove: boolean;
  canHandleExceptions: boolean;
  canViewOutgoingPhotos: boolean;
};

type OutgoingCapture = (request: OutgoingRequestWithEvent, phase: 'start' | 'end') => Promise<void>;

const statusLabels: Record<OutgoingLifecycleStatus, string> = {
  pending: '待审批', approved: '已批准', rejected: '已拒绝', cancelled: '已取消', expired: '已过期',
  in_progress: '外出中', completed: '已完成', exception: '外出异常',
};

const summaryStatuses = ['pending', 'approved', 'in_progress', 'completed', 'exception'] as const;
type SummaryStatus = (typeof summaryStatuses)[number];

export function OutgoingRealEmployeePanel({ regionId, onChanged }: EmployeePanelProps) {
  const [requests, setRequests] = useState<OutgoingRequestWithEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [formOpen, setFormOpen] = useState(false);
  const [historyRequest, setHistoryRequest] = useState<OutgoingRequestWithEvent | null>(null);
  const [admissionsEnabled, setAdmissionsEnabled] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      await outgoingRealAdapter.reconcileExceptions();
      const [state, enabled] = await Promise.all([outgoingRealAdapter.loadEmployeeState(), outgoingRealAdapter.getAdmissionsEnabled()]);
      setRequests(state.requests);
      setAdmissionsEnabled(enabled);
      setError('');
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load]);
  const authoritative = useAuthoritativeNotifications('outgoing-result');
  const current = useMemo(() => selectCurrent(requests), [requests]);

  async function cancel(request: OutgoingRequestWithEvent) {
    try {
      await outgoingRealAdapter.cancelRequest(request.id);
      await load();
      onChanged();
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  return <section className="outgoing-section employee-outgoing-preview" aria-label="外出办公">
    <div className="outgoing-preview-heading"><h3>外出办公<NotificationTargetDot targets={[{ menu: 'attendance', tab: 'outgoing' }]} /></h3>{admissionsEnabled ? <button className="outgoing-apply-button" type="button" onClick={() => setFormOpen(true)}><FilePlus2 size={16} /><span>申请外出办公</span></button> : null}</div>
    {loading ? <p className="outgoing-management-empty">正在读取外出申请…</p> : current ? <OutgoingEmployeeRequestCard request={current} onCancel={(request) => void cancel(request)} onHistory={setHistoryRequest} /> : null}
    {!admissionsEnabled ? <p className="outgoing-management-empty">外出服务暂未启用；已有外出记录仍可查看和收尾。</p> : null}{error ? <p className="form-alert">{error}</p> : null}
    {authoritative && !current && requests.length > 0 ? <button className="text-link-button" type="button"
      onClick={() => setHistoryRequest(requests[0])}>查看我的外出申请记录</button> : null}
    {formOpen ? <OutgoingRequestFormModal regionId={regionId} onClose={() => setFormOpen(false)} onSaved={() => { setFormOpen(false); void load(); onChanged(); }} /> : null}
    {historyRequest ? <OutgoingHistoryModal key={historyRequest.id} request={historyRequest} requests={authoritative ? requests : [historyRequest]}
      onSelect={setHistoryRequest} onClose={() => setHistoryRequest(null)} /> : null}
  </section>;
}

export function OutgoingRealPunchActions({ request, canStart, onCapture, onChanged, onMessage, onError }: { request: OutgoingRequestWithEvent | null; canStart: boolean; onCapture: OutgoingCapture; onChanged: () => void; onMessage: (message: string) => void; onError: (message: string) => void }) {
  const [admissionsEnabled, setAdmissionsEnabled] = useState(false);
  useEffect(() => { void outgoingRealAdapter.getAdmissionsEnabled().then(setAdmissionsEnabled).catch(() => setAdmissionsEnabled(false)); }, [request?.id]);
  if (!request) return null;
  const activeRequest: OutgoingRequestWithEvent = request;
  const status = lifecycleStatus(activeRequest);
  async function capture(phase: 'start' | 'end') {
    try {
      await onCapture(activeRequest, phase);
      onError('');
      onMessage(phase === 'start' ? '开始外出成功。' : '结束外出成功。');
      onChanged();
    } catch (reason) {
      onError(messageOf(reason));
    }
  }
  return <div className="outgoing-punch-actions" aria-label="外出打卡">
    {status === 'approved' && admissionsEnabled ? <button className="outgoing-punch-start" type="button" disabled={!canStart || activeRequest.outgoing_date !== malaysiaDate()} onClick={() => void capture('start')}><Play size={19} /><span>开始外出</span></button> : null}
    {status === 'in_progress' ? <button className="outgoing-punch-finish" type="button" onClick={() => void capture('end')}><XCircle size={19} /><span>结束外出</span></button> : null}
  </div>;
}

export function OutgoingRealManagementPanel({ regions, employees, canApprove, canHandleExceptions, canViewOutgoingPhotos }: ManagementPanelProps) {
  const [requests, setRequests] = useState<OutgoingRequestWithEvent[]>([]);
  const [status, setStatus] = useState<OutgoingLifecycleStatus | 'all'>('pending');
  const [employeeQuery, setEmployeeQuery] = useState('');
  const [regionId, setRegionId] = useState('');
  const [type, setType] = useState<OutgoingType | ''>('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reviewing, setReviewing] = useState<OutgoingRequestWithEvent | null>(null);
  const [reviewDecision, setReviewDecision] = useState<'approved' | 'rejected'>('approved');
  const [admissionsEnabled, setAdmissionsEnabled] = useState(false);
  const [reviewNote, setReviewNote] = useState('');
  const [detail, setDetail] = useState<OutgoingRequestWithEvent | null>(null);
  const employeeNames = useMemo(() => new Map(employees.map((employee) => [employee.id, employee.nickname || employee.full_name || employee.employee_code || employee.id])), [employees]);
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [state, enabled] = await Promise.all([outgoingRealAdapter.loadManagementState({ startDate: startDate || undefined, endDate: endDate || undefined, regionId: regionId || undefined, outgoingType: type || undefined }), outgoingRealAdapter.getAdmissionsEnabled()]);
      setRequests(state.requests);
      setAdmissionsEnabled(enabled);
      setError('');
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setLoading(false);
    }
  }, [endDate, regionId, startDate, type]);

  useEffect(() => { void load(); }, [load]);
  const counts = useMemo(() => summaryStatuses.reduce((result, item) => ({ ...result, [item]: requests.filter((request) => lifecycleStatus(request) === item).length }), {} as Record<SummaryStatus, number>), [requests]);
  const visible = useMemo(() => requests.filter((request) => {
    const name = employeeNames.get(request.employee_id) ?? request.employee_id;
    return (status === 'all' || lifecycleStatus(request) === status) && (!employeeQuery.trim() || name.toLowerCase().includes(employeeQuery.trim().toLowerCase()));
  }), [employeeNames, employeeQuery, requests, status]);

  async function submitReview() {
    if (!reviewing) return;
    try {
      await outgoingRealAdapter.reviewRequest(reviewing.id, reviewDecision, reviewNote);
      setReviewing(null);
      setReviewNote('');
      await load();
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  async function handleException(request: OutgoingRequestWithEvent) {
    const event = getOutgoingEvent(request);
    if (!event) return;
    try {
      await outgoingRealAdapter.handleException(event.id);
      await load();
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  return <section className="outgoing-management-preview" aria-label="外出管理">
    <div className="outgoing-management-summary">{summaryStatuses.map((item) => <button key={item} className={`outgoing-summary-${item}${status === item ? ' active' : ''}`} type="button" onClick={() => setStatus(item)}><span>{statusLabels[item]}</span><strong>{counts[item]}</strong></button>)}</div>
    <div className="outgoing-management-filter-fields">
      <label>员工<input type="search" value={employeeQuery} placeholder="搜索姓名" onChange={(event) => setEmployeeQuery(event.target.value)} /></label>
      <label>开始日期<input type="date" value={startDate} onChange={(event) => setStartDate(event.target.value)} /></label>
      <label>结束日期<input type="date" value={endDate} onChange={(event) => setEndDate(event.target.value)} /></label>
      <label>区域<select value={regionId} onChange={(event) => setRegionId(event.target.value)}><option value="">全部授权区域</option>{regions.map((region) => <option key={region.id} value={region.id}>{region.code}</option>)}</select></label>
      <label>外出类型<select value={type} onChange={(event) => setType(event.target.value as OutgoingType | '')}><option value="">全部类型</option>{outgoingTypeOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
      <label>状态<select value={status} onChange={(event) => setStatus(event.target.value as OutgoingLifecycleStatus | 'all')}><option value="all">全部状态</option>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <button className="secondary-button compact-button" type="button" onClick={() => void load()} disabled={loading}><RefreshCw size={16} /><span>刷新</span></button>
    </div>
    {error ? <p className="form-alert">{error}</p> : null}
    {!admissionsEnabled ? <p className="outgoing-management-empty">外出服务暂未启用；不接受新的批准，仍可拒绝或处理既有记录。</p> : null}{loading ? <p className="outgoing-management-empty">正在读取外出申请…</p> : visible.length ? visible.map((request) => <OutgoingManagementCard key={request.id} request={request} employeeName={employeeNames.get(request.employee_id) ?? request.employee_id} canApprove={canApprove && admissionsEnabled} canReject={canApprove} canHandleExceptions={canHandleExceptions} canViewOutgoingPhotos={canViewOutgoingPhotos} onReview={(decision) => { setReviewing(request); setReviewDecision(decision); setReviewNote(''); }} onDetail={() => setDetail(request)} onHandle={() => void handleException(request)} />) : <p className="outgoing-management-empty">当前筛选下暂无外出申请。</p>}
    {reviewing ? <OutgoingReviewModal decision={reviewDecision} note={reviewNote} onNoteChange={setReviewNote} onClose={() => setReviewing(null)} onSubmit={() => void submitReview()} /> : null}
    {detail ? <OutgoingDetailModal request={detail} employeeName={employeeNames.get(detail.employee_id) ?? detail.employee_id} canViewOutgoingPhotos={canViewOutgoingPhotos} onClose={() => setDetail(null)} /> : null}
  </section>;
}

function OutgoingEmployeeRequestCard({ request, onCancel, onHistory }: { request: OutgoingRequestWithEvent; onCancel: (request: OutgoingRequestWithEvent) => void; onHistory: (request: OutgoingRequestWithEvent) => void }) {
  const status = lifecycleStatus(request);
  const event = getOutgoingEvent(request);
  return <article className={`outgoing-preview-card outgoing-preview-${status}`}><div className="outgoing-preview-card-head"><div className="outgoing-status-heading"><Timer size={20} /><div><span>外出申请</span><h4>{request.reason}<NotificationRecordDot menu="attendance" record={request.id} /></h4></div></div><OutgoingStatusBadge status={status} /></div><div className="outgoing-preview-meta"><span><MapPin size={15} />{request.location}</span><span><CalendarDays size={15} />{request.outgoing_date}</span><span><Clock3 size={15} />预计 {request.planned_start_time} – {request.planned_return_time}</span></div>{event?.status === 'in_progress' ? <p>实际开始：{formatDateTime(event.started_at)}</p> : null}{event?.status === 'completed' ? <p>实际开始：{formatDateTime(event.started_at)} · 实际结束：{formatDateTime(event.ended_at)}</p> : null}{event?.status === 'exception' ? <p>异常：{event.exception_reason} · {event.exception_handled_at ? '已处理' : '待处理'}<NotificationResultDot menu="attendance" record={request.id} source="outgoing-exception-result" version={notificationTime(event.exception_handled_at)} /></p> : null}{request.status === 'rejected' ? <p>拒绝原因：{request.review_note}</p> : null}{event?.started_at ? <OutgoingEvidenceSection requestId={request.id} mode="employee" canUpload uploadLabel={event.status === 'in_progress' ? '上传外出证明' : '补传外出证明'} /> : null}<div className="outgoing-preview-actions">{(request.status === 'pending' || request.status === 'approved') && !event ? <button className="outgoing-cancel-button" type="button" onClick={() => onCancel(request)}><XCircle size={18} /><span>取消申请</span></button> : null}<button className="text-link-button" type="button" onClick={() => onHistory(request)}>查看我的外出申请记录</button></div></article>;
}

function OutgoingManagementCard({ request, employeeName, canApprove, canReject, canHandleExceptions, canViewOutgoingPhotos, onReview, onDetail, onHandle }: { request: OutgoingRequestWithEvent; employeeName: string; canApprove: boolean; canReject: boolean; canHandleExceptions: boolean; canViewOutgoingPhotos: boolean; onReview: (decision: 'approved' | 'rejected') => void; onDetail: () => void; onHandle: () => void }) {
  const status = lifecycleStatus(request); const event = getOutgoingEvent(request);
  return <article className={`outgoing-management-card outgoing-management-card-${status}`}><button className="outgoing-management-card-main" type="button" onClick={onDetail} aria-label={`查看 ${employeeName} 的外出申请详情`}><div className="outgoing-management-person"><span className="outgoing-management-eyebrow">外出申请</span><h3>{employeeName}<NotificationTargetDot targets={[{ menu: 'attendance-management', tab: 'outgoing', record: request.id }]} /></h3><OutgoingStatusBadge status={status} /></div><div className="outgoing-management-info-group outgoing-management-info-main"><ManagementField label="外出类型" value={typeLabel(request.outgoing_type)} /><ManagementField label="关联对象" value={request.related_contact || '—'} /><ManagementField label="地点" value={request.location} icon={<MapPin size={14} />} /></div><div className="outgoing-management-info-group outgoing-management-info-time"><ManagementField label="日期" value={request.outgoing_date} icon={<CalendarDays size={14} />} /><ManagementField label="预计时间" value={`${request.planned_start_time} – ${request.planned_return_time}`} icon={<Clock3 size={14} />} /><ManagementField label="申请说明" value={request.reason} />{event?.started_at && event.status !== 'completed' ? <ManagementField label="实际开始" value={formatDateTime(event.started_at)} /> : null}{event?.ended_at && event.status !== 'completed' ? <ManagementField label="实际结束" value={formatDateTime(event.ended_at)} /> : null}</div></button>{event?.started_at ? <div className="outgoing-management-evidence"><OutgoingEvidenceSection requestId={request.id} mode="management" canViewImages={canViewOutgoingPhotos} maxVisible={2} /></div> : null}<div className="outgoing-management-card-actions">{request.status === 'pending' ? <div className="outgoing-approval-actions"><button className="outgoing-reject-button" type="button" disabled={!canReject} onClick={() => onReview('rejected')}><XCircle size={16} /><span>拒绝</span></button><button className="outgoing-approve-button" type="button" disabled={!canApprove} onClick={() => onReview('approved')}><CheckCircle2 size={16} /><span>批准</span></button></div> : null}{event && canViewOutgoingPhotos ? <OutgoingPhotoThumbnails event={event} /> : null}{event?.status === 'exception' ? <button className="outgoing-handled-button" type="button" disabled={!canHandleExceptions || Boolean(event.exception_handled_at)} onClick={onHandle}><CheckCircle2 size={16} /><span>{event.exception_handled_at ? '已处理' : '标记已处理'}</span></button> : null}</div></article>;
}

function ManagementField({ label, value, icon }: { label: string; value: string; icon?: ReactNode }) { return <div className="outgoing-management-field"><span>{label}</span><strong>{icon ? <>{icon}{value}</> : value}</strong></div>; }
function OutgoingPhotoThumbnails({ event }: { event: NonNullable<ReturnType<typeof getOutgoingEvent>> }) { const [startPhotoUrl, setStartPhotoUrl] = useState(''); const [endPhotoUrl, setEndPhotoUrl] = useState(''); const [selected, setSelected] = useState<{ url: string; label: string } | null>(null); useEffect(() => { let active = true; void outgoingRealAdapter.getPhotoSignedUrl(event.start_photo_path).then((url) => { if (active) setStartPhotoUrl(url); }).catch(() => { if (active) setStartPhotoUrl(''); }); if (event.end_photo_path) void outgoingRealAdapter.getPhotoSignedUrl(event.end_photo_path).then((url) => { if (active) setEndPhotoUrl(url); }).catch(() => { if (active) setEndPhotoUrl(''); }); return () => { active = false; }; }, [event.end_photo_path, event.start_photo_path]); if (!startPhotoUrl && !endPhotoUrl) return null; return <><div className="outgoing-management-photos" aria-label="外出打卡照片">{startPhotoUrl ? <figure><div className="outgoing-management-photo-time"><span>实际开始</span><strong>{event.started_at ? formatDateTime(event.started_at) : '—'}</strong></div><button type="button" className="outgoing-evidence-thumbnail" onClick={() => setSelected({ url: startPhotoUrl, label: '开始照片' })}><img src={startPhotoUrl} alt="开始外出照片" /></button><figcaption>开始照片</figcaption></figure> : null}{endPhotoUrl ? <figure><div className="outgoing-management-photo-time"><span>实际结束</span><strong>{event.ended_at ? formatDateTime(event.ended_at) : '—'}</strong></div><button type="button" className="outgoing-evidence-thumbnail" onClick={() => setSelected({ url: endPhotoUrl, label: '结束照片' })}><img src={endPhotoUrl} alt="结束外出照片" /></button><figcaption>结束照片</figcaption></figure> : null}</div>{selected ? <SystemModal title={selected.label} ariaLabel="外出打卡照片大图" onClose={() => setSelected(null)} footer={<button className="secondary-button compact-button" type="button" onClick={() => setSelected(null)}>关闭</button>}><img className="today-photo-large" src={selected.url} alt={selected.label} /></SystemModal> : null}</>; }

function OutgoingEvidenceSection({ requestId, mode, canUpload = false, canViewImages = true, uploadLabel, maxVisible }: { requestId: string; mode: 'employee' | 'management'; canUpload?: boolean; canViewImages?: boolean; uploadLabel?: string; maxVisible?: number }) {
  const [evidence, setEvidence] = useState<OutgoingRequestEvidence[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [selected, setSelected] = useState<OutgoingRequestEvidence | null>(null);
  const [galleryOpen, setGalleryOpen] = useState(false);
  const visibleEvidence = useMemo(() => maxVisible ? evidence.slice(0, maxVisible) : evidence, [evidence, maxVisible]);
  const galleryEvidence = galleryOpen ? evidence : visibleEvidence;
  const load = useCallback(async () => {
    if (mode === 'management' && !canViewImages) { setEvidence([]); setUrls({}); setLoading(false); return; }
    setLoading(true);
    try { setEvidence(mode === 'employee' ? await outgoingRealAdapter.loadMyEvidence(requestId) : await outgoingRealAdapter.loadManagedEvidence(requestId)); setError(''); }
    catch (reason) { setError(messageOf(reason)); }
    finally { setLoading(false); }
  }, [canViewImages, mode, requestId]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!canViewImages || !evidence.length) return;
    let active = true;
    void Promise.all(galleryEvidence.map(async (item) => {
      try { return [item.id, await outgoingRealAdapter.getEvidenceSignedUrl(item.photo_path)] as const; }
      catch { return [item.id, ''] as const; }
    })).then((items) => { if (active) setUrls(Object.fromEntries(items.filter((item) => item[1]))); });
    return () => { active = false; };
  }, [canViewImages, galleryEvidence]);
  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setUploading(true); setError('');
    const failures: string[] = [];
    for (const file of Array.from(files)) { try { await outgoingRealAdapter.uploadEvidence(requestId, file); } catch (reason) { failures.push(`${file.name}：${messageOf(reason)}`); } }
    await load(); setUploading(false);
    if (failures.length) setError(failures.join('；'));
  }
  const title = `外出证明${evidence.length ? `（${evidence.length}）` : ''}`;
  const evidenceGrid = (items: OutgoingRequestEvidence[]) => <div className="outgoing-evidence-grid">{items.map((item) => <figure key={item.id}>{urls[item.id] ? <button type="button" className="outgoing-evidence-thumbnail" onClick={() => setSelected(item)}><img src={urls[item.id]} alt="外出证明缩略图" loading="lazy" /></button> : <span className="today-photo-loading">加载照片...</span>}<figcaption>{formatDateTime(item.created_at)}</figcaption></figure>)}</div>;
  return <section className="outgoing-evidence" aria-label={title}><div className="outgoing-evidence-heading"><strong>{title}</strong>{canUpload ? <label className="secondary-button compact-button"><span>{uploading ? '上传中...' : uploadLabel ?? (evidence.length ? '补传外出证明' : '上传外出证明')}</span><input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={uploading} onChange={(event) => { void upload(event.target.files); event.currentTarget.value = ''; }} /></label> : null}</div>{loading ? <span>正在读取外出证明...</span> : !canViewImages ? <span className="today-photo-denied">无权限查看照片</span> : !evidence.length ? <span className="outgoing-evidence-empty">暂无外出证明</span> : <>{evidenceGrid(visibleEvidence)}{maxVisible && evidence.length > maxVisible ? <button className="outgoing-evidence-more" type="button" onClick={() => setGalleryOpen(true)} aria-label={`查看全部 ${evidence.length} 张外出证明`}>+{evidence.length - maxVisible}</button> : null}</>}{error ? <p className="form-alert">{error}</p> : null}{galleryOpen ? <SystemModal title="全部外出证明" subtitle={`共 ${evidence.length} 张`} ariaLabel="全部外出证明" onClose={() => setGalleryOpen(false)} footer={<button className="secondary-button compact-button" type="button" onClick={() => setGalleryOpen(false)}>关闭</button>}>{evidenceGrid(evidence)}</SystemModal> : null}{selected && urls[selected.id] ? <SystemModal title="外出证明" subtitle={formatDateTime(selected.created_at)} ariaLabel="外出证明大图" onClose={() => setSelected(null)} footer={<button className="secondary-button compact-button" type="button" onClick={() => setSelected(null)}>关闭</button>}><img className="today-photo-large" src={urls[selected.id]} alt="外出证明" /></SystemModal> : null}</section>;
}

function OutgoingRequestFormModal({ regionId, onClose, onSaved }: { regionId: string | null; onClose: () => void; onSaved: () => void }) {
  const [values, setValues] = useState<OutgoingRequestFormValues>({ outgoingDate: malaysiaDate(), plannedStartTime: '14:00', plannedReturnTime: '16:30', outgoingType: 'client_visit', location: '', reason: '', relatedContact: '', remarks: '' });
  const [error, setError] = useState('');
  async function submit() {
    if (!regionId) { setError('当前员工未配置区域。'); return; }
    try { await outgoingRealAdapter.createRequest(values); onSaved(); } catch (reason) { setError(messageOf(reason)); }
  }
  return <SystemModal title="提交外出申请" subtitle="外出申请将由服务器验证并提交审批" ariaLabel="提交外出申请" onClose={onClose} footer={<><button className="secondary-button compact-button" type="button" onClick={onClose}>取消</button><button className="primary-button compact-button" type="button" onClick={() => void submit()}><FilePlus2 size={16} /><span>提交申请</span></button></>}><div className="outgoing-preview-form"><label>外出日期<input type="date" min={malaysiaDate()} value={values.outgoingDate} onChange={(event) => setValues({ ...values, outgoingDate: event.target.value })} /></label><label>预计开始时间<input type="time" value={values.plannedStartTime} onChange={(event) => setValues({ ...values, plannedStartTime: event.target.value })} /></label><label>预计返回时间<input type="time" value={values.plannedReturnTime} onChange={(event) => setValues({ ...values, plannedReturnTime: event.target.value })} /></label><label>外出类型<select value={values.outgoingType} onChange={(event) => setValues({ ...values, outgoingType: event.target.value as OutgoingType })}>{outgoingTypeOptions.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label><label className="outgoing-form-wide">外出地点<input value={values.location} onChange={(event) => setValues({ ...values, location: event.target.value })} /></label><label className="outgoing-form-wide">外出事由<textarea value={values.reason} onChange={(event) => setValues({ ...values, reason: event.target.value })} rows={3} /></label><label>关联主播或客户<input value={values.relatedContact ?? ''} onChange={(event) => setValues({ ...values, relatedContact: event.target.value })} /></label><label>备注<input value={values.remarks ?? ''} onChange={(event) => setValues({ ...values, remarks: event.target.value })} /></label></div>{error ? <p className="form-alert">{error}</p> : null}</SystemModal>;
}

function OutgoingHistoryModal({ request, requests, onSelect, onClose }: { request: OutgoingRequestWithEvent;
  requests: OutgoingRequestWithEvent[]; onSelect: (request: OutgoingRequestWithEvent) => void; onClose: () => void }) {
  const [history, setHistory] = useState<Array<{ id: string; action: string; actor_name: string; note: string | null; created_at: string }>>([]);
  const [error, setError] = useState('');
  useEffect(() => { void outgoingRealAdapter.loadReviewHistory(request.id).then(setHistory).catch((reason) => setError(messageOf(reason))); }, [request.id]);
  const reviewed = history.find(item => notificationTime(item.created_at) === notificationTime(request.reviewed_at));
  useReadNotification('attendance', request.id, 'outgoing-result', notificationTime(reviewed?.created_at));
  return <SystemModal title="外出申请记录" subtitle={`${request.outgoing_date} · ${request.reason}`} ariaLabel="外出申请记录" onClose={onClose} footer={<button className="secondary-button compact-button" type="button" onClick={onClose}>关闭</button>}>{requests.length > 1 && <label className="form-field"><span>查看申请</span><select value={request.id} onChange={event => {
    const next = requests.find(item => item.id === event.target.value);
    if (next) onSelect(next);
  }}>{requests.map(item => <option key={item.id} value={item.id}>{item.outgoing_date} · {item.reason}</option>)}</select></label>}<div className="outgoing-preview-history">{history.map((item) => <div key={item.id}><strong>{item.action}</strong><span>{item.actor_name} · {formatDateTime(item.created_at)} {item.note ? `· ${item.note}` : ''}</span></div>)}{error ? <p className="form-alert">{error}</p> : null}</div></SystemModal>;
}

function OutgoingReviewModal({ decision, note, onNoteChange, onClose, onSubmit }: { decision: 'approved' | 'rejected'; note: string; onNoteChange: (value: string) => void; onClose: () => void; onSubmit: () => void }) {
  const rejected = decision === 'rejected';
  return <SystemModal title={rejected ? '拒绝外出申请' : '批准外出申请'} subtitle={rejected ? '必须填写拒绝原因' : '审批人及时间由服务器记录'} ariaLabel="审批外出申请" onClose={onClose} footer={<><button className="secondary-button compact-button" type="button" onClick={onClose}>取消</button><button className={rejected ? 'outgoing-reject-button compact-button' : 'outgoing-approve-button compact-button'} type="button" onClick={onSubmit}>{rejected ? '确认拒绝' : '确认批准'}</button></>}><div className="outgoing-preview-form">{rejected ? <label className="outgoing-form-wide">拒绝原因<textarea value={note} onChange={(event) => onNoteChange(event.target.value)} rows={4} autoFocus /></label> : <p>确认后将由服务器验证权限、区域及申请当前状态。</p>}</div></SystemModal>;
}

function OutgoingDetailModal({ request, employeeName, canViewOutgoingPhotos, onClose }: { request: OutgoingRequestWithEvent; employeeName: string; canViewOutgoingPhotos: boolean; onClose: () => void }) {
  const event = getOutgoingEvent(request);
  const [photoUrl, setPhotoUrl] = useState('');
  const [error, setError] = useState('');
  async function showPhoto(path: string | null) { if (!canViewOutgoingPhotos || !path) return; try { setPhotoUrl(await outgoingRealAdapter.getPhotoSignedUrl(path)); } catch (reason) { setError(messageOf(reason)); } }
  return <SystemModal title="外出申请详情" subtitle={employeeName} ariaLabel="外出申请详情" onClose={onClose} footer={<button className="secondary-button compact-button" type="button" onClick={onClose}>关闭</button>}><div className="outgoing-preview-history"><div><strong>{request.reason}</strong><span>{request.location} · {request.outgoing_date} · 预计 {request.planned_start_time} – {request.planned_return_time}</span></div><div><OutgoingStatusBadge status={lifecycleStatus(request)} /></div>{event ? <><div><span>开始：{formatDateTime(event.started_at)} · GPS {event.start_latitude}, {event.start_longitude}</span></div>{canViewOutgoingPhotos ? <div><button className="text-link-button" type="button" onClick={() => void showPhoto(event.start_photo_path)}><Image size={16} />查看开始照片</button></div> : null}<OutgoingEvidenceSection requestId={request.id} mode="management" canViewImages={canViewOutgoingPhotos} />{event.ended_at ? <><div><span>结束：{formatDateTime(event.ended_at)} · GPS {event.end_latitude}, {event.end_longitude}</span></div>{canViewOutgoingPhotos && event.end_photo_path ? <div><button className="text-link-button" type="button" onClick={() => void showPhoto(event.end_photo_path)}>查看结束照片</button></div> : null}</> : null}</> : null}{photoUrl ? <img className="today-photo-large" src={photoUrl} alt="外出打卡照片" /> : null}{error ? <p className="form-alert">{error}</p> : null}</div></SystemModal>;
}

function OutgoingStatusBadge({ status }: { status: OutgoingLifecycleStatus }) { return <span className={`outgoing-status outgoing-status-${status}`}>{statusLabels[status]}</span>; }
function selectCurrent(requests: OutgoingRequestWithEvent[]) {
  const today = malaysiaDate();
  return requests
    .filter((request) => isCurrentRequest(request, today))
    .sort((left, right) => priority(right) - priority(left) || right.updated_at.localeCompare(left.updated_at))[0] ?? null;
}
function isCurrentRequest(request: OutgoingRequestWithEvent, today: string) {
  const status = lifecycleStatus(request);
  if (status === 'cancelled') return false;
  if (status === 'in_progress' || status === 'exception') return true;
  if (status === 'completed') return request.outgoing_date === today;
  return request.outgoing_date >= today;
}
function priority(request: OutgoingRequestWithEvent) { const status = lifecycleStatus(request); return status === 'in_progress' ? 4 : status === 'approved' ? 3 : status === 'pending' ? 2 : 1; }
function formatDateTime(value: string | null) { return value ? new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(value)) : '—'; }
function malaysiaDate() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date()); }
function messageOf(error: unknown) { return error instanceof Error ? error.message : '外出操作失败。'; }
const outgoingTypeOptions: Array<{ value: OutgoingType; label: string }> = [{ value: 'streamer_visit', label: '见主播' }, { value: 'client_visit', label: '拜访客户' }, { value: 'company_business', label: '公司事务' }, { value: 'procurement', label: '采购' }, { value: 'event', label: '活动' }, { value: 'other', label: '其他' }];
function typeLabel(type: OutgoingType) { return outgoingTypeOptions.find((item) => item.value === type)?.label ?? type; }
