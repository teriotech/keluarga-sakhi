"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Plus, Target, Wallet, X } from "lucide-react";

type Goal = { id: string; category: string; target_rupiah: number | string; saved_rupiah: string; deposit_count: string };
type Deposit = { id: string; dream_id: string; deposit_date: string; amount_rupiah: number | string; location: string; note: string | null };
type Summary = { target: string; saved: string; remaining: string };
type Sort = "newest" | "target-desc" | "target-asc" | "remaining-desc" | "remaining-asc";
type PageData<T> = { success: true; data: T[]; page: number; hasMore: boolean; summary?: Summary };
type List<T> = { result?: PageData<T>; error?: string; key?: string };
type Dialog = { mode: "goal"; goal?: Goal } | { mode: "deposit"; goal: Goal } | { mode: "delete"; deposit: Deposit } | { mode: "deleteGoal"; goal: Goal };
// Bisa diarahkan ke server non-lokal lewat NEXT_PUBLIC_DREAM_API_URL.
// Default tetap relatif agar aman saat aplikasi dan API berada di origin yang sama.
const API = (process.env.NEXT_PUBLIC_DREAM_API_URL ?? "/api/dream").replace(/\/$/, "");
const LIMIT = 999_999_999_999;
const card = "min-w-0 rounded-2xl border border-slate-800 bg-[#111c2c] p-4 sm:p-5";
const field = "box-border min-h-12 w-full min-w-0 rounded-xl border border-slate-700 bg-[#0b1321] px-3 text-base text-slate-100 [color-scheme:dark] focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300 disabled:opacity-40";
const primary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-teal-300 px-4 text-sm font-bold text-slate-950 hover:bg-teal-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300 disabled:opacity-40";
const idr = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 0 });
const numberFmt = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
const dateFmt = new Intl.DateTimeFormat("id-ID", { dateStyle: "medium", timeZone: "UTC" });
const money = (value: string | number | bigint) => idr.format(typeof value === "bigint" ? value : BigInt(value));
function dateToday() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}-${String(d.getDate()).padStart(2,"0")}`; }
function dayLabel(value: string) { const d = new Date(`${value}T00:00:00Z`); return Number.isNaN(d.getTime()) ? value : dateFmt.format(d); }
function progress(goal: Goal) {
  const target = BigInt(goal.target_rupiah), saved = BigInt(goal.saved_rupiah);
  const reached = saved >= target;
  return { reached, remaining: reached ? BigInt(0) : target - saved, excess: reached ? saved - target : BigInt(0), percent: Number(saved * BigInt(1000) / target) / 10 };
}
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.success !== true) throw new Error(typeof payload?.error === "string" ? payload.error : "Permintaan gagal. Coba lagi.");
  return payload as T;
}
const msg = (error: unknown) => error instanceof Error ? error.message : "Terjadi kesalahan.";
function Pager({page, more, change}:{page:number;more:boolean;change:(page:number)=>void}) {
  return page > 1 || more ? <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-300"><button type="button" className={`${button} flex-1 sm:flex-none`} disabled={page <= 1} onClick={() => change(page-1)}>Sebelumnya</button><span className="shrink-0">Halaman {page}</span><button type="button" className={`${button} flex-1 sm:flex-none`} disabled={!more || page >= 10000} onClick={() => change(page+1)}>Berikutnya</button></div> : null;
}

export default function DreamListPage() {
  const [goalPage,setGoalPage] = useState(1), [historyPage,setHistoryPage] = useState(1), [reload,setReload] = useState(0);
  const [sort,setSort] = useState<Sort>("newest");
  const [goals,setGoals] = useState<List<Goal>>({}), [history,setHistory] = useState<List<Deposit>>({});
  const [summary,setSummary] = useState<Summary>();
  const [selected,setSelected] = useState<Goal|null>(null);
  const [modal,setModal] = useState<Dialog|null>(null), [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState(""), [formError,setFormError] = useState("");
  const dialog = useRef<HTMLDialogElement>(null), locked = useRef(false);
  const historyHeading = useRef<HTMLHeadingElement>(null);
  const goalKey = `${goalPage}:${sort}:${reload}`;
  const historyKey = `${selected?.id ?? "none"}:${historyPage}:${reload}`;
  const selectedId = selected?.id;
  const activeGoals = goals.key === goalKey ? goals.result : undefined;
  const summaryTarget = summary ? BigInt(summary.target) : BigInt(0);
  const summarySaved = summary ? BigInt(summary.saved) : BigInt(0);
  const summaryPercent = summaryTarget > BigInt(0) ? Number(summarySaved * BigInt(1000) / summaryTarget) / 10 : 0;
  const activeHistory = history.key === historyKey ? history.result : undefined;
  const goalsError = goals.key === goalKey ? goals.error : undefined;
  const historyError = history.key === historyKey ? history.error : undefined;
  const open = !!modal;
  const goalsQuery = useMemo(() => new URLSearchParams({ page: String(goalPage), sort }).toString(), [goalPage, sort]);

  useEffect(() => {
    const c = new AbortController();
    void request<PageData<Goal>>(`${API}?${goalsQuery}`,{signal:c.signal})
      .then(result => { if (!c.signal.aborted) { if (result.summary) setSummary(result.summary); setGoals({result,key:goalKey}); setSelected(old => old ? result.data.find(g => g.id === old.id) ?? old : null); } })
      .catch(error => { if (!c.signal.aborted) setGoals({error:msg(error),key:goalKey}); });
    return () => c.abort();
  },[goalsQuery,goalKey]);
  useEffect(() => {
    if (activeGoals && activeGoals.data.length === 0 && goalPage > 1) setGoalPage(page => page - 1);
  },[activeGoals,goalPage]);
  useEffect(() => {
    if (!selectedId) return;
    const c = new AbortController();
    const query = new URLSearchParams({dreamId:selectedId,page:String(historyPage)});
    void request<PageData<Deposit>>(`${API}?${query}`,{signal:c.signal})
      .then(result=>{if(!c.signal.aborted){if(!result.data.length&&historyPage>1)setHistoryPage(historyPage-1);else setHistory({result,key:historyKey});}})
      .catch(error=>{if(!c.signal.aborted)setHistory({error:msg(error),key:historyKey});});
    return () => c.abort();
  },[selectedId,historyPage,historyKey]);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      if (typeof el.showModal === "function") el.showModal();
      else el.setAttribute("open", "");
    }
    if (!open && el.open) {
      if (typeof el.close === "function") el.close();
      else el.removeAttribute("open");
    }
  },[open]);
  useEffect(() => {
    if (!open) return;
    const body = document.body;
    const previous = body.style.overflow;
    body.style.overflow = "hidden";
    return () => { body.style.overflow = previous; };
  },[open]);

  function show(next:Dialog){setFormError("");setNotice("");setModal(next);}
  function close(){if(!locked.current){setModal(null);setFormError("");}}
  function view(goal:Goal){
    setSelected(goal); setHistoryPage(1);
    requestAnimationFrame(()=>{historyHeading.current?.focus({preventScroll:true});historyHeading.current?.scrollIntoView({block:"start"});});
  }
  async function mutate(e?:FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    if (!modal || locked.current) return;
    locked.current=true;setBusy(true);setFormError("");setNotice("");
    try {
      if(modal.mode === "delete" || modal.mode === "deleteGoal"){
        const query = modal.mode === "delete"
          ? new URLSearchParams({dreamId:modal.deposit.dream_id,depositId:modal.deposit.id})
          : new URLSearchParams({dreamId:modal.goal.id});
        await request(`${API}?${query}`,{method:"DELETE"});
        if(modal.mode === "deleteGoal"){
          if(selectedId===modal.goal.id)setSelected(null);
          setNotice(`Kategori "${modal.goal.category}" dan seluruh catatan setorannya dihapus.`);
        }else setNotice("Catatan setoran dihapus. Total tabungan dihitung ulang.");
      } else {
        if(!e) return;
        const form=new FormData(e.currentTarget);
        const value=(key:string)=>String(form.get(key)??"").trim();
        const amount=Number(value("amount"));
        if(!Number.isSafeInteger(amount)||amount<1||amount>LIMIT)throw new Error("Isi nominal Rupiah bulat dari Rp1 sampai Rp999.999.999.999.");
        if(modal.mode === "goal"){
          const category=value("category");if(!category)throw new Error("Nama kategori wajib diisi.");
          await request(API,{method:modal.goal?"PUT":"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:"goal",id:modal.goal?.id,category,targetRupiah:amount})});
          if(!modal.goal){setGoalPage(1);setSelected(null);}
          setNotice(modal.goal?"Kategori dan target diperbarui.":"Kategori baru dibuat.");
        }else{
          const location=value("location");if(!location)throw new Error("Lokasi menabung wajib diisi.");
          await request(API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({type:"deposit",dreamId:modal.goal.id,depositDate:value("depositDate"),amountRupiah:amount,location,note:value("note")})});
          setSelected(modal.goal);setHistoryPage(1);setNotice(`Setoran ${money(amount)} berhasil dicatat.`);
        }
      }
      setModal(null);setReload(v=>v+1);
    } catch (error) {setFormError(msg(error));}
    finally {locked.current=false;setBusy(false);}
  }
  const formId=modal?.mode==="goal"?`goal:${modal.goal?.id??"new"}`:modal?.mode==="deposit"?`deposit:${modal.goal.id}`:"none";

  return <div className="grid w-full min-w-0 gap-4 text-slate-100">
    <header className="rounded-3xl border border-slate-800 bg-gradient-to-br from-[#162a3d] to-[#111c2c] p-4 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-widest text-teal-200">Keuangan keluarga</p>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><h1 className="flex items-center gap-2 text-2xl font-bold sm:text-3xl"><Target aria-hidden="true" className="h-6 w-6"/>Dream List</h1><p className="mt-1 text-sm text-slate-300">Tentukan target, lalu catat setoran per tujuan dan lokasi penyimpanan.</p></div><button type="button" className={`${primary} w-full sm:w-auto`} disabled={!activeGoals} onClick={()=>show({mode:"goal"})}><Plus aria-hidden="true" className="h-4 w-4"/>Kategori baru</button></div>
      <p className="mt-2 text-xs text-slate-400">Setoran ini adalah pencatatan manual. Tidak ada transfer, perubahan saldo Tutup Buku, atau entri Jurnal otomatis.</p>
    </header>
    <section aria-label="Ringkasan Dream List" className={card}>
      <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="text-lg font-bold">Ringkasan</h2><span className="text-xs text-slate-400">Semua kategori</span></div>
      <dl className="mt-3 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:grid-cols-3">
        <div className="min-w-0 rounded-xl bg-slate-950/60 p-3"><dt className="text-xs text-slate-400 sm:text-sm">Total target</dt><dd className="mt-1 break-words text-base font-bold tabular-nums text-sky-200 sm:text-xl">{summary ? money(summary.target) : "—"}</dd></div>
        <div className="min-w-0 rounded-xl bg-slate-950/60 p-3"><dt className="text-xs text-slate-400 sm:text-sm">Total terkumpul</dt><dd className="mt-1 break-words text-base font-bold tabular-nums text-teal-200 sm:text-xl">{summary ? money(summary.saved) : "—"}</dd></div>
        <div className="min-[360px]:col-span-2 min-w-0 rounded-xl bg-slate-950/60 p-3 sm:col-span-1"><dt className="text-xs text-slate-400 sm:text-sm">Total sisa target</dt><dd className="mt-1 break-words text-base font-bold tabular-nums text-amber-200 sm:text-xl">{summary ? money(summary.remaining) : "—"}</dd></div>
      </dl>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-300"><span>Progres keseluruhan</span><strong className="text-teal-200">{summary ? `${numberFmt.format(summaryPercent)}%` : "—"}</strong></div>
      <progress aria-label="Progres keseluruhan Dream List" aria-valuetext={summary ? `${numberFmt.format(summaryPercent)} persen` : "Belum tersedia"} value={summary ? Math.min(100, summaryPercent) : 0} max={100} className="mt-1 h-2 w-full accent-teal-300"/>
    </section>
    {notice&&<p role="status" className="rounded-xl bg-teal-950 p-3 text-sm text-teal-100">{notice}</p>}
    <div className="flex flex-wrap items-end justify-between gap-2">
      <div className="min-w-0"><h2 className="text-lg font-bold">Kategori</h2><p className="text-xs text-slate-400">Urutkan daftar berdasarkan target atau sisa target.</p></div>
      <label className="grid w-full min-w-0 gap-1 text-xs text-slate-300 sm:w-auto">Urutkan
        <select className={`${field} sm:w-64`} value={sort} onChange={e=>{setSort(e.target.value as Sort);setGoalPage(1);setSelected(null);}}>
          <option value="newest">Terbaru</option>
          <option value="target-desc">Target terbesar → terkecil</option>
          <option value="target-asc">Target terkecil → terbesar</option>
          <option value="remaining-desc">Sisa target terbesar → terkecil</option>
          <option value="remaining-asc">Sisa target terkecil → terbesar</option>
        </select>
      </label>
    </div>
    {goalsError ? <div role="alert" className={`${card} grid gap-2`}><p className="text-sm text-amber-200">{goalsError}</p><button type="button" className={`${button} justify-self-start`} onClick={()=>setReload(v=>v+1)}>Coba lagi</button></div> : !activeGoals ? <p role="status" className={card}>Memuat kategori…</p> : <>
      {activeGoals.data.length===0 ? <p className={card}>{goalPage===1?"Belum ada kategori. Pilih Kategori baru untuk memulai.":"Belum ada kategori di halaman ini."}</p> : <section aria-label="Target dan progres tabungan" className="grid min-w-0 gap-3 xl:grid-cols-2 2xl:grid-cols-3">{activeGoals.data.map(goal=>{
        const p=progress(goal);
        return <article className={card} key={goal.id}>
          <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="min-w-0 break-words text-lg font-bold">{goal.category}</h2><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${p.reached?"bg-teal-950 text-teal-200":"bg-slate-800 text-slate-200"}`}>{p.reached?"Target tercapai":"Sedang menabung"}</span></div>
          <dl className="mt-3 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 sm:grid-cols-3">{([["Target",goal.target_rupiah],["Terkumpul",goal.saved_rupiah],["Sisa target",p.remaining]] as const).map(([label,v],i)=><div key={label} className={`min-w-0 rounded-xl bg-slate-950/60 p-2 ${i===2?"min-[360px]:col-span-2 sm:col-span-1":""}`}><dt className="text-xs text-slate-400">{label}</dt><dd className="mt-1 break-words text-sm font-bold tabular-nums">{money(v)}</dd></div>)}</dl>
          <div className="mt-3 flex flex-wrap items-baseline justify-between gap-2 text-xs text-slate-300"><span>{BigInt(goal.deposit_count).toLocaleString("id-ID")} setoran</span><strong aria-hidden="true" className="text-teal-200">{numberFmt.format(p.percent)}%</strong></div>
          <progress aria-label={`Progres ${goal.category}`} aria-valuetext={`${numberFmt.format(p.percent)} persen`} value={Math.min(100,p.percent)} max={100} className="mt-1 h-2 w-full accent-teal-300"/>
          {p.excess>BigInt(0)&&<p className="mt-1 text-xs text-teal-200">Melebihi target {money(p.excess)}</p>}
          <div className="mt-3 flex flex-wrap gap-2"><button type="button" className={`${primary} min-w-40 grow sm:grow-0`} onClick={()=>show({mode:"deposit",goal})}><Wallet aria-hidden="true" className="h-4 w-4"/>Catat setoran</button><button type="button" className={`${button} grow sm:grow-0`} aria-pressed={selectedId===goal.id} onClick={()=>view(goal)}>Riwayat</button><button type="button" className={`${button} grow sm:grow-0`} onClick={()=>show({mode:"goal",goal})}>Ubah</button><button type="button" className={`${button} grow text-rose-200 sm:grow-0`} onClick={()=>show({mode:"deleteGoal",goal})}>Hapus</button></div>
        </article>;
      })}</section>}
      <Pager page={goalPage} more={activeGoals.hasMore} change={p=>{setSelected(null);setGoalPage(p);}}/>
    </>}
    {selected&&activeGoals&&<section aria-labelledby="dream-history" className={card}>
      <div className="flex flex-wrap items-start justify-between gap-2"><h2 id="dream-history" ref={historyHeading} tabIndex={-1} className="min-w-0 scroll-mt-24 break-words text-lg font-bold">Setoran: {selected.category}</h2><button type="button" className={button} onClick={()=>setSelected(null)}>Tutup riwayat</button></div>
      {historyError?<div role="alert" className="mt-3 grid gap-2 text-sm text-amber-200"><p>{historyError}</p><button type="button" className={`${button} justify-self-start`} onClick={()=>setReload(v=>v+1)}>Coba lagi</button></div>:!activeHistory?<p role="status" className="mt-3 text-sm text-slate-300">Memuat setoran…</p>:!activeHistory.data.length?<p className="mt-3 text-sm text-slate-300">Belum ada setoran untuk kategori ini.</p>:<>
        <ul className="mt-3 divide-y divide-slate-800 lg:hidden">{activeHistory.data.map(deposit=><li key={deposit.id} className="grid gap-1 py-3"><div className="flex flex-wrap justify-between gap-2"><strong className="min-w-0 break-words">{money(deposit.amount_rupiah)}</strong><span className="text-xs text-slate-300">{dayLabel(deposit.deposit_date)}</span></div><p className="break-words text-sm text-teal-200">Lokasi: {deposit.location}</p>{deposit.note&&<p className="whitespace-pre-wrap break-words text-sm text-slate-300">{deposit.note}</p>}<button type="button" className={`${button} mt-1 justify-self-start text-rose-200`} onClick={()=>show({mode:"delete",deposit})}>Hapus catatan</button></li>)}</ul>
        <table className="mb-3 mt-3 hidden w-full table-fixed text-left text-sm lg:table"><caption className="sr-only">Riwayat setoran {selected.category}</caption><thead className="bg-slate-950/60 text-slate-300"><tr><th scope="col" className="w-28 p-3">Tanggal</th><th scope="col" className="w-1/5 p-3 text-right">Nominal</th><th scope="col" className="w-1/5 p-3">Lokasi menabung</th><th scope="col" className="p-3">Memo</th><th scope="col" className="w-36 p-3">Aksi</th></tr></thead><tbody className="divide-y divide-slate-800">{activeHistory.data.map(deposit=><tr key={deposit.id}><td className="p-3">{dayLabel(deposit.deposit_date)}</td><td className="break-words p-3 text-right font-bold">{money(deposit.amount_rupiah)}</td><td className="break-words p-3 text-teal-200">{deposit.location}</td><td className="whitespace-pre-wrap break-words p-3 text-slate-300">{deposit.note||"—"}</td><td className="p-2"><button type="button" className={`${button} text-rose-200`} onClick={()=>show({mode:"delete",deposit})}>Hapus catatan</button></td></tr>)}</tbody></table>
        <Pager page={historyPage} more={activeHistory.hasMore} change={setHistoryPage}/>
      </>}
    </section>}
    <dialog ref={dialog} onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===e.currentTarget)close();}} aria-labelledby="dream-dialog-title" className="dream-dialog fixed inset-x-0 bottom-0 top-auto m-0 w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-700 bg-[#111c2c] p-0 text-slate-100 backdrop:bg-black/70 [-webkit-overflow-scrolling:touch] sm:inset-0 sm:m-auto sm:max-w-lg sm:rounded-3xl">
      <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-5">
        <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-600 sm:hidden"/>
        <div className="mb-3 flex items-center justify-between gap-2"><h2 id="dream-dialog-title" className="text-lg font-bold">{modal?.mode==="goal"?(modal.goal?"Ubah kategori":"Kategori baru"):modal?.mode==="deposit"?"Catat setoran":modal?.mode==="deleteGoal"?"Hapus kategori?":"Hapus catatan setoran?"}</h2><button type="button" className={`${button} min-w-11 px-0`} aria-label="Tutup" disabled={busy} onClick={close}><X aria-hidden="true" className="h-5 w-5"/></button></div>
        {formError&&<p role="alert" className="mb-3 rounded-xl bg-rose-950 p-3 text-sm text-rose-100">{formError}</p>}
        {modal?.mode==="delete"||modal?.mode==="deleteGoal"?<div className="grid gap-3"><p className="break-words text-sm text-slate-300">{modal.mode==="delete"?<>Setoran {money(modal.deposit.amount_rupiah)} di {modal.deposit.location} akan dihapus dari catatan dan tidak lagi masuk total. Ini tidak menarik dana dari rekening.</>:<>Kategori <strong>{modal.goal.category}</strong> ({BigInt(modal.goal.deposit_count).toLocaleString("id-ID")} setoran, terkumpul {money(modal.goal.saved_rupiah)}) akan dihapus beserta seluruh catatan setorannya. Tindakan ini tidak dapat dibatalkan dan tidak menarik dana dari rekening.</>}</p><div className="grid grid-cols-2 gap-2"><button type="button" className={button} disabled={busy} onClick={close}>Batal</button><button type="button" className="min-h-12 rounded-xl bg-rose-400 px-2 text-sm font-bold text-slate-950 disabled:opacity-40" disabled={busy} onClick={()=>void mutate()}>{busy?"Menghapus…":"Ya, hapus"}</button></div></div>:modal&&<form key={formId} onSubmit={mutate} className="grid gap-3"><fieldset disabled={busy} className="grid min-w-0 gap-3">
          {modal.mode==="goal"?<label className="grid gap-1 text-sm">Nama kategori<input name="category" required maxLength={100} className={field} defaultValue={modal.goal?.category??""} placeholder="Contoh: Dana sekolah"/></label>:<><p className="break-words text-sm text-teal-200">Tujuan: {modal.goal.category}</p><label className="grid min-w-0 gap-1 text-sm">Tanggal setoran<input name="depositDate" required type="date" min="1900-01-01" max="9999-12-31" className={field} defaultValue={dateToday()}/></label></>}
          <label className="grid gap-1 text-sm">{modal.mode==="goal"?"Target (Rp)":"Nominal setoran (Rp)"}<input name="amount" type="number" inputMode="numeric" required min={1} max={LIMIT} step={1} className={field} placeholder="Contoh: 500000" defaultValue={modal.mode==="goal"?modal.goal?.target_rupiah:undefined}/></label>
          {modal.mode==="deposit"&&<><label className="grid gap-1 text-sm">Lokasi menabung<input name="location" required maxLength={100} className={field} placeholder="Contoh: Bibit, saham, GoPay, BCA"/></label><label className="grid gap-1 text-sm">Memo (opsional)<textarea name="note" rows={2} maxLength={500} className={`${field} resize-none py-2`} placeholder="Contoh: Setoran bulan ini"/></label></>}
        </fieldset><div className="grid grid-cols-2 gap-2"><button type="button" className={button} disabled={busy} onClick={close}>Batal</button><button type="submit" className={primary} disabled={busy}>{busy?"Menyimpan…":"Simpan"}</button></div></form>}
      </div>
    </dialog>
  </div>;
}