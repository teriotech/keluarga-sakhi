"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Copy, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";

type Plan = { id: number; date_plan: string; category: string; target: number | string; actual?: number | string | null };
type Transaction = { tanggal: string; kategori: string; jumlah: number | string };
type PlanView = Plan & { realized: number | null; duplicate: boolean };
type Draft = { original?: Plan; date: string; category: string; target: string };
type Sheet = { mode: "edit"; draft: Draft } | { mode: "clone" } | { mode: "delete"; plan: Plan };
const MASTER = "/api/keluarga_master";
const JOURNAL = "/api/keluarga_form";
const panel = "min-w-0 rounded-2xl border border-slate-800 bg-[#111c2c]";
const field = "min-h-12 w-full min-w-0 rounded-xl border border-slate-700 bg-[#0b1321] px-3 text-base text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300 disabled:opacity-50";
const button = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm font-semibold text-slate-100 hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300 disabled:opacity-40";
const primary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-teal-300 px-4 text-sm font-bold text-slate-950 hover:bg-teal-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-200 disabled:opacity-40";
const fmtMoney = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 2 });
const fmtMonth = new Intl.DateTimeFormat("id-ID", { month: "long", year: "numeric" });
const fmtDate = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
const months = Array.from({ length: 12 }, (_, i) => new Intl.DateTimeFormat("id-ID", { month: "long" }).format(new Date(2024, i, 1)));
const monthOf = (value: string) => value.slice(0, 7);
const clean = (value: string) => value.trim().replace(/\s+/g, " ");
const keyOf = (value: string) => clean(value).toLocaleLowerCase("id-ID");
const isIncome = (value: string) => ["gaji", "dividen"].includes(keyOf(value));
const amount = (value: number | string | null | undefined) => Number.isFinite(Number(value)) ? Number(value) : 0;
const rupiah = (value: number | null) => value === null ? "—" : fmtMoney.format(value);
const period = (value: string) => fmtMonth.format(new Date(`${value}-01T12:00:00`));
const dateText = (value: string) => fmtDate.format(new Date(`${value.slice(0, 10)}T12:00:00`));
const messageOf = (error: unknown) => error instanceof Error ? error.message : "Terjadi kesalahan. Coba lagi.";
function localDate() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function lastDay(month: string) {
  const [year, value] = month.split("-").map(Number);
  return new Date(year, value, 0).getDate();
}
function copyDate(value: string, month: string) {
  const day = Number(value.slice(8, 10)) || 1;
  return `${month}-${String(Math.max(1, Math.min(day, lastDay(month)))).padStart(2, "0")}`;
}
function plansIn(plans: Plan[], month: string) {
  return plans.filter((p) => monthOf(p.date_plan) === month).sort((a, b) => b.date_plan.localeCompare(a.date_plan) || b.id - a.id);
}
function uniquePlans(plans: Plan[]) {
  const unique = new Map<string, Plan>();
  for (const p of plans) if (!unique.has(keyOf(p.category))) unique.set(keyOf(p.category), p);
  return [...unique.values()];
}
function clonePreview(plans: Plan[], source: string, destination: string) {
  const sourceRows = plansIn(plans, source);
  const unique = uniquePlans(sourceRows);
  const exists = new Set(plansIn(plans, destination).map((p) => keyOf(p.category)));
  return { copy: unique.filter((p) => !exists.has(keyOf(p.category))), skip: unique.filter((p) => exists.has(keyOf(p.category))), duplicateCount: sourceRows.length - unique.length };
}
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const result = await response.json().catch(() => null);
  if (!response.ok || result?.success !== true) {
    throw new Error(typeof result?.error === "string" ? result.error : "Permintaan gagal. Coba lagi.");
  }
  return result.data as T;
}
async function loadPlans(signal?: AbortSignal) {
  const data = await request<Plan[]>(MASTER, { signal });
  if (!Array.isArray(data)) throw new Error("Respons Master Plan tidak valid.");
  return data;
}
function writePlan(payload: { id?: number; date_plan: string; category: string; target: number; actual: number }) {
  return request<Plan>(MASTER, { method: payload.id === undefined ? "POST" : "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
}

export default function SummaryPage() {
  const [month, setMonth] = useState(() => monthOf(localDate()));
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [transactions, setTransactions] = useState<Transaction[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [journalError, setJournalError] = useState("");
  const [reload, setReload] = useState(0);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [source, setSource] = useState("");
  const [filter, setFilter] = useState<"all" | "income" | "expense">("all");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [progress, setProgress] = useState("");
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setLoadError("");
    setJournalError("");
    void Promise.allSettled([
      loadPlans(signal).then((value) => { if (!signal.aborted) setPlans(value); }).catch(() => { if (!signal.aborted) setLoadError("Master Plan gagal dimuat."); }),
      request<Transaction[]>(JOURNAL, { signal }).then((value) => {
        if (!Array.isArray(value)) throw new Error("Invalid journal");
        if (!signal.aborted) setTransactions(value);
      }).catch(() => { if (!signal.aborted) setJournalError("Jurnal gagal dimuat. Realisasi sementara tidak tersedia."); }),
    ]).then(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [reload]);

  const open = sheet !== null;
  useEffect(() => {
    const el = dialog.current;
    if (open && el && !el.open) el.showModal();
    if (!open && el?.open) el.close();
  }, [open]);

  const availableMonths = useMemo(() => [...new Set((plans ?? []).map((p) => monthOf(p.date_plan)))].sort().reverse(), [plans]);
  const previousMonths = availableMonths.filter((m) => m < month);
  const years = useMemo(() => {
    const year = new Date().getFullYear();
    return [...new Set([Number(month.slice(0, 4)), ...Array.from({ length: 21 }, (_, i) => year + 5 - i), ...availableMonths.map((m) => Number(m.slice(0, 4)))])].filter((y) => y >= 1900 && y <= 9999).sort((a, b) => b - a);
  }, [availableMonths, month]);
  const categoryChoices = useMemo(() => [...new Map((plans ?? []).map((p) => [keyOf(p.category), p.category])).values()].sort((a, b) => a.localeCompare(b, "id")), [plans]);
  const currentPlans = useMemo(() => plansIn(plans ?? [], month), [plans, month]);
  const realized = useMemo(() => {
    if (!transactions || journalError) return null;
    const map = new Map<string, number>();
    for (const t of transactions) {
      if (monthOf(t.tanggal) !== month) continue;
      const key = keyOf(t.kategori);
      map.set(key, (map.get(key) ?? 0) + amount(t.jumlah));
    }
    return map;
  }, [transactions, journalError, month]);
  const records = useMemo(() => {
    const seen = new Set<string>();
    return currentPlans.map((p): PlanView => {
      const key = keyOf(p.category);
      const duplicate = seen.has(key);
      seen.add(key);
      return { ...p, duplicate, realized: !duplicate && realized ? (realized.get(key) ?? 0) : null };
    });
  }, [currentPlans, realized]);
  const preview = clonePreview(plans ?? [], source, month);
  const disabled = loading || !plans || !!loadError || busy;
  const draft = sheet?.mode === "edit" ? sheet.draft : null;
  const year = month.slice(0, 4);
  const monthNumber = Number(month.slice(5, 7));

  function pickMonth(value: string) { setMonth(value); setNotice(""); }
  function shiftMonth(offset: number) {
    const index = Number(year) * 12 + monthNumber - 1 + offset;
    const y = Math.floor(index / 12);
    if (y < 1900 || y > 9999) return;
    pickMonth(`${y}-${String((index % 12) + 1).padStart(2, "0")}`);
  }
  function show(next: Sheet) { setError(""); setNotice(""); setSheet(next); }
  function close() { if (!locked.current) { setSheet(null); setError(""); } }
  function edit(p?: Plan) {
    const today = localDate();
    show({ mode: "edit", draft: p ? { original: p, date: p.date_plan.slice(0, 10), category: p.category, target: String(p.target) } : { date: monthOf(today) === month ? today : `${month}-01`, category: "", target: "" } });
  }
  function update(patch: Partial<Draft>) { setSheet((old) => old?.mode === "edit" ? { ...old, draft: { ...old.draft, ...patch } } : old); }
  function begin() {
    if (locked.current) return false;
    locked.current = true; setBusy(true); setError(""); setNotice("");
    return true;
  }
  function end() { locked.current = false; setBusy(false); setProgress(""); }
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!draft || !begin()) return;
    try {
      const category = clean(draft.category);
      const target = Number(draft.target);
      if (!draft.date || !category || !draft.target.trim() || !Number.isFinite(target) || target < 0) throw new Error("Isi tanggal, nama kategori, dan target yang valid (minimal Rp0).");
      const fresh = await loadPlans();
      setPlans(fresh);
      const original = draft.original;
      const changingKey = !original || keyOf(original.category) !== keyOf(category) || monthOf(original.date_plan) !== monthOf(draft.date);
      if (changingKey && fresh.some((p) => p.id !== original?.id && monthOf(p.date_plan) === monthOf(draft.date) && keyOf(p.category) === keyOf(category))) throw new Error("Kategori tersebut sudah punya plan di bulan ini. Ubah plan yang ada.");
      const saved = await writePlan({ ...(original ? { id: original.id } : {}), date_plan: draft.date, category, target, actual: amount(fresh.find((p) => p.id === original?.id)?.actual) });
      setPlans((old) => [saved, ...(old ?? []).filter((p) => p.id !== saved.id)]);
      setMonth(monthOf(saved.date_plan));
      setFilter("all");
      setSheet(null);
      setNotice(original ? "Plan diperbarui." : "Plan dan kategori disimpan.");
    } catch (e) { setError(messageOf(e)); }
    finally { end(); }
  }
  async function remove() {
    if (sheet?.mode !== "delete" || !begin()) return;
    try {
      await request(`${MASTER}?id=${encodeURIComponent(sheet.plan.id)}`, { method: "DELETE" });
      setPlans((old) => (old ?? []).filter((p) => p.id !== sheet.plan.id));
      setSheet(null); setNotice("Plan dihapus. Transaksi jurnal tidak berubah.");
    } catch (e) { setError(messageOf(e)); }
    finally { end(); }
  }
  async function clone() {
    if (!source || source >= month || !begin()) return;
    try {
      const fresh = await loadPlans();
      setPlans(fresh);
      const next = clonePreview(fresh, source, month);
      // Do not write a different set of rows than the one the user approved.
      const signature = (list: Plan[]) => JSON.stringify(list.map((p) => [p.id, p.date_plan, p.category, p.target]));
      if (signature(next.copy) !== signature(preview.copy)) throw new Error("Data plan berubah. Periksa pratinjau terbaru sebelum menyalin.");
      if (!next.copy.length) throw new Error("Tidak ada kategori baru untuk disalin.");
      const failures: string[] = [];
      let done = 0;
      for (const [index, p] of next.copy.entries()) {
        setProgress(`Menyalin ${index + 1} dari ${next.copy.length}…`);
        try {
          const saved = await writePlan({ date_plan: copyDate(p.date_plan, month), category: clean(p.category), target: amount(p.target), actual: 0 });
          setPlans((old) => [saved, ...(old ?? []).filter((r) => r.id !== saved.id)]);
          done++;
        } catch { failures.push(p.category); }
      }
      if (failures.length) {
        setError(`${done} berhasil disalin, ${failures.length} belum terkonfirmasi: ${failures.join(", ")}. Ulangi setelah memeriksa pratinjau. Plan yang sudah tersimpan akan dilewati.`);
      } else {
        setSheet(null); setFilter("all");
        setNotice(`${done} plan disalin dari ${period(source)} ke ${period(month)}.${next.skip.length ? ` ${next.skip.length} kategori yang sudah ada dilewati.` : ""}`);
      }
    } catch (e) { setError(messageOf(e)); }
    finally { end(); }
  }

  function actions(p: Plan) {
    return <div className="flex shrink-0 gap-1"><button type="button" className={`${button} min-w-11 px-0`} title="Ubah plan" aria-label={`Ubah ${p.category}`} disabled={disabled} onClick={() => edit(p)}><Pencil aria-hidden="true" className="h-4 w-4" /></button><button type="button" className={`${button} min-w-11 px-0 text-rose-300`} title="Hapus plan" aria-label={`Hapus ${p.category}`} disabled={disabled} onClick={() => show({ mode: "delete", plan: p })}><Trash2 aria-hidden="true" className="h-4 w-4" /></button></div>;
  }
  function group(income: boolean) {
    const items = records.filter((p) => isIncome(p.category) === income);
    const counted = items.filter((p) => !p.duplicate);
    const target = counted.reduce((sum, p) => sum + amount(p.target), 0);
    const actual = realized ? counted.reduce((sum, p) => sum + (p.realized ?? 0), 0) : null;
    const difference = actual === null ? null : target - actual;
    const ratio = actual !== null && target > 0 ? actual / target : null;
    const name = income ? "Pemasukan" : "Pengeluaran";
    const diffName = income ? "Selisih ke target" : "Sisa anggaran";
    const tone = (n: number | null) => n === null ? "text-slate-400" : (income ? n > 0 : n < 0) ? "text-amber-300" : "text-teal-200";
    const Icon = income ? ArrowDownLeft : ArrowUpRight;
    return <section aria-label={`Plan ${name.toLowerCase()}`} className={`${panel} overflow-hidden`}>
      <div className="grid gap-3 p-3 sm:p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold"><span className={`grid h-8 w-8 place-items-center rounded-lg ${income ? "bg-teal-950 text-teal-200" : "bg-rose-950 text-rose-300"}`}><Icon aria-hidden="true" className="h-4 w-4" /></span>{name}<span className="ml-auto text-xs font-medium text-slate-400">{counted.length} kategori</span></h2>
        <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[["Total target", target], ["Realisasi plan", actual], [diffName, difference]].map(([label, value], i) => <div key={label} className={`min-w-0 rounded-xl bg-slate-950/60 p-2.5 sm:p-3 ${i === 2 ? "col-span-2 sm:col-span-1" : ""}`}><dt className="text-xs text-slate-400">{label}</dt><dd className={`mt-1 break-words text-sm font-bold tabular-nums sm:text-base ${i === 2 ? tone(value as number | null) : "text-slate-100"}`}>{rupiah(value as number | null)}</dd></div>)}</dl>
        {ratio !== null && <div className="flex items-center gap-2"><progress aria-label={`Realisasi ${name.toLowerCase()} terhadap target`} value={Math.min(100, Math.round(ratio * 100))} max={100} className={`h-1.5 min-w-0 flex-1 ${!income && ratio > 1 ? "accent-rose-400" : "accent-teal-300"}`} /><span className="text-xs tabular-nums text-slate-400">{Math.round(ratio * 100)}%</span></div>}
      </div>
      {!items.length ? <p className="border-t border-slate-800 p-4 text-sm text-slate-300">Belum ada plan {name.toLowerCase()} pada bulan ini.</p> : <>
        <ul className="divide-y divide-slate-800 border-t border-slate-800 lg:hidden">{items.map((p) => <li key={p.id} className="grid gap-2 p-3 sm:p-4">
          <div className="flex items-center justify-between gap-2"><div className="min-w-0"><p className="break-words font-semibold">{p.category}</p><p className="text-xs text-slate-400">{dateText(p.date_plan)} {p.duplicate && "· Duplikat lama"}</p></div>{actions(p)}</div>
          <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3"><div className="min-w-0"><dt className="text-xs text-slate-400">Target</dt><dd className="break-words text-sm tabular-nums">{rupiah(amount(p.target))}</dd></div><div className="min-w-0"><dt className="text-xs text-slate-400">Realisasi</dt><dd className="break-words text-sm tabular-nums">{rupiah(p.realized)}</dd></div><div className="col-span-2 min-w-0 sm:col-span-1"><dt className="text-xs text-slate-400">{diffName}</dt><dd className={`break-words text-sm font-semibold tabular-nums ${tone(p.realized === null ? null : amount(p.target) - p.realized)}`}>{rupiah(p.realized === null ? null : amount(p.target) - p.realized)}</dd></div></dl>
        </li>)}</ul>
        <table className="hidden w-full table-fixed border-t border-slate-800 text-left text-sm lg:table"><caption className="sr-only">Plan {name.toLowerCase()}</caption><thead className="bg-slate-950/70 text-xs text-slate-300"><tr><th scope="col" className="p-3">Kategori</th><th scope="col" className="w-[19%] p-3 text-right">Target</th><th scope="col" className="w-[19%] p-3 text-right">Realisasi</th><th scope="col" className="w-[19%] p-3 text-right">{diffName}</th><th scope="col" className="w-28 p-3"><span className="sr-only">Aksi</span></th></tr></thead><tbody className="divide-y divide-slate-800">{items.map((p) => <tr key={p.id} className="hover:bg-slate-800/40"><td className="break-words p-3"><span className="font-semibold">{p.category}</span><span className="block text-xs text-slate-400">{dateText(p.date_plan)}</span>{p.duplicate && <span className="block text-xs text-amber-300">Duplikat lama</span>}</td><td className="break-words p-3 text-right tabular-nums">{rupiah(amount(p.target))}</td><td className="break-words p-3 text-right tabular-nums">{rupiah(p.realized)}</td><td className={`break-words p-3 text-right font-semibold tabular-nums ${tone(p.realized === null ? null : amount(p.target) - p.realized)}`}>{rupiah(p.realized === null ? null : amount(p.target) - p.realized)}</td><td className="p-2"><div className="flex justify-end">{actions(p)}</div></td></tr>)}</tbody></table>
      </>}
    </section>;
  }

  return <div className="grid w-full min-w-0 gap-4 pb-24 text-slate-100 sm:gap-5 sm:pb-0">
    <header className="rounded-3xl border border-slate-800 bg-gradient-to-br from-[#162a3d] to-[#111c2c] p-4 sm:p-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-200">Keuangan keluarga</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Ringkasan anggaran</h1>
          <p className="mt-1 max-w-xl text-sm text-slate-300">Bandingkan target dengan realisasi dari jurnal, lalu siapkan anggaran bulan berikutnya.</p>
        </div>
        <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end lg:justify-end">
          <div role="group" aria-label="Periode ringkasan" className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_auto] items-end gap-1.5 sm:w-[24rem] sm:gap-2">
            <button type="button" aria-label="Bulan sebelumnya" disabled={year === "1900" && monthNumber === 1} className={`${button} min-h-12 min-w-11 px-0`} onClick={() => shiftMonth(-1)}><ChevronLeft aria-hidden="true" className="h-5 w-5" /></button>
            <label className="grid min-w-0 gap-1 text-xs text-slate-300">Bulan<select className={field} value={monthNumber} onChange={(e) => pickMonth(`${year}-${String(e.target.value).padStart(2, "0")}`)}>{months.map((label, i) => <option key={label} value={i + 1}>{label}</option>)}</select></label>
            <label className="grid min-w-0 gap-1 text-xs text-slate-300">Tahun<select className={field} value={year} onChange={(e) => pickMonth(`${e.target.value}-${month.slice(5)}`)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
            <button type="button" aria-label="Bulan berikutnya" disabled={year === "9999" && monthNumber === 12} className={`${button} min-h-12 min-w-11 px-0`} onClick={() => shiftMonth(1)}><ChevronRight aria-hidden="true" className="h-5 w-5" /></button>
          </div>
          <div className="flex gap-2">
            <button type="button" className={`${button} min-h-12 flex-1 sm:flex-none`} disabled={disabled} onClick={() => { setSource(previousMonths[0] ?? ""); show({ mode: "clone" }); }}><Copy aria-hidden="true" className="h-4 w-4 shrink-0" />Clone plan</button>
            <button type="button" className={`${primary} hidden sm:inline-flex`} disabled={disabled} onClick={() => edit()}><Plus aria-hidden="true" className="h-4 w-4 shrink-0" />Tambah plan</button>
          </div>
        </div>
      </div>
    </header>
    {(loadError || journalError) && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-800 bg-amber-950/40 p-3 text-sm text-amber-100"><p>{loadError} {journalError}</p><button type="button" className={button} disabled={loading || busy} onClick={() => setReload((n) => n + 1)}><RefreshCw aria-hidden="true" className="h-4 w-4" />Muat ulang</button></div>}
    {notice && <p role="status" className="rounded-xl border border-teal-900 bg-teal-950/60 p-3 text-sm text-teal-100">{notice}</p>}
    {loading && <p role="status" className={`${panel} p-4 text-sm text-slate-300`}>Memuat Master Plan dan jurnal…</p>}
    {plans !== null && <>
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-2 bg-[#0b1321]/90 py-2 backdrop-blur lg:static lg:bg-transparent lg:py-0 lg:backdrop-blur-none">
        <p className="hidden text-sm font-semibold text-slate-300 sm:block">Periode {period(month)}</p>
        <div role="group" aria-label="Jenis plan" className="grid w-full grid-cols-3 gap-1 rounded-xl bg-slate-950 p-1 sm:w-96">{([["all", "Semua"], ["expense", "Pengeluaran"], ["income", "Pemasukan"]] as const).map(([key, text]) => <button key={key} type="button" aria-pressed={filter === key} className={`min-h-11 rounded-lg px-1 text-xs font-semibold sm:text-sm ${filter === key ? "bg-slate-800 text-teal-200" : "text-slate-300 hover:bg-slate-900"}`} onClick={() => setFilter(key)}>{text}</button>)}</div>
      </div>
      {records.some((p) => p.duplicate) && <p className="rounded-xl border border-amber-900 bg-amber-950/30 p-3 text-sm text-amber-100">Ada duplikat lama. Ringkasan hanya menghitung plan bertanggal terbaru per kategori; jika tanggal sama, ID terbesar dipakai.</p>}
      <div className={`grid min-w-0 items-start gap-4 sm:gap-5 ${filter === "all" ? "2xl:grid-cols-2" : ""}`}>
        {filter !== "income" && group(false)}
        {filter !== "expense" && group(true)}
      </div>
    </>}

    <button type="button" aria-label="Tambah plan" disabled={disabled} onClick={() => edit()} className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-30 inline-flex h-14 items-center gap-2 rounded-full bg-teal-300 px-5 text-sm font-bold text-slate-950 shadow-lg shadow-black/40 active:scale-95 disabled:opacity-40 sm:hidden"><Plus aria-hidden="true" className="h-5 w-5" />Tambah plan</button>

    <dialog ref={dialog} onCancel={(e) => { e.preventDefault(); close(); }} onClick={(e) => { if (e.target === e.currentTarget) close(); }} aria-labelledby="summary-sheet-title" className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-700 bg-[#111c2c] p-0 text-slate-100 [color-scheme:dark] backdrop:bg-black/70 sm:inset-0 sm:m-auto sm:max-w-lg sm:rounded-3xl">
      <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-6">
        <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-600 sm:hidden" />
        <header className="mb-4 flex items-center justify-between gap-3"><h2 id="summary-sheet-title" className="text-lg font-bold">{sheet?.mode === "clone" ? "Clone plan dari bulan sebelumnya" : sheet?.mode === "delete" ? "Hapus plan?" : draft?.original ? "Ubah plan" : "Tambah plan"}</h2><button type="button" className={`${button} min-w-11 px-0`} disabled={busy} aria-label="Tutup" onClick={close}><X aria-hidden="true" className="h-5 w-5" /></button></header>
        {error && <p role="alert" className="mb-3 break-words rounded-xl bg-rose-950 p-3 text-sm text-rose-200">{error}</p>}
        {draft && <form onSubmit={save} className="grid gap-3">
          <label className="grid min-w-0 gap-1 text-sm">Tanggal plan<input required min="1900-01-01" max="9999-12-31" type="date" className={field} value={draft.date} disabled={busy} onChange={(e) => update({ date: e.target.value })} /></label>
          <label className="grid gap-1 text-sm">Kategori / Add New Custom<input required maxLength={100} type="text" className={field} value={draft.category} disabled={busy} onChange={(e) => update({ category: e.target.value })} placeholder="Contoh: Dana sekolah" /></label>
          {categoryChoices.length > 0 && <label className="grid gap-1 text-xs text-slate-300">Pakai kategori yang pernah dibuat (opsional)<select className={field} value="" disabled={busy} onChange={(e) => { if (e.target.value) update({ category: e.target.value }); }}><option value="">Pilih dari riwayat kategori</option>{categoryChoices.map((c) => <option key={keyOf(c)} value={c}>{c}</option>)}</select></label>}
          <p className="text-xs text-slate-400">Nama baru disimpan saat plan dibuat. Gaji dan Dividen tetap masuk pemasukan; kategori lain masuk pengeluaran.</p>
          {draft.original && (keyOf(draft.original.category) !== keyOf(draft.category) || monthOf(draft.original.date_plan) !== monthOf(draft.date)) && <p className="text-xs text-amber-200">Mengubah nama atau bulan plan tidak memindahkan transaksi jurnal lama. Realisasi mengikuti kategori dan bulan yang baru.</p>}
          <label className="grid gap-1 text-sm">Target (Rp)<input required type="number" min="0" step="any" inputMode="decimal" className={field} value={draft.target} disabled={busy} onChange={(e) => update({ target: e.target.value })} placeholder="0" /></label>
          <div className="grid grid-cols-2 gap-2"><button type="button" className={button} disabled={busy} onClick={close}>Batal</button><button type="submit" className={primary} disabled={busy}>{busy ? "Menyimpan…" : "Simpan plan"}</button></div>
        </form>}
        {sheet?.mode === "clone" && <div className="grid gap-3">
          <p className="text-sm text-slate-300">Tujuan: <strong className="text-slate-100">{period(month)}</strong>. Hanya kategori dan target yang disalin; transaksi tidak ikut.</p>
          <label className="grid gap-1 text-sm">Bulan sumber<select value={source} disabled={busy || !previousMonths.length} className={field} onChange={(e) => { setSource(e.target.value); setError(""); }}><option value="">Pilih bulan sumber</option>{previousMonths.map((m) => <option key={m} value={m}>{period(m)}</option>)}</select></label>
          {!previousMonths.length && <p className="text-sm text-slate-400">Belum ada bulan terdahulu yang memiliki plan.</p>}
          {source && <div className="grid gap-2 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-sm">
            <p className="font-semibold text-teal-200">{preview.copy.length} disalin · {preview.skip.length} dilewati</p>
            <p className="text-xs text-slate-400">Kategori yang sudah ada tidak ditimpa. Jika tanggal asal tidak tersedia, plan memakai hari terakhir di bulan tujuan.</p>
            {preview.copy.length > 0 && <ul aria-label="Kategori yang akan disalin" className="max-h-40 divide-y divide-slate-800 overflow-y-auto">{preview.copy.map((p) => <li key={p.id} className="flex flex-wrap justify-between gap-x-3 break-words py-2"><span className="min-w-0 break-words">{p.category}</span><span className="text-slate-300">{rupiah(amount(p.target))}</span></li>)}</ul>}
            {preview.skip.length > 0 && <p className="break-words text-xs text-slate-400">Sudah ada: {preview.skip.map((p) => p.category).join(", ")}</p>}
            {preview.duplicateCount > 0 && <p className="text-xs text-amber-200">{preview.duplicateCount} duplikat di sumber tidak disalin; plan terbaru per kategori yang dipakai.</p>}
          </div>}
          {progress && <p role="status" className="text-sm text-teal-200">{progress}</p>}
          <div className="grid grid-cols-2 gap-2"><button type="button" className={button} disabled={busy} onClick={close}>Tutup</button><button type="button" className={primary} disabled={busy || !source || !preview.copy.length} onClick={() => void clone()}>{busy ? "Memproses…" : `Salin ${preview.copy.length} plan`}</button></div>
        </div>}
        {sheet?.mode === "delete" && <><p className="break-words text-sm text-slate-300">Hapus plan <strong>{sheet.plan.category}</strong> untuk {period(monthOf(sheet.plan.date_plan))}? Transaksi jurnal tidak ikut dihapus.</p><div className="mt-4 grid grid-cols-2 gap-2"><button type="button" className={button} disabled={busy} onClick={close}>Batal</button><button type="button" className="min-h-12 rounded-xl bg-rose-400 px-3 text-sm font-bold text-slate-950 disabled:opacity-40" disabled={busy} onClick={() => void remove()}>{busy ? "Menghapus…" : "Hapus plan"}</button></div></>}
      </div>
    </dialog>
  </div>;
}