"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { BarChart3, RefreshCw, Wallet } from "lucide-react";

type Row={id:number;tanggal:string;kategori:string;jumlah:number|string};
type Plan={id:number;date_plan:string;category:string;target?:number|string;target_budget?:number|string};
type Range={start:string;end:string};
type Mode="year"|"month"|"range"|"all";
type Sources={journal:Row[]|null;closebook:Row[]|null;plans:Plan[]|null};
const urls={journal:"/api/keluarga_form",closebook:"/api/keluarga_form_closebook",plans:"/api/keluarga_master"} as const;
const panel="min-w-0 rounded-2xl border border-slate-800 bg-[#111c2c] p-3 sm:p-5";
const field="box-border block min-h-12 w-full min-w-0 rounded-xl border border-slate-700 bg-[#0b1321] px-3 text-base text-slate-100 [color-scheme:dark] focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300";
const button="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 disabled:opacity-40";
const teal="#5eead4", rose="#fda4af", sky="#7dd3fc", amber="#fcd34d", muted="#cbd5e1", grid="#334155";
const tooltip={backgroundColor:"#0b1321",border:"1px solid #475569",borderRadius:12,color:"#f8fafc"};
const idr=new Intl.NumberFormat("id-ID",{style:"currency",currency:"IDR",maximumFractionDigits:2});
const shortMoney=new Intl.NumberFormat("id-ID",{notation:"compact",maximumFractionDigits:1});
const shortMonth=new Intl.DateTimeFormat("id-ID",{month:"short",year:"2-digit",timeZone:"UTC"});
const longMonth=new Intl.DateTimeFormat("id-ID",{month:"long",year:"numeric",timeZone:"UTC"});
const dateFmt=new Intl.DateTimeFormat("id-ID",{day:"numeric",month:"short",year:"numeric",timeZone:"UTC"});
const decimal=new Intl.NumberFormat("id-ID",{maximumFractionDigits:3});
const monthNames=Array.from({length:12},(_,i)=>new Intl.DateTimeFormat("id-ID",{month:"long",timeZone:"UTC"}).format(new Date(Date.UTC(2024,i,1))));
const dayMs=86400000;
const key=(s:string)=>s.trim().toLowerCase();
const income=(s:string)=>["gaji","dividen"].includes(key(s));
const n=(v:unknown)=>Number.isFinite(Number(v))?Number(v):0;
const money=(v:number|null)=>v===null?"—":idr.format(v);
const dateOnly=(s:string)=>s.slice(0,10);
const monthOf=(s:string)=>s.slice(0,7);
const utc=(s:string)=>Date.parse(`${s}T00:00:00Z`);
const valid=(s:string)=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(utc(s))&&new Date(utc(s)).toISOString().slice(0,10)===s;
const monthLabel=(m:string)=>shortMonth.format(new Date(utc(`${m}-01`)));
const dateLabel=(d:string)=>dateFmt.format(new Date(utc(d)));
const horizon=(s:string)=>s.slice(0,4);
const domainTick=(v:number)=>shortMoney.format(v);
function today(){const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`;}
function monthIndex(m:string){return Number(m.slice(0,4))*12+Number(m.slice(5,7))-1;}
function monthKey(index:number){return `${String(Math.floor(index/12)).padStart(4,"0")}-${String(index%12+1).padStart(2,"0")}`;}
function monthEnd(m:string){const next=monthKey(monthIndex(m)+1);if(next.startsWith("10000"))return `${m}-31`;return new Date(utc(`${next}-01`)-dayMs).toISOString().slice(0,10);}
function overlapDays(s:number,e:number,left:number,right:number){return Math.max(0, Math.min(e,right)-Math.max(s,left)+dayMs)/dayMs;}
function duration(r:Range){
  const s=utc(r.start),e=utc(r.end),days=overlapDays(s,e,s,e); let months=0,years=0;
  for(let i=monthIndex(monthOf(r.start)),end=monthIndex(monthOf(r.end));i<=end;i++){
    const m=monthKey(i), a=utc(`${m}-01`),b=utc(monthEnd(m));months+=overlapDays(s,e,a,b)/overlapDays(a,b,a,b);
  }
  for(let y=Number(horizon(r.start));y<=Number(horizon(r.end));y++){
    const a=utc(`${y}-01-01`),b=utc(`${y}-12-31`);years+=overlapDays(s,e,a,b)/overlapDays(a,b,a,b);
  }
  return {days,months,years};
}
function bounds(rows:Row[]):Range|null{
  let start="",end="";
  for(const r of rows){const d=dateOnly(r.tanggal);if(!valid(d))continue;if(!start||d<start)start=d;if(!end||d>end)end=d;}
  return start?{start,end}:null;
}
function aggregate(rows:Row[],r:Range|null){
  let inflow=0,outflow=0,count=0;
  const byMonth=new Map<string,{income:number;expense:number}>(),byCategory=new Map<string,{name:string;value:number}>();
  if(r)for(const row of rows){
    const date=dateOnly(row.tanggal); if(!valid(date)||date<r.start||date>r.end)continue;
    count++; const m=monthOf(date),a=byMonth.get(m)??{income:0,expense:0},k=key(row.kategori),v=n(row.jumlah);
    if(income(k)){inflow+=v;a.income+=v;}
    else{outflow+=v;a.expense+=v;const cat=byCategory.get(k)??{name:row.kategori.trim()||"Tanpa kategori",value:0};cat.value+=v;byCategory.set(k,cat);}
    byMonth.set(m,a);
  }
  const positive=[...byCategory.values()].filter(c=>c.value>0).sort((a,b)=>b.value-a.value||a.name.localeCompare(b.name,"id"));
  const base=positive.reduce((sum,c)=>sum+c.value,0);let run=0;
  const pareto=positive.map((c,i)=>{run+=c.value;return {...c,rank:i+1,share:c.value/base*100,cumulative:Math.min(100,run/base*100)};});
  return {inflow,outflow,count,byMonth,pareto,excluded:[...byCategory.values()].filter(c=>c.value<=0).length};
}
function monthCloses(rows:Row[]){
  const map=new Map<string,{total:number;real:number;onhand:number}>();
  for(const r of rows){const d=dateOnly(r.tanggal);if(!valid(d))continue;const m=monthOf(d),c=map.get(m)??{total:0,real:0,onhand:0},k=key(r.kategori),v=n(r.jumlah);c.total+=v;if(k!=="menghutangi")c.real+=v;if(!["menghutangi","saham bibit","teriot"].includes(k))c.onhand+=v;map.set(m,c);}
  return map;
}
async function load<T>(url:string, signal:AbortSignal){const res=await fetch(url,{cache:"no-store",signal});const result=await res.json().catch(()=>null);if(!res.ok||result?.success!==true||!Array.isArray(result.data))throw new Error("Data belum tersedia.");return result.data as T[];}
const formatTooltip=(value:unknown)=>idr.format(n(value));
const percent=(value:number)=>`${value.toLocaleString("id-ID",{maximumFractionDigits:1})}%`;
function Card({title,description,children}:{title:string;description:string;children:ReactNode}){return <section className={panel}><h2 className="text-lg font-bold">{title}</h2><p className="mb-3 mt-1 text-sm text-slate-400">{description}</p>{children}</section>;}
function Empty({children}:{children:ReactNode}){return <p className="rounded-xl bg-slate-950/60 p-4 text-sm text-slate-300">{children}</p>;}
function Stat({label,value,tone}:{label:string;value:number|null;tone:string}){return <div className={`${panel} p-3 sm:p-4`}><p className="text-xs text-slate-300 sm:text-sm">{label}</p><p className={`mt-1 break-words text-base font-bold tabular-nums sm:text-xl ${tone}`}>{money(value)}</p></div>;}

export default function DashboardPage(){
 const [data,setData]=useState<Sources>({journal:null,closebook:null,plans:null});
 const [loading,setLoading]=useState(true),[reload,setReload]=useState(0);
 const [mode,setMode]=useState<Mode>("year"),[year,setYear]=useState(()=>horizon(today())),[selectedMonth,setSelectedMonth]=useState(()=>monthOf(today()));
 const [custom,setCustom]=useState<Range>(()=>({start:`${horizon(today())}-01-01`,end:today()}));
 const [planMonth,setPlanMonth]=useState(()=>monthOf(today())),[closeScope,setCloseScope]=useState<"all"|"range">("all");
 const [top,setTop]=useState(10),[flowLimit,setFlowLimit]=useState(24),[closeLimit,setCloseLimit]=useState(24);
 useEffect(()=>{const c=new AbortController();setLoading(true);
  void Promise.allSettled([load<Row>(urls.journal,c.signal),load<Row>(urls.closebook,c.signal),load<Plan>(urls.plans,c.signal)] as const).then(([j,b,p])=>{if(c.signal.aborted)return;setData({journal:j.status==="fulfilled"?j.value:null,closebook:b.status==="fulfilled"?b.value:null,plans:p.status==="fulfilled"?p.value:null});setLoading(false);});return ()=>c.abort();},[reload]);
 const history=useMemo(()=>bounds(data.journal??[]),[data.journal]);
 const badRange=mode==="range"&&(!valid(custom.start)||!valid(custom.end)||custom.start>custom.end||custom.start<"1900-01-01"||custom.end>"9999-12-31");
 const range=useMemo<Range|null>(()=>mode==="all"?history:mode==="year"?{start:`${year}-01-01`,end:`${year}-12-31`}:mode==="month"?{start:`${selectedMonth}-01`,end:monthEnd(selectedMonth)}:badRange?null:custom,[mode,history,year,selectedMonth,badRange,custom]);
 const span=useMemo(()=>range?duration(range):null,[range]);
 const stats=useMemo(()=>aggregate(data.journal??[],range),[data.journal,range]);
 const closes=useMemo(()=>monthCloses(data.closebook??[]),[data.closebook]);
 const sortedCloseMonths=useMemo(()=>[...closes.keys()].sort(),[closes]);
 const closeMonths=closeScope==="all"?sortedCloseMonths:range?sortedCloseMonths.filter(m=>m>=monthOf(range.start)&&m<=monthOf(range.end)):[];
 const closeFirst=closeMonths[0],closeLast=closeMonths[closeMonths.length-1];
 const closeCount=closeFirst&&closeLast?monthIndex(closeLast)-monthIndex(closeFirst)+1:0;
 const closeChart=closeLast? Array.from({length:Math.min(closeCount,closeLimit)},(_,i)=>{const m=monthKey(monthIndex(closeLast)-Math.min(closeCount,closeLimit)+1+i),r=closes.get(m);return {month:m,label:monthLabel(m),"Saldo tercatat":r?.total??null,"Total Real":r?.real??null,"Total Onhand":r?.onhand??null};}):[];
 const latest=closeLast?closes.get(closeLast):undefined;
 const flowCount=range?monthIndex(monthOf(range.end))-monthIndex(monthOf(range.start))+1:0;
 const flowChart=range?Array.from({length:Math.min(flowCount,flowLimit)},(_,i)=>{const m=monthKey(monthIndex(monthOf(range.end))-Math.min(flowCount,flowLimit)+1+i),r=stats.byMonth.get(m);return {month:m,label:monthLabel(m),Pemasukan:r?.income??0,Pengeluaran:r?.expense??0};}):[];
 const planMonths=useMemo(()=>[...new Set([monthOf(today()),...(data.plans??[]).map(r=>monthOf(r.date_plan)),...(data.journal??[]).map(r=>monthOf(r.tanggal))])].filter(m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m)).sort().reverse(),[data.plans,data.journal]);
 const years=useMemo(()=>[...new Set([year,horizon(selectedMonth),...Array.from({length:21},(_,i)=>String(Number(horizon(today()))+5-i)),...planMonths.map(horizon),...sortedCloseMonths.map(horizon)])].filter(y=>/^\d{4}$/.test(y)&&y>="1900").sort().reverse(),[year,selectedMonth,planMonths,sortedCloseMonths]);
 const budget=useMemo(()=>{
  const entries=(data.plans??[]).filter(p=>monthOf(p.date_plan)===planMonth&&!income(p.category)).sort((a,b)=>b.date_plan.localeCompare(a.date_plan)||b.id-a.id), seen=new Set<string>(), actuals=new Map<string,number>();
  for(const row of data.journal??[]){if(monthOf(row.tanggal)!==planMonth||income(row.kategori))continue;const k=key(row.kategori);actuals.set(k,(actuals.get(k)??0)+n(row.jumlah));}
  return entries.filter(p=>{const k=key(p.category);if(seen.has(k))return false;seen.add(k);return true;}).map(p=>({name:p.category,Target:n(p.target??p.target_budget),Realisasi:actuals.get(key(p.category))??0}));
 },[data.plans,data.journal,planMonth]);
 const missing=[data.journal===null?"Jurnal":"",data.closebook===null?"Tutup Buku":"",data.plans===null?"Master Plan":""].filter(Boolean);
 const canCalc=!!range&&data.journal!==null;
 function chooseMode(value:Mode){setMode(value);setFlowLimit(24);setTop(10);}
 const pareto=stats.pareto.slice(0,top), reaches=stats.pareto.find(p=>p.cumulative>=80);
 return <div className="grid w-full min-w-0 gap-4 text-slate-100 sm:gap-5">
  <header className="rounded-3xl border border-slate-800 bg-gradient-to-br from-[#162a3d] to-[#111c2c] p-4 sm:p-6"><p className="text-xs font-semibold uppercase tracking-widest text-teal-200">Keuangan keluarga</p><h1 className="mt-1 flex items-center gap-2 text-2xl font-bold sm:text-3xl"><BarChart3 aria-hidden="true" className="h-6 w-6"/>Dashboard keuangan</h1><p className="mt-1 text-sm text-slate-300">Bandingkan arus kas jurnal dengan perkembangan saldo Tutup Buku tanpa mencampur keduanya.</p></header>
  {loading&&<p role="status" className={`${panel} text-sm`}>Memuat data keuangan…</p>}
  {!loading&&missing.length>0&&<div role="alert" className={`${panel} flex flex-wrap items-center justify-between gap-2 text-sm text-amber-200`}><p>Data {missing.join(", ")} gagal dimuat. Bagian terkait tidak dihitung.</p><button type="button" className={button} onClick={()=>setReload(v=>v+1)}><RefreshCw aria-hidden="true" className="h-4 w-4"/>Muat ulang</button></div>}
  <Card title="Periode analisis" description="Filter ini mengatur total, rata-rata, arus kas bulanan, dan Pareto. Riwayat saldo dan target anggaran punya filter tersendiri.">
    <div className="grid grid-cols-1 gap-2 min-[380px]:grid-cols-2 lg:grid-cols-4"><label className="grid min-w-0 gap-1 text-xs text-slate-300">Jenis periode<select className={field} value={mode} onChange={e=>chooseMode(e.target.value as Mode)}><option value="year">Setahun penuh</option><option value="month">Satu bulan</option><option value="range">Rentang tanggal</option><option value="all">Semua riwayat (lifetime)</option></select></label>
    {(mode==="year"||mode==="month")&&<label className="grid min-w-0 gap-1 text-xs text-slate-300">Tahun<select className={field} value={mode==="year"?year:horizon(selectedMonth)} onChange={e=>mode==="year"?setYear(e.target.value):setSelectedMonth(`${e.target.value}-${selectedMonth.slice(5,7)}`)}>{years.map(y=><option key={y}>{y}</option>)}</select></label>}
    {mode==="month"&&<label className="grid min-w-0 gap-1 text-xs text-slate-300">Bulan<select className={field} value={selectedMonth.slice(5,7)} onChange={e=>setSelectedMonth(`${horizon(selectedMonth)}-${e.target.value}`)}>{monthNames.map((m,i)=><option key={m} value={String(i+1).padStart(2,"0")}>{m}</option>)}</select></label>}
    {mode==="range"&&<><label className="grid min-w-0 gap-1 text-xs text-slate-300">Dari<input type="date" min="1900-01-01" max="9999-12-31" className={field} value={custom.start} onChange={e=>setCustom({...custom,start:e.target.value})}/></label><label className="grid min-w-0 gap-1 text-xs text-slate-300">Sampai<input type="date" min="1900-01-01" max="9999-12-31" className={field} value={custom.end} onChange={e=>setCustom({...custom,end:e.target.value})}/></label></>}
    </div>
    {badRange?<p role="alert" className="mt-3 text-sm text-amber-200">Masukkan dua tanggal yang valid. Tanggal akhir tidak boleh sebelum tanggal awal.</p>:range&&span?<p className="mt-3 text-sm text-slate-300">{dateLabel(range.start)} sampai {dateLabel(range.end)} · {span.days.toLocaleString("id-ID")} hari kalender{canCalc?` · ${stats.count.toLocaleString("id-ID")} transaksi jurnal`:""}.</p>:mode==="all"&&data.journal!==null?<p className="mt-3 text-sm text-slate-300">Belum ada tanggal transaksi untuk menentukan rentang lifetime.</p>:null}
  </Card>
  <section aria-label="Total arus kas" className="grid grid-cols-2 gap-2 xl:grid-cols-3"><Stat label="Total pemasukan" value={canCalc?stats.inflow:null} tone="text-teal-200"/><Stat label="Total pengeluaran" value={canCalc?stats.outflow:null} tone="text-rose-200"/><div className="col-span-2 min-w-0 xl:col-span-1"><Stat label="Selisih arus kas" value={canCalc?stats.inflow-stats.outflow:null} tone={stats.inflow>=stats.outflow?"text-sky-200":"text-amber-200"}/></div></section>
  <Card title="Rata-rata arus kas" description="Total dibagi durasi kalender, bukan jumlah hari aktif. Bulan/tahun parsial dihitung proporsional terhadap panjang bulan/tahun itu. Angka tahunan dari rentang pendek adalah laju ekuivalen, bukan prediksi.">
    <div className="grid gap-2 lg:grid-cols-3">{([['Per hari',span?.days],['Per bulan',span?.months],['Per tahun',span?.years]] as const).map(([label,base])=><article key={label} className="min-w-0 rounded-xl bg-slate-950/70 p-3"><h3 className="font-semibold">{label}</h3><p className="text-xs text-slate-400">Pembagi: {base===undefined?"—":base>0&&base<0.001?"< 0,001":decimal.format(base)}</p><dl className="mt-2 grid grid-cols-2 gap-2"><div className="min-w-0"><dt className="text-xs text-slate-400">Pemasukan</dt><dd className="break-words font-bold text-teal-200">{money(canCalc&&base?stats.inflow/base:null)}</dd></div><div className="min-w-0"><dt className="text-xs text-slate-400">Pengeluaran</dt><dd className="break-words font-bold text-rose-200">{money(canCalc&&base?stats.outflow/base:null)}</dd></div></dl></article>)}</div>
    <p className="mt-3 text-xs text-slate-400">Pemasukan jurnal: Gaji dan Dividen. Kategori lainnya dihitung sebagai pengeluaran. Lifetime dimulai dari transaksi pertama hingga terakhir yang dimuat.</p>
  </Card>
  <div className="grid min-w-0 gap-4 2xl:grid-cols-2">
   <Card title="Tren saldo Tutup Buku" description="Total entri saldo per bulan. Bulan tanpa entri adalah celah, bukan Rp0. Saldo mengikuti entri yang sudah dicatat, termasuk bulan yang belum lengkap.">
    <div className="mb-3 flex flex-wrap items-end justify-between gap-2"><label className="grid min-w-0 gap-1 text-xs text-slate-300">Cakupan saldo<select className={field} value={closeScope} onChange={e=>{setCloseScope(e.target.value as "all"|"range");setCloseLimit(24);}}><option value="all">Seluruh bulan Tutup Buku</option><option value="range">Ikuti bulan dalam filter</option></select></label>{latest&&<p className="flex min-w-0 flex-wrap items-center gap-1.5 break-words text-sm font-bold text-teal-200"><Wallet aria-hidden="true" className="h-4 w-4 shrink-0"/>{monthLabel(closeLast)}: {money(latest.total)}</p>}</div>
    {!closeChart.length?<Empty>{data.closebook===null?"Data Tutup Buku belum tersedia.":"Belum ada saldo pada cakupan ini."}</Empty>:<>
    <div className="h-[285px] w-full min-w-0 sm:h-[360px]" role="img" aria-label="Grafik saldo bulanan, Total Real, dan Total Onhand"><ResponsiveContainer width="100%" height="100%"><LineChart data={closeChart} margin={{top:8,right:12,bottom:3,left:0}}><CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false}/><XAxis dataKey="label" tick={{fill:muted,fontSize:10}} minTickGap={22}/><YAxis width={48} tick={{fill:muted,fontSize:10}} tickFormatter={domainTick}/><Tooltip formatter={formatTooltip} contentStyle={tooltip} labelStyle={{color:"#f8fafc"}}/><Legend wrapperStyle={{fontSize:12}}/><Line type="linear" dataKey="Saldo tercatat" stroke={teal} strokeWidth={2} dot={closeChart.length<=24?{r:2}:false} connectNulls={false} isAnimationActive={false}/><Line type="linear" dataKey="Total Real" stroke={sky} strokeWidth={2} strokeDasharray="5 3" dot={closeChart.length<=24?{r:2}:false} connectNulls={false} isAnimationActive={false}/><Line type="linear" dataKey="Total Onhand" stroke={amber} strokeWidth={2} strokeDasharray="2 3" dot={closeChart.length<=24?{r:2}:false} connectNulls={false} isAnimationActive={false}/></LineChart></ResponsiveContainer></div>
    <p className="text-xs text-slate-400">Total Real tanpa Menghutangi. Onhand juga tidak mencakup Saham Bibit dan Teriot. Filter saldo memakai bulan utuh.</p>
    <details className="mt-2 rounded-xl bg-slate-950/60 p-3"><summary className="cursor-pointer text-sm font-semibold">Lihat saldo per bulan</summary><ul className="mt-2 max-h-56 divide-y divide-slate-800 overflow-y-auto text-sm">{[...closeChart].reverse().map(r=><li key={r.month} className="flex flex-wrap justify-between gap-2 py-2"><span>{r.label}</span><span>{r['Saldo tercatat']===null?"Belum dicatat":money(r['Saldo tercatat'])}</span></li>)}</ul></details>
    {closeCount>closeLimit&&<button type="button" className={`${button} mt-2`} onClick={()=>setCloseLimit(v=>v+24)}>Tampilkan 24 bulan lebih lama</button>}</>}
   </Card>
   <Card title="Pareto pengeluaran" description="Batang menunjukkan net pengeluaran per kategori. Garis menunjukkan persentase kumulatif dari semua kategori dengan net positif pada periode ini.">
    {!pareto.length?<Empty>{canCalc?"Tidak ada kategori dengan pengeluaran net positif pada periode ini.":"Pilih periode yang valid dan pastikan data jurnal tersedia."}</Empty>:<>
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><p className="min-w-0 break-words text-sm text-slate-300">Terbesar: <strong className="text-amber-200">{pareto[0].name} · {money(pareto[0].value)}</strong></p><label className="grid gap-1 text-xs text-slate-300">Kategori ditampilkan<select className={field} value={top} onChange={e=>setTop(Number(e.target.value))}><option value={5}>5 teratas</option><option value={10}>10 teratas</option><option value={20}>20 teratas</option><option value={10000}>Semua</option></select></label></div>
    <div className="h-[270px] w-full min-w-0 sm:h-[330px]" role="img" aria-label="Grafik Pareto pengeluaran; nomor pada sumbu bawah sesuai daftar kategori"><ResponsiveContainer width="100%" height="100%"><ComposedChart data={pareto} margin={{top:8,right:0,bottom:0,left:0}}><CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false}/><XAxis dataKey="rank" tick={{fill:muted,fontSize:10}} minTickGap={12}/><YAxis yAxisId="rupiah" width={45} tick={{fill:muted,fontSize:10}} tickFormatter={domainTick}/><YAxis yAxisId="percent" orientation="right" domain={[0,100]} ticks={[0,20,40,60,80,100]} width={40} tick={{fill:muted,fontSize:10}} tickFormatter={v=>`${v}%`}/><ReferenceLine yAxisId="percent" y={80} stroke={muted} strokeDasharray="4 4"/><Tooltip contentStyle={tooltip} labelStyle={{color:"#f8fafc"}} labelFormatter={value=>{const p=pareto[Number(value)-1];return p?`${p.rank}. ${p.name}`:String(value);}} formatter={(value,name)=>name==="Kumulatif"?percent(n(value)):formatTooltip(value)}/><Legend wrapperStyle={{fontSize:12}}/><Bar yAxisId="rupiah" dataKey="value" name="Net pengeluaran" fill={sky} radius={[4,4,0,0]} isAnimationActive={false}/><Line yAxisId="percent" dataKey="cumulative" name="Kumulatif" stroke={amber} strokeWidth={2} dot={pareto.length<=20} isAnimationActive={false}/></ComposedChart></ResponsiveContainer></div>
    <p className="my-2 text-xs text-slate-300">{reaches?`${reaches.rank} kategori teratas mencapai setidaknya 80%. `:""}{stats.excluded?`${stats.excluded} kategori dengan net nol/negatif tidak masuk Pareto, tetapi tetap masuk total arus kas.`:""}</p>
    <ol className="max-h-56 divide-y divide-slate-800 overflow-y-auto rounded-xl bg-slate-950/60 px-3 text-sm">{pareto.map(p=><li key={p.rank} className="flex flex-wrap justify-between gap-2 py-2"><span className="min-w-0 break-words">{p.rank}. {p.name}</span><span className="text-slate-300">{money(p.value)} · {percent(p.share)} <span className="text-xs text-amber-200">({percent(p.cumulative)} kum.)</span></span></li>)}</ol>
    </>}
   </Card>
  </div>
  <div className="grid min-w-0 gap-4 2xl:grid-cols-2">
   <Card title="Pemasukan dan pengeluaran bulanan" description="Dihitung dari transaksi jurnal di dalam rentang yang dipilih, bukan dari entri saldo.">
    {!canCalc||!stats.count?<Empty>Tidak ada transaksi jurnal yang dapat ditampilkan pada periode ini.</Empty>:<><div className="h-[270px] w-full min-w-0 sm:h-[330px]" role="img" aria-label="Grafik pemasukan dan pengeluaran per bulan"><ResponsiveContainer width="100%" height="100%"><BarChart data={flowChart} margin={{top:8,right:12,bottom:0,left:0}}><CartesianGrid stroke={grid} strokeDasharray="3 3" vertical={false}/><XAxis dataKey="label" tick={{fill:muted,fontSize:10}} minTickGap={20}/><YAxis width={48} tick={{fill:muted,fontSize:10}} tickFormatter={domainTick}/><Tooltip formatter={formatTooltip} contentStyle={tooltip} labelStyle={{color:"#f8fafc"}}/><Legend wrapperStyle={{fontSize:12}}/><Bar dataKey="Pemasukan" fill={teal} isAnimationActive={false}/><Bar dataKey="Pengeluaran" fill={rose} isAnimationActive={false}/></BarChart></ResponsiveContainer></div>{flowCount>flowLimit&&<button type="button" className={button} onClick={()=>setFlowLimit(v=>v+24)}>Tampilkan 24 bulan lebih lama</button>}</>}
   </Card>
   <Card title="Target vs realisasi" description="Perbandingan anggaran pengeluaran dan realisasi jurnal untuk bulan yang dipilih di bawah ini.">
    <label className="mb-3 grid max-w-xs min-w-0 gap-1 text-xs text-slate-300">Bulan anggaran<select className={field} value={planMonth} onChange={e=>setPlanMonth(e.target.value)}>{planMonths.map(m=><option key={m} value={m}>{longMonth.format(new Date(utc(`${m}-01`)))}</option>)}</select></label>
    {data.plans===null||data.journal===null?<Empty>Perbandingan membutuhkan data Master Plan dan jurnal.</Empty>:!budget.length?<Empty>Belum ada target pengeluaran untuk bulan ini.</Empty>:<ul className="max-h-96 divide-y divide-slate-800 overflow-y-auto">{budget.map(p=><li key={key(p.name)} className="grid min-w-0 grid-cols-2 gap-2 py-2"><p className="col-span-2 break-words text-sm font-semibold">{p.name}{p.Realisasi>p.Target&&<span className="ml-2 text-xs text-amber-200">Lewat target</span>}</p><p className="min-w-0 break-words text-xs text-slate-300">Target <strong className="block text-sm text-sky-200">{money(p.Target)}</strong></p><p className="min-w-0 break-words text-xs text-slate-300">Realisasi <strong className="block text-sm text-teal-200">{money(p.Realisasi)}</strong></p></li>)}</ul>}
   </Card>
  </div>
 </div>;
}
