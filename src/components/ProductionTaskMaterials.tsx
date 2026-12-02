import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { designerRequestService, type DesignerRequestV2, type DesignerReferenceAttachment } from '../services/designer-request.service';
import type { ProductionTask } from '../services/designer-production-contract';
import { ReferenceGallery } from './DesignerRequestWorkflow';
import { designerProductionService } from '../services/designer-production.service';
import '../styles/production-materials.css';

type FileRow = {id:string;contentType:string;storagePath:string};
type FileView = FileRow & {url:string;name?:string};
type Materials = {requestId:string;itemId:string|null;content:string|null;style:string|null;specification:string|null;color:string|null;specialContent:string|null;eventStartAt:string|null;eventEndAt:string|null;referenceUrls:string[];attachments:DesignerReferenceAttachment[]};
type Client = {rpc(name:string,args:Record<string,unknown>):Promise<{data:unknown;error:{message:string}|null}>};
const client=supabase as unknown as Client;
const kinds=new Set(['image/jpeg','image/png','image/webp']);
const showDate=(value:string|null|undefined)=>value?new Intl.DateTimeFormat('zh-CN',{timeZone:'Asia/Kuala_Lumpur',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(value)):'—';

/** All data access uses current-user RLS and the separately reviewed read RPC. */
export function ProductionTaskMaterials({task}:{task:ProductionTask}){
 const [request,setRequest]=useState<DesignerRequestV2|null>(null); const [materials,setMaterials]=useState<Materials|null>(null); const [requestError,setRequestError]=useState('');
 const [files,setFiles]=useState<FileView[]>([]); const [finalMessage,setFinalMessage]=useState('正在核验设计成果…'); const [preview,setPreview]=useState<FileView|null>(null);
 const [history,setHistory]=useState<FileView[]>([]); const [historyMessage,setHistoryMessage]=useState('');
 useEffect(()=>{let active=true;setRequest(null);setMaterials(null);setRequestError('');void(async()=>{try{
  const result=await client.rpc('read_designer_production_materials_v1',{p_stage_id:task.stageId});
  if(!result.error){const m=result.data as Materials;if(!m||m.requestId!==task.requestId||m.itemId!==task.itemId||!Array.isArray(m.attachments)||!Array.isArray(m.referenceUrls))throw new Error('资料不匹配');if(active)setMaterials(m);return;}
  throw new Error(result.error.message);
 }catch{if(active)setRequestError('原申请资料读取失败，请检查现有权限。');}})();return()=>{active=false};},[task.stageId,task.requestId,task.itemId]);
 useEffect(()=>{let active=true;const urls:string[]=[];setFiles([]);setPreview(null);setFinalMessage('正在核验设计成果…');void(async()=>{try{
  const result=await client.rpc('read_designer_production_confirmed_assets_v1',{p_stage_id:task.stageId});
  if(result.error){
   // Preserve the existing owner-only path until the optional endpoint exists.
   if(task.status==='unclaimed'||!task.confirmedDesignSubmissionId)throw new Error(result.error.message);
   const existing=await designerProductionService.finalManifest(task.stageId);
   const loaded=await Promise.all(existing.filter(f=>kinds.has(f.contentType)).map(async f=>{const blob=await designerProductionService.readFinalDesign(task.stageId,f);const url=URL.createObjectURL(blob);urls.push(url);return {...f,storagePath:'',url};}));
   if(active){setFiles(loaded);setFinalMessage(loaded.length?'':'无法读取已确认的设计图片。');}else urls.forEach(URL.revokeObjectURL);
   return;
  }
  if(!Array.isArray(result.data))throw new Error('定稿清单无效');
  const list=result.data as FileRow[];if(!list.every(x=>x&&typeof x.id==='string'&&typeof x.storagePath==='string'&&kinds.has(x.contentType)))throw new Error('定稿清单无效');
  if(!list.length){if(active)setFinalMessage('没有可核验的完整确认成果；历史资料可能缺少可靠关联。');return;}
  const loaded=await Promise.all(list.map(async f=>{const {data,error}=await supabase.storage.from('designer-stage-deliverables').download(f.storagePath);if(error)throw error;if(!data||!data.size)throw new Error('图片为空');const url=URL.createObjectURL(data);urls.push(url);return {...f,url};}));
  const latest=await client.rpc('read_designer_production_confirmed_assets_v1',{p_stage_id:task.stageId});
  if(latest.error||!Array.isArray(latest.data))throw new Error('定稿或访问权限已变化');
  const latestRows=latest.data as FileRow[];
  if(latestRows.length!==list.length||!list.every(f=>latestRows.some(x=>x.id===f.id&&x.storagePath===f.storagePath&&x.contentType===f.contentType)))throw new Error('定稿或访问权限已变化');
  if(active){setFiles(loaded);setFinalMessage('');}else urls.forEach(URL.revokeObjectURL);
 }catch(reason){if(active){const e=reason as {status?:number;statusCode?:string|number};setFinalMessage([401,403,'401','403'].includes(e?.status??e?.statusCode??'')?'无权限读取最终确认设计图。':'最终确认设计图核验或读取失败。');}}})();return()=>{active=false;urls.forEach(URL.revokeObjectURL)};},[task.stageId,task.status,task.confirmedDesignSubmissionId]);
 useEffect(()=>{let active=true;const urls:string[]=[];setHistory([]);setHistoryMessage('');void(async()=>{try{
  const result=await client.rpc('read_designer_production_unverified_history_v1',{p_stage_id:task.stageId});
  if(result.error)throw new Error(result.error.message);
  const value=result.data as {state:string;assets:Array<FileRow&{name:string}>};
  if(!value||!Array.isArray(value.assets))throw new Error('历史资料无效');
  if(value.state==='confirmed'){if(active)setHistoryMessage('当前接口未返回可单独展示的历史成果。');return;}
  if(value.state==='none'){if(active)setHistoryMessage('暂无登记设计成果。');return;}
  if(value.state==='restricted'){if(active)setHistoryMessage('无权限读取历史设计成果。');return;}
  if(value.state!=='available'){if(active)setHistoryMessage('历史设计成果关联无法确认。');return;}
  if(!value.assets.every(x=>x&&typeof x.id==='string'&&typeof x.name==='string'&&typeof x.storagePath==='string'&&(kinds.has(x.contentType)||x.contentType==='application/pdf')))throw new Error('历史资料无效');
  const settled=await Promise.allSettled(value.assets.map(async f=>{const {data,error}=await supabase.storage.from('designer-stage-deliverables').download(f.storagePath);if(error)throw error;if(!data||!data.size)throw new Error('文件为空');const url=URL.createObjectURL(data);urls.push(url);return {...f,url};}));
  const loaded=settled.flatMap(x=>x.status==='fulfilled'?[x.value]:[]);
  const rejected=settled.filter((x):x is PromiseRejectedResult=>x.status==='rejected');
  const denied=rejected.some(x=>{const e=x.reason as {status?:number;statusCode?:string|number};return [401,403,'401','403'].includes(e?.status??e?.statusCode??'');});
  const failed=rejected.some(x=>{const e=x.reason as {status?:number;statusCode?:string|number};return ![401,403,'401','403'].includes(e?.status??e?.statusCode??'');});
  if(active){setHistory(loaded);setHistoryMessage([denied?'部分历史成果无读取权限。':'',failed?'部分历史图片或附件读取失败。':''].filter(Boolean).join(' '));}else urls.forEach(URL.revokeObjectURL);
 }catch{if(active)setHistoryMessage('历史设计成果暂不可核验或读取。');}})();return()=>{active=false;urls.forEach(URL.revokeObjectURL)};},[task.stageId]);
 const item=request?.request_items.find(x=>x.id===task.itemId);
 const references=materials?.attachments??request?.reference_attachments.filter(f=>f.reference_scope==='shared'||Boolean(item&&f.reference_scope==='items'&&f.request_item_ids.includes(item.id)))??[];
 const fields=[['设计内容',materials?.content??item?.content??request?.design_content],['主题及风格',materials?.style??item?.style??request?.style],['尺寸及规格',materials?.specification??item?.specification??request?.specification],['颜色要求',materials?.color??item?.color??request?.color],['特殊要求',materials?.specialContent??item?.special_content??request?.special_content],['活动日期',showDate(materials?.eventStartAt??request?.event_start_at)],['需求完成日期',showDate(materials?.eventEndAt??request?.event_end_at)]];
 return <><section><div className="demo-section-heading"><div><h3>最终确认设计图</h3><p>显示可核验且有权读取的设计成果</p></div></div>{finalMessage&&<p className="prod-muted" role="status">{finalMessage}</p>}<div className="demo-gallery">{files.map((f,i)=><article className="demo-file" key={f.id}><button className="demo-thumb" onClick={()=>setPreview(f)}><img src={f.url} alt={`最终设计图 ${i+1}`} onError={()=>{setFiles(current=>current.filter(item=>item.id!==f.id));URL.revokeObjectURL(f.url);setFinalMessage('最终确认设计图读取或解码失败。');}}/></button><div><b>最终设计图 {i+1}</b><div className="demo-links"><button onClick={()=>setPreview(f)}>放大</button><a href={f.url} target="_blank" rel="noreferrer">查看原图</a><a href={f.url} download={`设计成果-${i+1}.${f.contentType==='image/png'?'png':f.contentType==='image/webp'?'webp':'jpg'}`}>下载</a></div></div></article>)}</div></section>
 {(history.length>0||historyMessage)&&<section><h3>历史设计成果 <small>定稿版本未核实</small></h3>{historyMessage&&<p className="prod-muted" role="status">{historyMessage}</p>}<div className="demo-gallery">{history.map(f=><article className="demo-file" key={f.id}>{f.contentType.startsWith('image/')?<button className="demo-thumb" onClick={()=>setPreview(f)}><img src={f.url} alt={f.name||'历史设计成果'} onError={()=>{setHistory(current=>current.filter(item=>item.id!==f.id));URL.revokeObjectURL(f.url);setHistoryMessage('历史图片读取或解码失败。');}}/></button>:<span>PDF</span>}<div><b>{f.name||'历史设计成果'}</b><small>定稿版本未核实</small><div className="demo-links"><a href={f.url} target="_blank" rel="noreferrer">查看原图</a><a href={f.url} download={f.name||'历史设计成果'}>下载</a></div></div></article>)}</div></section>}
 <section><h3>制作要求</h3>{request||materials?<dl className="demo-requirements">{fields.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{value||'—'}</dd></div>)}</dl>:<p className="prod-muted">{requestError||'正在读取原申请资料…'}</p>}</section>
 <section><h3>原申请参考资料</h3>{request||materials?<ReferenceGallery attachments={references} legacyUrls={materials?.referenceUrls??request?.reference_urls??[]} preloadImages emptyText="暂无可查看的参考资料"/>:<p className="prod-muted">{requestError||'正在读取原申请资料…'}</p>}</section>
 {preview&&<div className="demo-lightbox" role="dialog" aria-modal="true" aria-label="设计图预览" onClick={()=>setPreview(null)}><button aria-label="关闭预览" onClick={()=>setPreview(null)}><X/></button><img src={preview.url} alt={history.some(f=>f.id===preview.id)?'历史设计成果，定稿版本未核实':'最终设计图'}/></div>}</>;
}
