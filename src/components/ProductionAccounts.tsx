import { useState } from 'react';
import { supabase } from '../lib/supabase';
import type { ProductionTask } from '../services/designer-production-contract';
import type { DesignerRequestV2 } from '../services/designer-request.service';
type CreatorAccount = {id:string;creator_entity_id:string|null;platform:string;platform_user_id:string|null;platform_public_id:string|null};
export async function addCreatorAccounts(tasks:ProductionTask[], requests:DesignerRequestV2[]):Promise<ProductionTask[]> {
  const ids=[...new Set(requests.map(r=>r.creator_profile_id).filter((id):id is string=>Boolean(id)))];
  if(!ids.length)return tasks;
  const first=await supabase.from('creator_profiles').select('id,creator_entity_id,platform,platform_user_id,platform_public_id').in('id',ids);
  if(first.error)throw first.error;
  const roots=(first.data??[]) as CreatorAccount[];
  const entities=[...new Set(roots.map(r=>r.creator_entity_id).filter((id):id is string=>Boolean(id)))];
  const related=entities.length?await supabase.from('creator_profiles').select('id,creator_entity_id,platform,platform_user_id,platform_public_id').in('creator_entity_id',entities):null;
  if(related?.error)throw related.error;
  const profiles=[...roots,...((related?.data??[]) as CreatorAccount[])];
  return tasks.map(task=>{const request=requests.find(r=>r.id===task.requestId);const root=roots.find(p=>p.id===request?.creator_profile_id);if(!root)return task;
    const group=profiles.filter(p=>p.id===root.id||(root.creator_entity_id&&p.creator_entity_id===root.creator_entity_id));
    const unique=(platform:string)=>{const values=[...new Set(group.filter(p=>p.platform===platform).map(p=>platform==='tiktok'?p.platform_user_id:p.platform_public_id).filter((v):v is string=>Boolean(v?.trim())))];return values.length===1?values[0]:null;};
    return {...task,tiktokId:unique('tiktok'),douyinId:unique('douyin')};});
}
export function Account({label,value}:{label:string;value:string|null|undefined}) {
  const [copied,setCopied]=useState(false);
  const copy=async()=>{if(!value)return;try{await navigator.clipboard.writeText(value);setCopied(true);window.setTimeout(()=>setCopied(false),1800);}catch{setCopied(false);}};
  return <span className="prod-account">{label}：{value?<span role="button" tabIndex={0} title="点击复制" onClick={e=>{e.stopPropagation();void copy();}} onKeyDown={e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();void copy();}}}>{value}{copied?' ✓':''}</span>:'—'}</span>;
}

