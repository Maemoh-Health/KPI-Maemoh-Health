import fs from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FY = 2569;
const HDC_URL = 'https://opendata.moph.go.th/api/report_data';
const PROVINCE = '52';
const apiUrl = process.env.SUPABASE_URL;
const key = process.env.HDC_SUPABASE_SERVICE_ROLE_KEY;
if (!apiUrl || !key) throw new Error('Missing SUPABASE_URL or HDC_SUPABASE_SERVICE_ROLE_KEY');

const headers = {apikey:key, Authorization:`Bearer ${key}`, 'Content-Type':'application/json'};
const rest = async (table, query = '', init = {}) => {
  const response = await fetch(`${apiUrl}/rest/v1/${table}${query ? `?${query}` : ''}`, { ...init, headers:{...headers, ...(init.headers||{})}, signal:AbortSignal.timeout(30000) });
  if (!response.ok) throw new Error(`${table} HTTP ${response.status}: ${(await response.text()).slice(0,400)}`);
  if(response.status===204)return null;
  const raw=await response.text();
  if(!raw.trim())return null;
  try{return JSON.parse(raw);}
  catch{throw new Error(`${table} returned invalid JSON`);}
};
const delay = ms => new Promise(resolve=>setTimeout(resolve,ms));
const num = value => { if(value===null||value===undefined||String(value).trim()==='')return null; const n=Number(String(value).replace(/,/g,'')); return Number.isFinite(n)?n:null; };
const sum = values => { const valid=values.map(num).filter(v=>v!==null); return valid.length?valid.reduce((a,b)=>a+b,0):null; };
const padCode = code => /^\d{1,5}$/.test(String(code))?String(code).padStart(5,'0'):null;
const sourceDate = rows => rows.map(row=>String(row.date_com??row.date_update??'')).filter(Boolean).sort().at(-1)??null;

async function fetchKpi(kpi, facilities) {
  const rows=[]; let expected=null;
  for(let offset=0; offset<100000; offset+=10000){
    let decoded;
    const retryDelays=[5000,15000,30000];
    for(let attempt=0;attempt<4;attempt++){
      try{
        const response=await fetch(HDC_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({tableName:kpi.table,year:String(FY),province:PROVINCE,type:'json',limit:10000,offset}),signal:AbortSignal.timeout(60000)});
        if(!response.ok){
          const detail=(await response.text()).slice(0,240);
          const error=new Error(`HDC HTTP ${response.status}${detail?`: ${detail}`:''}`);
          if(response.status<500&&response.status!==429)throw Object.assign(error,{noRetry:true});
          const retryAfter=Number(response.headers.get('retry-after'));
          if(Number.isFinite(retryAfter)&&retryAfter>0)error.retryAfter=Math.min(retryAfter,60)*1000;
          throw error;
        }
        const raw=await response.text();
        if(!raw.trim())throw new Error('HDC ตอบกลับว่าง');
        try{decoded=JSON.parse(raw);}
        catch{throw new Error('HDC ส่ง JSON ไม่สมบูรณ์หรือข้อมูลขาดช่วง');}
        break;
      }catch(error){
        if(error.noRetry||attempt===3)throw error;
        await delay(error.retryAfter??retryDelays[attempt]);
      }
    }
    const page=Array.isArray(decoded)?decoded:decoded.data;
    if(!Array.isArray(page))throw new Error('HDC ส่งรูปแบบข้อมูลที่ไม่รู้จัก');
    rows.push(...page); expected=Number(decoded.total??rows.length);
    if(page.length<10000||rows.length>=expected)break;
    await delay(1000);
  }
  if(expected!==null&&rows.length<expected)throw new Error(`ได้ข้อมูลไม่ครบ ${rows.length}/${expected}`);
  const eligibleCodes=new Set(facilities.filter(f=>f.active&& (kpi.scope==='AREA'?f.area_unit:kpi.scope==='SERVICE'?f.service_unit:kpi.scope==='QUALITY'?(kpi.eligible_units||[]).includes(f.facility_code):true)).map(f=>f.facility_code));
  const filtered=rows.filter(row=>eligibleCodes.has(padCode(row.hospcode))&&(!kpi.report_id||String(row.id)===String(kpi.report_id)));
  if(!kpi.report_id&&new Set(filtered.map(row=>row.id).filter(Boolean)).size>1)throw new Error('มีหลาย report id ในตารางเดียวกัน');
  const ids=new Set();
  for(const row of filtered){const id=`${row.id}|${row.hospcode}|${row.areacode}|${row.yymm??''}`;if(ids.has(id))throw new Error('พบแถวซ้ำใน HDC');ids.add(id);}
  let numerator=sum(filtered.map(row=>row[kpi.numerator_field]));
  let denominator=kpi.denominator_field?sum(filtered.map(row=>row[kpi.denominator_field])):null;
  if(kpi.summary_numerator_fields)numerator=sum(kpi.summary_numerator_fields.flatMap(field=>filtered.map(row=>row[field])));
  if(kpi.summary_denominator_fields)denominator=sum(kpi.summary_denominator_fields.flatMap(field=>filtered.map(row=>row[field])));
  const value=kpi.unit==='%'?(numerator===null||!denominator?null:numerator/denominator*(kpi.rate||100)):numerator;
  const present=new Set(filtered.map(row=>padCode(row.hospcode)).filter(Boolean));
  const detailFields=[...new Set(['hospcode','id','yymm','date_com','date_update',kpi.numerator_field,kpi.denominator_field,...(kpi.summary_numerator_fields||[]),...(kpi.summary_denominator_fields||[])].filter(Boolean))];
  const unitRows=filtered.map(row=>Object.fromEntries(detailFields.filter(field=>Object.hasOwn(row,field)).map(field=>[field,row[field]])));
  return {value:Number.isFinite(Number(value))?value:null,numerator,denominator,row_count:filtered.length,complete:[...eligibleCodes].filter(code=>present.has(code)).length,expected:eligibleCodes.size,rows:unitRows,facility_codes:[...eligibleCodes].sort(),facility_roster_version:facilities[0]?.roster_version||null,fetched_at:new Date().toISOString(),source_date:sourceDate(filtered),stale:false,error:null};
}

async function markJob(jobId,status,errorSummary=''){
  await rest('kpi_update_queue',`id=eq.${jobId}`,{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({status,finished_at:new Date().toISOString(),error_summary:errorSummary||null})});
}

const queued=await rest('kpi_update_queue','select=id,status&status=eq.queued&order=requested_at.asc&limit=1');
let job=queued?.[0];
if(!job){
  const snapshots=await rest('kpi_dashboard_snapshots','select=fetched_at,stale&source=eq.hdc&fiscal_year=eq.2569&limit=1');
  const last=snapshots?.[0]?.fetched_at;
  if(last&&Date.now()-Date.parse(last)<24*60*60*1000){console.log('No queued work and HDC snapshot is less than 24 hours old.');process.exit(0);}
  const inserted=await rest('kpi_update_queue','',{method:'POST',headers:{Prefer:'return=representation'},body:JSON.stringify({source:'scheduled',status:'queued'})});
  job=inserted?.[0];
}
if(!job){console.log('No job to process.');process.exit(0);}
const claimed=await rest('kpi_update_queue',`id=eq.${job.id}&status=eq.queued`,{method:'PATCH',headers:{Prefer:'return=representation'},body:JSON.stringify({status:'running',started_at:new Date().toISOString(),error_summary:null})});
if(!claimed?.length){console.log('Job was claimed by another worker.');process.exit(0);}

try{
  const [master,facilities,previousRows,fallback]=await Promise.all([
    fs.readFile(path.join(root,'data/kpi-master.json'),'utf8').then(JSON.parse),
    fs.readFile(path.join(root,'data/facilities.json'),'utf8').then(JSON.parse),
    rest('kpi_dashboard_snapshots','select=payload&source=eq.hdc&fiscal_year=eq.2569&limit=1'),
    fs.readFile(path.join(root,'data/hdc-snapshot.json'),'utf8').then(JSON.parse)
  ]);
  const previous=previousRows?.[0]?.payload||fallback;
  const snapshot={...previous,generated_at:new Date().toISOString(),source:'HDC Open Data MOPH',fiscal_year:FY,datasets:{...(previous.datasets||{})},stale:false,error:null};
  const errors=[];let successful=0;
  const kpis=master.filter(kpi=>(kpi.versions||[]).some(version=>Number(version.fiscal_year)===FY));
  for(const kpi of kpis){
    const datasetKey=`${kpi.table}|${FY}`;
    try{snapshot.datasets[datasetKey]=await fetchKpi(kpi,facilities);successful++;}
    catch(error){errors.push(`${kpi.kpi_id}: ${error.message}`);const prior=snapshot.datasets[datasetKey];snapshot.datasets[datasetKey]=prior?{...prior,stale:true,error:error.message}:{rows:[],year:FY,table:kpi.table,stale:true,error:error.message,fetched_at:null,source_date:null};console.log(`Retained prior HDC data for ${kpi.kpi_id}: ${error.message}`);}
    await delay(1200);
  }
  snapshot.stale=successful<kpis.length;
  snapshot.error=errors.length?errors.slice(0,8).join(' | '):null;
  const stored=await rest('kpi_dashboard_snapshots','on_conflict=source,fiscal_year',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify({source:'hdc',fiscal_year:FY,payload:snapshot,fetched_at:new Date().toISOString(),stale:snapshot.stale,error_summary:snapshot.error})});
  void stored;
  const status=successful===0?'failed':successful<kpis.length?'partial':'succeeded';
  await markJob(job.id,status,errors.slice(0,8).join(' | '));
  if(successful===0)throw new Error('All HDC reports failed; previous snapshot retained and marked stale.');
  console.log(`Updated ${successful}/${kpis.length} HDC KPI snapshots; ${errors.length} errors.`);
}catch(error){
  await markJob(job.id,'failed',error.message);
  throw error;
}

