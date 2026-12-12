const SUPABASE_URL = 'https://xhhgxkwkmfyeukfaiitk.supabase.co';
const SUPABASE_KEY = 'sb_publishable_2KO5FX-RY9gxMGDxg_I9Hg__TI6xA4B';
const FY = 2569;
const $ = (id) => document.getElementById(id);
const state = {excel: null, hdc: null, metrics: [], queue: null};

async function readJson(path) {
  const response = await fetch(path, {cache: 'no-store'});
  if (!response.ok) throw new Error(`อ่าน ${path} ไม่สำเร็จ`);
  return response.json();
}

async function api(path, options = {}) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    ...options,
    headers: {apikey: SUPABASE_KEY, Authorization: `Bearer ${SUPABASE_KEY}`, ...(options.headers || {})}
  });
  if (!response.ok) throw new Error(`Supabase ${response.status}`);
  return response.status === 204 ? null : response.json();
}

async function getSnapshot(source, fallbackPath) {
  try {
    const rows = await api(`kpi_dashboard_snapshots?select=payload,fetched_at,stale,error_summary&source=eq.${source}&fiscal_year=eq.${FY}&limit=1`);
    if (rows?.[0]?.payload) return {...rows[0].payload, fetched_at: rows[0].fetched_at, stale: rows[0].stale, error_summary: rows[0].error_summary, delivery: 'supabase'};
  } catch (error) {
    console.info('ใช้ snapshot สำรองจากไฟล์:', error.message);
  }
  return {...await readJson(fallbackPath), delivery: 'repository'};
}

function html(value) {
  return String(value ?? '').replace(/[&<>"']/g, (char) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
}
function percent(value, total) { return total ? (value / total * 100) : 0; }
function setStatus(id, label, kind = '') {
  const el = $(id); if (!el) return;
  el.textContent = label; el.className = `status-pill ${kind}`.trim();
}
function numberText(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—';
  return new Intl.NumberFormat('th-TH', {maximumFractionDigits: 2}).format(Number(value));
}
function badge(status) {
  const classes = {'ผ่าน':'badge-pass','ไม่ผ่าน':'badge-fail','ไม่ระบุ':'badge-missing',pass:'badge-pass',near:'badge-near',low:'badge-fail',missing:'badge-missing',small:'badge-small'};
  const labels = {pass:'ผ่านเป้าหมาย',near:'ใกล้เป้า',low:'ต่ำกว่าเป้า',missing:'ไม่มีข้อมูล',small:'ข้อมูลน้อย'};
  return `<span class="badge ${classes[status] || 'badge-missing'}">${html(labels[status] || status || 'ไม่ระบุ')}</span>`;
}

function renderExcel() {
  const indicators = state.excel.indicators || [];
  const counts = {'ผ่าน':0,'ไม่ผ่าน':0,'ไม่ระบุ':0};
  for (const row of indicators) counts[row.status in counts ? row.status : 'ไม่ระบุ']++;
  $('totalCount').textContent = numberText(indicators.length);
  $('passCount').textContent = numberText(counts['ผ่าน']);
  $('failCount').textContent = numberText(counts['ไม่ผ่าน']);
  $('missingCount').textContent = numberText(counts['ไม่ระบุ']);
  $('passShare').textContent = `${numberText(percent(counts['ผ่าน'], indicators.length))}% ของตัวชี้วัดทั้งหมด`;
  $('failShare').textContent = `${numberText(percent(counts['ไม่ผ่าน'], indicators.length))}% ของตัวชี้วัดทั้งหมด`;
  const chart = $('strategyChart');
  chart.innerHTML = Array.from({length:5}, (_, index) => {
    const group = indicators.filter(item => item.strategy === index + 1);
    const passed = group.filter(item => item.status === 'ผ่าน').length;
    return `<div class="strategy-row"><div class="strategy-label">ยุทธศาสตร์ที่ ${index + 1}<span class="strategy-meta">ผ่าน ${passed} จาก ${group.length} ตัวชี้วัด</span></div><div class="progress"><span style="width:${percent(passed, group.length)}%"></span></div><div class="strategy-pct">${numberText(percent(passed, group.length))}%</div></div>`;
  }).join('');
  const search = $('searchInput'), strategy = $('strategyFilter'), status = $('statusFilter');
  const requestedStrategy=new URLSearchParams(location.search).get('strategy');
  if(requestedStrategy && [...strategy.options].some(option=>option.value===requestedStrategy)) strategy.value=requestedStrategy;
  const filter = () => {
    const term = search.value.trim().toLocaleLowerCase('th');
    const items = indicators.filter(row => (strategy.value === 'all' || String(row.strategy) === strategy.value)
      && (status.value === 'all' || row.status === status.value)
      && (!new URLSearchParams(location.search).has('age') || ageMatch(row,new URLSearchParams(location.search).get('age')))
      && (!term || `${row.area} ${row.indicator}`.toLocaleLowerCase('th').includes(term)));
    $('resultCount').textContent = `แสดง ${items.length} จาก ${indicators.length} รายการ`;
    $('indicatorRows').innerHTML = items.length ? items.map(row => `<tr><td>ยุทธศาสตร์ที่ ${row.strategy}<div class="indicator-area">${html(row.area)}</div></td><td class="indicator-title">${html(row.indicator)}</td><td class="target-cell">${html(row.target || '—')}</td><td class="value-cell">${numberText(row.latest)}</td><td>${badge(row.status)}</td></tr>`).join('') : '<tr><td colspan="5" class="empty-state">ไม่พบตัวชี้วัดที่ตรงกับคำค้น</td></tr>';
  };
  for (const el of [search, strategy, status]) el.addEventListener(el === search ? 'input' : 'change', filter);
  filter();
  const asOf = state.excel.snapshotDate || '30 ก.ย. 2569';
  setStatus('sourceStatus', state.excel.delivery === 'supabase' ? `Supabase · ข้อมูล ณ ${asOf}` : `ไฟล์สำรอง · ${asOf}`, state.excel.delivery === 'supabase' ? 'good' : '');
}

function kpiForYear(kpi) {
  const version = (kpi.versions || []).find(item => Number(item.fiscal_year) === FY);
  if (!version) return null;
  return {...kpi, target: version.target, direction: version.direction || kpi.direction};
}
function sum(values) { const nums = values.map(Number).filter(Number.isFinite); return nums.length ? nums.reduce((a,b)=>a+b,0) : null; }
function evaluateHdc(kpi, dataset, facilities) {
  const allowed = facilities.filter(f => f.active && (kpi.scope === 'AREA' ? f.area_unit : kpi.scope === 'SERVICE' ? f.service_unit : kpi.scope === 'QUALITY' ? (kpi.eligible_units || []).includes(f.facility_code) : true));
  const rosterDate = facilities.reduce((latest,f) => !latest || Date.parse(f.valid_after||0)>Date.parse(latest) ? f.valid_after : latest, null);
  const rosterVersion = facilities[0]?.roster_version;
  if (dataset && Object.hasOwn(dataset, 'value')) {
    if ((rosterVersion && dataset.facility_roster_version !== rosterVersion) || (rosterDate && (!dataset.fetched_at || Date.parse(dataset.fetched_at) < Date.parse(rosterDate)))) {
      return {...dataset,value:null,status:'missing',complete:0,expected:allowed.length,scope_stale:true};
    }
    const value = dataset.value === null || !Number.isFinite(Number(dataset.value)) ? null : Number(dataset.value);
    let status='missing';
    if(value!==null&&kpi.target!==null&&kpi.target!==undefined){
      if(kpi.direction==='LOWER_BETTER')status=value<=Number(kpi.target)?'pass':'low';
      else if(kpi.direction==='RANGE'&&Array.isArray(kpi.target))status=value>=kpi.target[0]&&value<=kpi.target[1]?'pass':'low';
      else if(kpi.direction==='INFORMATION')status='small';
      else status=value>=Number(kpi.target)?'pass':'low';
    }
    if(value!==null&&status==='low'&&kpi.near_margin){const margin=Number(kpi.near_margin.value||0);const near=kpi.near_margin.mode==='points'?Math.abs(value-Number(kpi.target))<=margin:Math.abs(value-Number(kpi.target))<=Math.abs(Number(kpi.target))*margin;if(near)status='near';}
    return {...dataset,value,status};
  }
  const rows = dataset?.rows || [];
  let selected = rows.filter(row => !kpi.report_id || String(row.id) === String(kpi.report_id));
  let numerator = sum(selected.map(row => row[kpi.numerator_field]));
  let denominator = kpi.denominator_field ? sum(selected.map(row => row[kpi.denominator_field])) : null;
  if (kpi.summary_numerator_fields) numerator = sum(kpi.summary_numerator_fields.flatMap(field => selected.map(row => row[field])));
  if (kpi.summary_denominator_fields) denominator = sum(kpi.summary_denominator_fields.flatMap(field => selected.map(row => row[field])));
  let value = kpi.unit === '%' ? (numerator === null || !denominator ? null : numerator / denominator * (kpi.rate || 100)) : numerator;
  if (!rows.length) value = null;
  if (!Number.isFinite(Number(value))) value = null;
  let status = 'missing';
  if (value !== null && kpi.target !== null && kpi.target !== undefined) {
    if (kpi.direction === 'LOWER_BETTER') status = value <= Number(kpi.target) ? 'pass' : 'low';
    else if (kpi.direction === 'RANGE' && Array.isArray(kpi.target)) status = value >= kpi.target[0] && value <= kpi.target[1] ? 'pass' : 'low';
    else if (kpi.direction === 'INFORMATION') status = 'small';
    else status = value >= Number(kpi.target) ? 'pass' : 'low';
  }
  if (value !== null && status === 'low' && kpi.near_margin) {
    const margin = Number(kpi.near_margin.value || 0);
    const near = kpi.near_margin.mode === 'points' ? Math.abs(value - Number(kpi.target)) <= margin : Math.abs(value - Number(kpi.target)) <= Math.abs(Number(kpi.target)) * margin;
    if (near) status = 'near';
  }
  return {value,numerator,denominator,status,expected:allowed.length,complete:allowed.filter(f=>rows.some(row=>String(row.hospcode).padStart(5,'0')===f.facility_code)).length,sourceDate:dataset?.source_date};
}
function ageMatch(item,age){const c=item.category||'',n=[item.name,item.indicator,item.area].filter(Boolean).join(' ');if(age==='children')return ['วัคซีนเด็ก','โภชนาการ'].includes(c)||/เด็ก|ทารก|นักเรียน|วัยเรียน|0.?-?5|6.?-?14/.test(n);if(age==='teen')return /วัยรุ่น|10.?-?14|15.?-?19|อายุน้อยกว่า 20/.test(n);if(age==='pregnancy')return c==='แม่และเด็ก'||/ตั้งครรภ์|ฝากครรภ์|มารดา|ทารก|หลังคลอด|อนามัยแม่/.test(n);if(age==='working')return c==='NCD'||/วัยทำงาน|35 ปีขึ้นไป|ประชากรอายุ|แรงงาน/.test(n);if(age==='elderly')return c==='ผู้สูงอายุ'||/สูงอายุ|60 ปีขึ้นไป/.test(n);return true;}
function renderHdc() {
  const snapshot = state.hdc;
  const master = state.hdcMaster || [];
  const facilities = state.facilities || [];
  const datasets = snapshot.datasets || {};
  state.metrics = master.map(raw => kpiForYear(raw)).filter(Boolean).map(kpi => {
    const data = datasets[`${kpi.table}|${FY}`];
    return {...kpi, result:evaluateHdc(kpi, data, facilities), data};
  });
  const metrics = state.metrics;
  const passed = metrics.filter(item=>item.result.status==='pass').length;
  const needs = metrics.filter(item=>['low','near'].includes(item.result.status)).length;
  $('hdcTotal').textContent = numberText(metrics.length);
  $('hdcPass').textContent = numberText(passed);
  $('hdcNeedsReview').textContent = numberText(needs);
  const categories = [...new Set(metrics.map(item=>item.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,'th'));
  $('categoryFilter').innerHTML = '<option value="all">ทุกกลุ่ม</option>' + categories.map(category=>`<option value="${html(category)}">${html(category)}</option>`).join('');
  const search=$('searchInput'), category=$('categoryFilter'), status=$('statusFilter');
  const filter=()=>{
    const term=search.value.trim().toLocaleLowerCase('th');
    const rows=metrics.filter(item=>(category.value==='all'||item.category===category.value)
      &&(status.value==='all'||item.result.status===status.value)
      &&(!term||`${item.category} ${item.name}`.toLocaleLowerCase('th').includes(term))
      &&(!new URLSearchParams(location.search).has('age')||ageMatch(item,new URLSearchParams(location.search).get('age'))));
    $('indicatorRows').innerHTML=rows.length?rows.map(item=>`<tr class="clickable-row"><td><span class="indicator-area">${html(item.category||'')}</span><a class="indicator-title indicator-link" href="indicator.html?id=${encodeURIComponent(item.kpi_id)}">${html(item.name)}</a></td><td class="value-cell">${numberText(item.result.value)} ${html(item.unit||'')}</td><td class="target-cell">${Array.isArray(item.target)?html(item.target.join('–')):numberText(item.target)} ${html(item.unit||'')}</td><td>${numberText(item.result.complete)} / ${numberText(item.result.expected)} แห่ง</td><td>${badge(item.result.status)}</td></tr>`).join(''):'<tr><td colspan="5" class="empty-state">ไม่พบข้อมูลตามเงื่อนไข</td></tr>';
  };
  for(const el of [search,category,status])el.addEventListener(el===search?'input':'change',filter);
  filter();
  const fetched = snapshot.fetched_at || snapshot.generated_at;
  const age = fetched ? (Date.now() - Date.parse(fetched)) / 86400000 : Infinity;
  const isStale = snapshot.stale || age > 30 || Object.values(datasets).every(row=>row.stale);
  setStatus('sourceStatus',isStale?'snapshot เก่า · รออัปเดต':'ข้อมูลล่าสุดจาก Supabase',isStale?'warn':'good');
  $('hdcSourceDate').textContent = `ข้อมูลจาก HDC · ${fetched ? new Date(fetched).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'}) : 'ไม่ระบุเวลา'}`;
}

async function loadQueue() {
  try {
    const rows = await api('kpi_update_queue?select=id,status,requested_at,started_at,finished_at,error_summary&order=requested_at.desc&limit=1');
    state.queue = rows?.[0] || null;
  } catch { state.queue = null; }
  const job=state.queue;
  if (!job) { $('jobStatus').textContent='ยังไม่มีงาน'; return; }
  $('jobStatus').textContent = ({queued:'เข้าคิวแล้ว',running:'กำลังอัปเดต',succeeded:'อัปเดตสำเร็จ',partial:'อัปเดตบางส่วน',failed:'อัปเดตไม่สำเร็จ'})[job.status] || job.status;
  $('syncHeadline').textContent = ({queued:'รับคำขอแล้ว กำลังรอ worker',running:'กำลังดึงข้อมูลจาก HDC',succeeded:'อัปเดตข้อมูลสำเร็จ',partial:'อัปเดตได้บางส่วน',failed:'รอบอัปเดตมีข้อผิดพลาด'})[job.status] || 'สถานะคิว HDC';
  const queuedHint=job.status==='queued'?' · worker ตรวจคิวทุก 5 นาที (อาจช้ากว่านี้เมื่อ HDC ตอบช้า)':'';
  $('syncDetail').textContent = job.error_summary || `ส่งคำขอเมื่อ ${new Date(job.requested_at).toLocaleString('th-TH',{timeZone:'Asia/Bangkok'})}${queuedHint} · หน้านี้ยังแสดง snapshot ล่าสุด`;
}
async function requestRefresh() {
  const button=$('refreshButton');
  button.disabled=true; button.textContent='กำลังส่งคำขอ…';
  try {
    await api('rpc/request_kpi_dashboard_refresh',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
    await loadQueue();
    button.textContent='ส่งคำขอแล้ว';
  } catch (error) {
    $('syncHeadline').textContent='ส่งคำขอไม่สำเร็จ';
    $('syncDetail').textContent=error.message.includes('Supabase')?'ยังเชื่อม Supabase ไม่ได้ หรือฐานข้อมูลยังไม่ได้ติดตั้ง migration':'มีงานอัปเดตอยู่แล้ว หรือระบบจำกัดการส่งคำขอชั่วคราว';
    button.textContent='ลองอีกครั้ง';
  } finally { setTimeout(()=>{button.disabled=false;button.textContent='ขออัปเดต HDC';},2500); }
}

async function main() {
  if (document.body.dataset.page==='excel') {
    state.excel=await getSnapshot('excel','data/kpi-2569.json');
    renderExcel();
    $('refreshButton').addEventListener('click',async()=>{ $('refreshButton').disabled=true; $('refreshButton').textContent='กำลังอ่าน…'; state.excel=await getSnapshot('excel','data/kpi-2569.json'); renderExcel(); $('refreshButton').disabled=false; $('refreshButton').textContent='รีเฟรชข้อมูล'; });
  } else {
    const [snapshot,master,facilities]=await Promise.all([getSnapshot('hdc','data/hdc-snapshot.json'),readJson('data/kpi-master.json'),readJson('data/facilities.json')]);
    state.hdc=snapshot; state.hdcMaster=master; state.facilities=facilities; renderHdc(); await loadQueue();
    $('refreshButton').addEventListener('click',requestRefresh);
    setInterval(async()=>{await loadQueue();if(['succeeded','partial'].includes(state.queue?.status)) { const next=await getSnapshot('hdc','data/hdc-snapshot.json'); if(next.fetched_at!==state.hdc.fetched_at){state.hdc=next;renderHdc();} }},30000);
  }
}
main().catch(error=>{console.error(error);const target=$('indicatorRows');if(target)target.innerHTML=`<tr><td colspan="5" class="empty-state">โหลดข้อมูลไม่สำเร็จ: ${html(error.message)}</td></tr>`;setStatus('sourceStatus','โหลดข้อมูลไม่สำเร็จ','error');});

