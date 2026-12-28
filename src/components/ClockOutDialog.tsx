import { useEffect, useState } from 'react';
import { SystemModal } from './SystemModal';
import { expectedClockOut } from '../services/attendance-clock-out';
import { mytDateKey } from '../services/attendance-day';

const time = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Kuala_Lumpur', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export function ClockOutDialog({ profileId, now, clockIn, warning, onClose, onConfirm }: {
  profileId: string; now: Date; clockIn?: string; warning: string; onClose: () => void; onConfirm: () => void;
}) {
  const [end, setEnd] = useState<number | null | undefined>();
  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => { active = false; setEnd(null); }, 4500);
    expectedClockOut(profileId, new Date(), clockIn).catch(() => null).then(value => {
      if (active) setEnd(value);
      window.clearTimeout(timer);
    });
    return () => { active = false; window.clearTimeout(timer); };
  }, [profileId, clockIn]);

  const remaining = end ? Math.ceil((end - now.getTime()) / 60000) : 0;
  const hours = Math.floor(remaining / 60);
  const minutes = remaining % 60;
  return <SystemModal title="确定要下班吗？" wide={false} onClose={onClose} footer={<>
    <button autoFocus type="button" className="secondary-button compact-button" onClick={onClose}>取消</button>
    <button type="button" className="primary-button compact-button" disabled={end === undefined}
      onKeyDown={event => { if (event.key === 'Enter') event.preventDefault(); }}
      onClick={onConfirm}>确认下班</button>
  </>}>
    <p>当前时间　<strong>{time.format(now)}</strong>（马来西亚）</p>
    {end === undefined && <p role="status">正在核对班次…</p>}
    {end != null && <p>预计下班时间　<strong>{mytDateKey(new Date(end)) !== mytDateKey(now) && mytDateKey(new Date(end)) + ' '}{time.format(end)}</strong></p>}
    {remaining > 0 && <div role="alert" style={{ background: '#fff3df', color: '#893800', padding: 16, borderRadius: 10, lineHeight: 1.7 }}>
      <strong>距离正常下班还有 {hours > 0 && hours + ' 小时 '}{minutes > 0 && minutes + ' 分钟'}。</strong>
      <div>如果您准备休息，请取消并选择「开始休息」。</div>
    </div>}
    {warning && <p className="form-alert">{warning}</p>}
  </SystemModal>;
}
