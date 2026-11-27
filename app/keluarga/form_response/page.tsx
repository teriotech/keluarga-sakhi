"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { ArrowDownLeft, ArrowUpRight, ChevronLeft, ChevronRight, Eye, EyeOff, Pencil, Plus, RefreshCw, Search, Trash2, Wallet, X } from "lucide-react";

type Entry = { id: number; tanggal: string; jumlah: number | string; kategori: string; keterangan?: string | null };
type Plan = { id: number; date_plan: string; category: string; target: number | string | null };
type Kind = "semua" | "masuk" | "keluar";
type Draft = { original?: Entry; date: string; amount: string; category: string; note: string };
type DialogState = { type: "form"; draft: Draft } | { type: "delete"; entry: Entry };
const FORM_URL = "/api/keluarga_form";
const MASTER_URL = "/api/keluarga_master";
const PAGE_SIZE = 20;
const panel = "min-w-0 rounded-2xl border border-slate-800 bg-[#111c2c]";
const input = "min-h-12 min-w-0 w-full rounded-xl border border-slate-700 bg-[#0b1321] px-3 text-base text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300";
const neutral = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-3 text-sm font-medium hover:bg-slate-800 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300";
const primary = "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-teal-300 px-4 text-sm font-bold text-slate-950 hover:bg-teal-200 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-200";
const rpFormat = new Intl.NumberFormat("id-ID", { style: "currency", currency: "IDR", maximumFractionDigits: 2 });
const monthFormat = new Intl.DateTimeFormat("id-ID", { month: "long" });
const dateFormat = new Intl.DateTimeFormat("id-ID", { day: "numeric", month: "short", year: "numeric" });
const months = Array.from({ length: 12 }, (_, i) => monthFormat.format(new Date(2024, i, 1)));
const kinds = [{ key: "semua", label: "Semua" }, { key: "masuk", label: "Pemasukan" }, { key: "keluar", label: "Pengeluaran" }] as const;
const num = (x: number | string | null) => Number.isFinite(Number(x)) ? Number(x) : 0;
const monthOf = (d: string) => d.slice(0, 7);
const categoryKey = (s: string) => s.trim().toLowerCase();
const isIncome = (s: string) => ["gaji", "dividen"].includes(categoryKey(s));
function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function showDate(value: string) {
  const date = new Date(value.slice(0, 10) + "T12:00:00");
  return Number.isNaN(date.getTime()) ? value : dateFormat.format(date);
}
function plansFor(rows: Plan[], month: string) {
  const plans = new Map<string, Plan>();
  for (const plan of rows) {
    if (monthOf(plan.date_plan) !== month || !categoryKey(plan.category)) continue;
    const key = categoryKey(plan.category);
    const current = plans.get(key);
    if (!current || plan.date_plan > current.date_plan || (plan.date_plan === current.date_plan && plan.id > current.id)) plans.set(key, plan);
  }
  return plans;
}
async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: "no-store", ...init });
  const payload = await response.json().catch(() => null);
  if (!response.ok || payload?.success !== true) throw new Error("Permintaan gagal. Periksa koneksi dan coba lagi.");
  return payload.data as T;
}

export default function KeluargaFormPage() {
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const [month, setMonth] = useState(() => monthOf(today()));
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [planLoading, setPlanLoading] = useState(true);
  const [journalError, setJournalError] = useState("");
  const [planError, setPlanError] = useState("");
  const [kind, setKind] = useState<Kind>("semua");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("");
  const [sort, setSort] = useState("baru");
  const [page, setPage] = useState(1);
  const [masked, setMasked] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [dialogError, setDialogError] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const mutation = useRef(false);
  const modal = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setLoading(true);
    setPlanLoading(true);
    setJournalError("");
    setPlanError("");
    request<Entry[]>(FORM_URL, { signal }).then((result) => {
      if (!Array.isArray(result)) throw new Error("Invalid journal");
      if (!signal.aborted) setRows(result);
    }).catch(() => { if (!signal.aborted) setJournalError("Jurnal tidak berhasil dimuat."); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    request<Plan[]>(MASTER_URL, { signal }).then((result) => {
      if (!Array.isArray(result)) throw new Error("Invalid master plan");
      if (!signal.aborted) setPlans(result);
    }).catch(() => { if (!signal.aborted) setPlanError("Master Plan tidak berhasil dimuat."); })
      .finally(() => { if (!signal.aborted) setPlanLoading(false); });
    return () => controller.abort();
  }, [refresh]);

  useEffect(() => {
    const el = modal.current;
    if (!el) return;
    if (dialog && !el.open) el.showModal();
    if (!dialog && el.open) el.close();
  }, [dialog]);

  const monthRows = useMemo(() => (rows ?? []).filter((row) => monthOf(row.tanggal) === month), [rows, month]);
  const totals = useMemo(() => monthRows.reduce((out, row) => {
    const k = isIncome(row.kategori) ? "income" : "expense";
    out[k] += num(row.jumlah);
    if (k === "expense") {
      const key = categoryKey(row.kategori);
      out.byCategory.set(key, (out.byCategory.get(key) ?? 0) + num(row.jumlah));
    }
    return out;
  }, { income: 0, expense: 0, byCategory: new Map<string, number>() }), [monthRows]);
  const balance = totals.income - totals.expense;
  const monthPlans = useMemo(() => plansFor(plans ?? [], month), [plans, month]);
  const budget = useMemo(() => {
    const items = Array.from(monthPlans.entries()).filter(([, p]) => !isIncome(p.category) && num(p.target) > 0);
    return items.reduce((out, [key, p]) => ({ target: out.target + num(p.target), actual: out.actual + (totals.byCategory.get(key) ?? 0), exceeded: out.exceeded + Number((totals.byCategory.get(key) ?? 0) > num(p.target)) }), { target: 0, actual: 0, exceeded: 0 });
  }, [monthPlans, totals]);
  const budgetPercent = budget.target > 0 ? Math.round(budget.actual / budget.target * 100) : 0;
  const kindRows = useMemo(() => monthRows.filter((r) => kind === "semua" || (kind === "masuk" ? isIncome(r.kategori) : !isIncome(r.kategori))), [monthRows, kind]);
  const categories = useMemo(() => Array.from(new Map(kindRows.map((r) => [categoryKey(r.kategori), r.kategori])).entries()).sort((a, b) => a[1].localeCompare(b[1], "id")), [kindRows]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return kindRows.filter((r) => (!category || categoryKey(r.kategori) === category) && (!q || `${r.kategori} ${r.keterangan ?? ""}`.toLowerCase().includes(q)))
      .sort((a, b) => {
        const byDate = b.tanggal.localeCompare(a.tanggal) || b.id - a.id;
        if (sort === "lama") return -byDate;
        if (sort === "besar") return Math.abs(num(b.jumlah)) - Math.abs(num(a.jumlah)) || byDate;
        if (sort === "kecil") return Math.abs(num(a.jumlah)) - Math.abs(num(b.jumlah)) || byDate;
        return byDate;
      });
  }, [kindRows, query, category, sort]);
  const totalsVisible = useMemo(() => visible.reduce((out, r) => {
    out[isIncome(r.kategori) ? "income" : "expense"] += num(r.jumlah);
    return out;
  }, { income: 0, expense: 0 }), [visible]);
  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const start = (current - 1) * PAGE_SIZE;
  const pageRows = visible.slice(start, start + PAGE_SIZE);
  const pickYear = Number(month.slice(0, 4));
  const pickMonth = Number(month.slice(5, 7));
  const years = useMemo(() => {
    const year = new Date().getFullYear();
    const values = new Set([pickYear, ...Array.from({ length: 21 }, (_, i) => year + 5 - i)]);
    for (const date of [...(rows ?? []).map((r) => r.tanggal), ...(plans ?? []).map((r) => r.date_plan)]) {
      const y = Number(date.slice(0, 4));
      if (y >= 1900 && y <= 9999) values.add(y);
    }
    return Array.from(values).sort((a, b) => b - a);
  }, [rows, plans, pickYear]);

  const draft = dialog?.type === "form" ? dialog.draft : null;
  const draftMonth = draft ? monthOf(draft.date) : "";
  const draftPlans = useMemo(() => plansFor(plans ?? [], draftMonth), [plans, draftMonth]);
  const draftOptions = Array.from(draftPlans.values()).map((p) => p.category).sort((a, b) => a.localeCompare(b, "id"));
  const original = draft?.original;
  const allowOriginal = original && monthOf(original.tanggal) === draftMonth;
  if (allowOriginal && !draftOptions.includes(original.kategori)) draftOptions.unshift(original.kategori);
  const draftCategory = draft && draftOptions.includes(draft.category) ? draft.category : "";
  const draftPlan = draftPlans.get(categoryKey(draftCategory));
  const draftTarget = draftPlan ? num(draftPlan.target) : 0;
  const actualOthers = useMemo(() => {
    if (!draftCategory) return 0;
    return (rows ?? []).reduce((sum, r) => sum + (r.id !== original?.id && monthOf(r.tanggal) === draftMonth && categoryKey(r.kategori) === categoryKey(draftCategory) ? num(r.jumlah) : 0), 0);
  }, [rows, original?.id, draftMonth, draftCategory]);
  const projected = actualOthers + num(draft?.amount ?? "");
  const money = (x: number) => masked ? "••••••" : rpFormat.format(x);

  function changeMonth(value: string) { setMonth(value); setCategory(""); setPage(1); }
  function shiftMonth(offset: number) {
    const index = pickYear * 12 + pickMonth - 1 + offset;
    const y = Math.floor(index / 12);
    changeMonth(`${y}-${String(index % 12 + 1).padStart(2, "0")}`);
  }
  function closeDialog() { if (!mutation.current) { setDialog(null); setDialogError(""); } }
  function showForm(row?: Entry) {
    setDialogError("");
    const now = today();
    const date = row?.tanggal.slice(0, 10) ?? (monthOf(now) === month ? now : `${month}-01`);
    setDialog({ type: "form", draft: { original: row, date, amount: row ? String(row.jumlah) : "", category: row?.kategori ?? "", note: row?.keterangan ?? "" } });
  }
  function updateDraft(patch: Partial<Draft>) { setDialog((old) => old?.type === "form" ? { ...old, draft: { ...old.draft, ...patch } } : old); }
  async function mutate(e?: FormEvent<HTMLFormElement>) {
    e?.preventDefault();
    if (!dialog || mutation.current) return;
    setNotice("");
    setDialogError("");
    if (dialog.type === "form" && (!draft?.date || !draftCategory || !draft.amount.trim() || !Number.isFinite(Number(draft.amount)))) {
      setDialogError("Isi tanggal, kategori, dan nominal yang valid.");
      return;
    }
    mutation.current = true;
    setSaving(true);
    try {
      if (dialog.type === "delete") {
        await request<Entry>(`${FORM_URL}?id=${encodeURIComponent(dialog.entry.id)}`, { method: "DELETE" });
        setRows((old) => (old ?? []).filter((r) => r.id !== dialog.entry.id));
        setNotice("Transaksi dihapus.");
      } else {
        const d = dialog.draft;
        const saved = await request<Entry>(FORM_URL, { method: d.original ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(d.original ? { id: d.original.id } : {}), tanggal: d.date, jumlah: Number(d.amount), kategori: draftCategory, keterangan: d.note.trim() }) });
        setRows((old) => [saved, ...(old ?? []).filter((r) => r.id !== saved.id)]);
        changeMonth(monthOf(saved.tanggal));
        setKind(isIncome(saved.kategori) ? "masuk" : "keluar");
        setQuery("");
        setSort("baru");
        setNotice(d.original ? "Transaksi diperbarui." : "Transaksi ditambahkan.");
      }
      setDialog(null);
    } catch (error) { setDialogError(error instanceof Error ? error.message : "Aksi tidak dapat diselesaikan."); }
    finally { mutation.current = false; setSaving(false); }
  }
  function transactionActions(r: Entry) {
    return <div className="flex shrink-0 gap-1"><button type="button" title="Ubah" aria-label={`Ubah ${r.kategori}, ${showDate(r.tanggal)}`} disabled={loading} onClick={() => showForm(r)} className={`${neutral} min-w-11 px-0`}><Pencil aria-hidden="true" className="h-4 w-4" /></button><button type="button" title="Hapus" aria-label={`Hapus ${r.kategori}, ${showDate(r.tanggal)}`} disabled={loading} onClick={() => { setDialogError(""); setDialog({ type: "delete", entry: r }); }} className={`${neutral} min-w-11 px-0 text-rose-300`}><Trash2 aria-hidden="true" className="h-4 w-4" /></button></div>;
  }
  const rowAmount = (r: Entry) => {
    const signed = (isIncome(r.kategori) ? 1 : -1) * num(r.jumlah);
    return <span className={`break-words font-bold tabular-nums ${signed >= 0 ? "text-emerald-300" : "text-rose-300"}`}>{!masked && signed !== 0 ? (signed > 0 ? "+" : "−") : ""}{money(Math.abs(signed))}</span>;
  };
  const displayPeriod = `${months[pickMonth - 1]} ${pickYear}`;

  return (
    <div className="grid w-full min-w-0 gap-4 pb-24 sm:gap-5 sm:pb-0">
      <section aria-labelledby="journal-title" className="rounded-3xl border border-slate-800 bg-gradient-to-br from-[#162a3d] to-[#111c2c] p-4 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0"><p className="text-xs font-semibold uppercase tracking-widest text-teal-200">Keuangan keluarga</p><h1 id="journal-title" className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">Jurnal transaksi</h1><p className="mt-1 text-sm text-slate-300">Pantau arus kas dan anggaran dari catatan keluarga.</p></div>
          <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end lg:justify-end">
            <div className="grid w-full min-w-0 grid-cols-[auto_minmax(0,1.3fr)_minmax(0,1fr)_auto] items-end gap-1.5 sm:w-[24rem] sm:gap-2" role="group" aria-label="Periode jurnal">
              <button type="button" aria-label="Bulan sebelumnya" disabled={pickYear === 1900 && pickMonth === 1} className={`${neutral} min-h-12 min-w-11 px-0`} onClick={() => shiftMonth(-1)}><ChevronLeft aria-hidden="true" className="h-5 w-5" /></button>
              <label className="grid min-w-0 gap-1 text-xs text-slate-300">Bulan<select className={input} value={pickMonth} onChange={(e) => changeMonth(`${pickYear}-${String(e.target.value).padStart(2, "0")}`)}>{months.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}</select></label>
              <label className="grid min-w-0 gap-1 text-xs text-slate-300">Tahun<select className={input} value={pickYear} onChange={(e) => changeMonth(`${e.target.value}-${String(pickMonth).padStart(2, "0")}`)}>{years.map((y) => <option key={y}>{y}</option>)}</select></label>
              <button type="button" aria-label="Bulan berikutnya" disabled={pickYear === 9999 && pickMonth === 12} className={`${neutral} min-h-12 min-w-11 px-0`} onClick={() => shiftMonth(1)}><ChevronRight aria-hidden="true" className="h-5 w-5" /></button>
            </div>
            <button type="button" className={`${primary} hidden sm:inline-flex`} disabled={loading || rows === null} onClick={() => showForm()}><Plus aria-hidden="true" className="h-5 w-5" />Catat transaksi</button>
          </div>
        </div>
      </section>

      {(journalError || planError) && <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-800 bg-amber-950/30 p-3 text-sm text-amber-100"><p>{journalError} {planError} {journalError && rows !== null ? "Jurnal yang tampil adalah data terakhir." : ""}</p><button type="button" className={neutral} onClick={() => setRefresh((v) => v + 1)}><RefreshCw aria-hidden="true" className="h-4 w-4" />Coba lagi</button></div>}
      <p role="status" className={notice ? "rounded-xl border border-teal-900 bg-teal-950/60 p-3 text-sm text-teal-100" : "sr-only"}>{notice}</p>
      {rows === null ? (loading && <p role="status" className={`${panel} p-6 text-sm text-slate-300`}>Memuat transaksi…</p>) : <div className="grid min-w-0 items-start gap-4 sm:gap-5 xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
        <aside aria-label="Ringkasan periode" className="grid min-w-0 gap-4 sm:gap-5 xl:sticky xl:top-4 xl:col-start-2 xl:row-start-1">
          <section aria-labelledby="overview-title" className="grid min-w-0 gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2"><h2 id="overview-title" className="text-lg font-bold">Ringkasan {displayPeriod}</h2><button type="button" aria-pressed={masked} className={neutral} onClick={() => setMasked(!masked)}>{masked ? <EyeOff aria-hidden="true" className="h-4 w-4" /> : <Eye aria-hidden="true" className="h-4 w-4" />} {masked ? "Tampilkan nominal" : "Sembunyikan nominal"}</button></div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-3 xl:grid-cols-1">
              {[
                { title: "Selisih bulan ini", value: balance, icon: Wallet, tone: balance < 0 ? "text-rose-300" : "text-teal-200", note: "Pemasukan dikurangi pengeluaran, bukan saldo rekening", span: "col-span-2 sm:col-span-1", size: "text-2xl" },
                { title: "Pemasukan", value: totals.income, icon: ArrowDownLeft, tone: "text-emerald-300", note: "Gaji dan dividen", span: "", size: "text-base sm:text-xl" },
                { title: "Pengeluaran", value: totals.expense, icon: ArrowUpRight, tone: "text-rose-300", note: "Kategori selain gaji dan dividen", span: "", size: "text-base sm:text-xl" },
              ].map(({ title, value, icon: Icon, tone, note, span, size }) => <article key={title} className={`${panel} ${span} p-3 sm:p-4`}><p className="flex items-center gap-2 text-sm text-slate-300"><Icon aria-hidden="true" className={`h-4 w-4 shrink-0 ${tone}`} />{title}</p><p className={`my-1 break-words font-bold tabular-nums ${size} ${tone}`}>{money(value)}</p><p className="text-xs text-slate-400">{note}</p></article>)}
            </div>
          </section>

          <section aria-labelledby="budget-title" className={`${panel} p-4 sm:p-5`}>
            <div className="flex flex-wrap justify-between gap-2"><h2 id="budget-title" className="font-bold">Pemakaian anggaran</h2><Link href="/keluarga/maintenance" className="inline-flex min-h-11 items-center text-sm font-medium text-teal-200 underline-offset-4 hover:underline">Buka Master Plan</Link></div>
            {planError ? <p className="text-sm text-slate-300">Ringkasan anggaran tidak ditampilkan sampai Master Plan berhasil dimuat.</p> : planLoading ? <p role="status" className="text-sm text-slate-300">Memuat anggaran…</p> : budget.target <= 0 ? <p className="text-sm text-slate-300">Belum ada target pengeluaran untuk {displayPeriod}.</p> : <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><p className="min-w-0 break-words text-slate-300">{money(budget.actual)} terpakai dari {money(budget.target)}</p>{!masked && <span className={budgetPercent > 100 ? "text-rose-300" : "text-teal-200"}>{budgetPercent}%</span>}</div>
              {!masked && <progress aria-label="Persentase anggaran terpakai" value={Math.min(100, Math.max(0, budgetPercent))} max={100} className={`mt-2 h-2 w-full ${budgetPercent > 100 ? "accent-rose-400" : "accent-teal-300"}`} />}
              <p className="mt-2 text-xs text-slate-400">Hanya kategori pengeluaran dengan target lebih dari nol. {budget.exceeded > 0 && `${budget.exceeded} kategori melampaui target.`}</p>
            </>}
          </section>
        </aside>

        <section aria-labelledby="entries-title" className={`${panel} overflow-hidden xl:col-start-1 xl:row-start-1`}>
          <div className="grid gap-3 p-3 sm:p-5">
            <h2 id="entries-title" className="text-lg font-bold">Riwayat transaksi</h2>
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-950 p-1 sm:max-w-md" role="group" aria-label="Jenis transaksi">{kinds.map(({ key, label }) => <button key={key} type="button" aria-pressed={key === kind} onClick={() => { setKind(key); setCategory(""); setPage(1); }} className={`min-h-11 rounded-lg px-1 text-xs font-semibold sm:text-sm ${key === kind ? "bg-slate-800 text-teal-200" : "text-slate-300 hover:bg-slate-900"}`}>{label}</button>)}</div>
            <div className="grid grid-cols-2 gap-2 lg:grid-cols-[minmax(0,1fr)_12rem_12rem]">
              <label className="relative col-span-2 min-w-0 lg:col-span-1"><span className="sr-only">Cari kategori atau memo</span><Search aria-hidden="true" className="pointer-events-none absolute left-3 top-4 h-4 w-4 text-slate-400" /><input className={`${input} pl-9`} type="search" placeholder="Cari kategori atau memo" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} /></label>
              <label className="min-w-0"><span className="sr-only">Filter kategori</span><select className={input} value={category} onChange={(e) => { setCategory(e.target.value); setPage(1); }}><option value="">Semua kategori</option>{categories.map(([key, title]) => <option key={key} value={key}>{title}</option>)}</select></label>
              <label className="min-w-0"><span className="sr-only">Urutkan transaksi</span><select className={input} value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}><option value="baru">Terbaru</option><option value="lama">Terlama</option><option value="besar">Nominal terbesar</option><option value="kecil">Nominal terkecil</option></select></label>
            </div>
            <div className="flex flex-wrap justify-between gap-2 text-xs text-slate-300"><p>{visible.length} transaksi sesuai filter</p><p className="break-words">{kind !== "keluar" && <>Masuk: {money(totalsVisible.income)}</>}{kind === "semua" && " · "}{kind !== "masuk" && <>Keluar: {money(totalsVisible.expense)}</>}</p></div>
          </div>
          {pageRows.length ? <>
            <ul className="divide-y divide-slate-800 border-t border-slate-800 lg:hidden">{pageRows.map((r) => <li key={r.id} className="grid gap-2 px-3 py-3 sm:px-5">
              <div className="flex items-start gap-2.5"><span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${isIncome(r.kategori) ? "bg-emerald-950 text-emerald-300" : "bg-rose-950 text-rose-300"}`}>{isIncome(r.kategori) ? <ArrowDownLeft aria-hidden="true" className="h-4 w-4" /> : <ArrowUpRight aria-hidden="true" className="h-4 w-4" />}</span><div className="min-w-0 flex-1"><p className="break-words text-sm font-semibold">{r.kategori}</p><p className="text-xs text-slate-400">{showDate(r.tanggal)}</p></div><div className="max-w-[46%] min-w-0 text-right text-sm">{rowAmount(r)}</div></div>
              <div className="flex items-center justify-between gap-2"><p className="min-w-0 whitespace-pre-wrap break-words text-sm text-slate-300">{r.keterangan || "Tanpa memo"}</p>{transactionActions(r)}</div>
            </li>)}</ul>
            <div className="hidden overflow-x-auto lg:block"><table className="w-full table-fixed border-collapse border-t border-slate-800 text-left text-sm"><caption className="sr-only">Transaksi sesuai filter</caption><thead className="bg-slate-950/60 text-xs text-slate-300"><tr><th scope="col" className="w-32 p-3">Tanggal</th><th scope="col" className="w-40 p-3">Kategori</th><th scope="col" className="p-3">Memo</th><th scope="col" className="w-44 p-3 text-right">Nominal</th><th scope="col" className="w-28 p-3"><span className="sr-only">Aksi</span></th></tr></thead><tbody className="divide-y divide-slate-800">{pageRows.map((r) => <tr key={r.id} className="hover:bg-slate-800/40"><td className="p-3 text-slate-300">{showDate(r.tanggal)}</td><td className="break-words p-3 font-medium">{r.kategori}</td><td className="whitespace-pre-wrap break-words p-3 text-slate-300">{r.keterangan || "Tanpa memo"}</td><td className="break-words p-3 text-right">{rowAmount(r)}</td><td className="p-2"><div className="flex justify-end">{transactionActions(r)}</div></td></tr>)}</tbody></table></div>
            {pages > 1 && <div className="flex items-center justify-between gap-2 border-t border-slate-800 p-3 text-xs text-slate-300 sm:px-5"><span>{start + 1}–{start + pageRows.length} dari {visible.length}</span><div className="flex items-center gap-1.5"><button type="button" aria-label="Halaman sebelumnya" disabled={current === 1} className={`${neutral} min-w-11 px-0`} onClick={() => setPage(current - 1)}><ChevronLeft aria-hidden="true" className="h-4 w-4" /></button><span>{current}/{pages}</span><button type="button" aria-label="Halaman berikutnya" disabled={current >= pages} className={`${neutral} min-w-11 px-0`} onClick={() => setPage(current + 1)}><ChevronRight aria-hidden="true" className="h-4 w-4" /></button></div></div>}
          </> : <div className="border-t border-slate-800 p-6 text-center"><p className="font-semibold">{monthRows.length ? "Tidak ada hasil untuk filter ini" : "Belum ada transaksi pada periode ini"}</p><p className="mt-1 text-sm text-slate-400">{monthRows.length ? "Ubah kata kunci, kategori, atau jenis transaksi." : "Catat transaksi baru atau pilih bulan lain."}</p>{monthRows.length > 0 && <button type="button" className={`${neutral} mt-3`} onClick={() => { setQuery(""); setKind("semua"); setCategory(""); setPage(1); }}>Reset filter</button>}</div>}
        </section>
      </div>}

      {rows !== null && <button type="button" aria-label="Catat transaksi" disabled={loading} onClick={() => showForm()} className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-30 inline-flex h-14 items-center gap-2 rounded-full bg-teal-300 px-5 text-sm font-bold text-slate-950 shadow-lg shadow-black/40 active:scale-95 disabled:opacity-40 sm:hidden"><Plus aria-hidden="true" className="h-5 w-5" />Catat</button>}

      <dialog ref={modal} aria-labelledby="journal-dialog-title" onCancel={(e) => { e.preventDefault(); closeDialog(); }} onClick={(e) => { if (e.target === e.currentTarget) closeDialog(); }} onClose={() => setDialog(null)} className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[90dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-3xl border border-slate-700 bg-[#111c2c] p-0 text-slate-100 [color-scheme:dark] backdrop:bg-black/70 sm:inset-0 sm:m-auto sm:max-w-lg sm:rounded-3xl">
        <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:p-6">
          <div aria-hidden="true" className="mx-auto mb-3 h-1 w-10 rounded-full bg-slate-600 sm:hidden" />
          <header className="mb-4 flex items-center justify-between gap-2"><h2 id="journal-dialog-title" className="text-lg font-bold">{dialog?.type === "delete" ? "Hapus transaksi?" : original ? "Ubah transaksi" : "Catat transaksi"}</h2><button type="button" aria-label="Tutup" disabled={saving} onClick={closeDialog} className={`${neutral} min-w-11 px-0`}><X aria-hidden="true" className="h-5 w-5" /></button></header>
          {dialogError && <p role="alert" className="mb-3 rounded-xl bg-rose-950 p-3 text-sm text-rose-200">{dialogError}</p>}
          {dialog?.type === "delete" && <><p className="break-words text-sm text-slate-300">{dialog.entry.kategori} · {showDate(dialog.entry.tanggal)} · {money(num(dialog.entry.jumlah))}. Transaksi yang dihapus tidak dapat dikembalikan dari halaman ini.</p><div className="mt-4 grid grid-cols-2 gap-2"><button type="button" disabled={saving} onClick={closeDialog} className={neutral}>Batal</button><button type="button" disabled={saving} onClick={() => void mutate()} className="min-h-12 rounded-xl bg-rose-400 px-3 text-sm font-bold text-slate-950 disabled:opacity-40">{saving ? "Menghapus…" : "Ya, hapus"}</button></div></>}
          {draft && <form onSubmit={mutate} className="grid gap-3">
            <label className="grid min-w-0 gap-1 text-sm">Tanggal transaksi<input type="date" min="1900-01-01" max="9999-12-31" className={input} required value={draft.date} onChange={(e) => updateDraft({ date: e.target.value, category: monthOf(e.target.value) === draftMonth ? draft.category : "" })} disabled={saving} /></label>
            <label className="grid gap-1 text-sm">Kategori<select required className={input} value={draftCategory} onChange={(e) => updateDraft({ category: e.target.value })} disabled={saving || !draftOptions.length}><option value="">{planLoading ? "Memuat kategori…" : "Pilih kategori"}</option>{draftOptions.map((option) => <option key={option} value={option}>{option}</option>)}</select></label>
            {draft.date && !draftOptions.length && !planLoading && <p className="text-sm text-slate-300">{planError ? "Kategori gagal dimuat. Tutup form dan pilih Coba lagi." : <>Belum ada kategori untuk bulan ini. <Link className="text-teal-200 underline" href="/keluarga/maintenance">Buka Master Plan</Link>.</>}</p>}
            <label className="grid gap-1 text-sm">Nominal (Rp)<input type="number" inputMode="decimal" step="any" required className={input} value={draft.amount} onChange={(e) => updateDraft({ amount: e.target.value })} placeholder="0" disabled={saving} /></label>
            {draftPlan && <div className="grid gap-1 rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300"><p>{isIncome(draftCategory) ? "Target pemasukan" : "Anggaran kategori"}: {money(draftTarget)}</p><p>Proyeksi setelah disimpan: {money(projected)}</p><p>{isIncome(draftCategory) ? (projected >= draftTarget ? "Target tercapai" : `Selisih ke target: ${money(draftTarget - projected)}`) : `Sisa anggaran: ${money(draftTarget - projected)}`}</p></div>}
            <label className="grid gap-1 text-sm">Memo (opsional)<textarea rows={2} className={`${input} py-2`} value={draft.note} onChange={(e) => updateDraft({ note: e.target.value })} placeholder="Contoh: Belanja mingguan" disabled={saving} /></label>
            <div className="mt-1 grid grid-cols-2 gap-2"><button type="button" disabled={saving} className={neutral} onClick={closeDialog}>Batal</button><button type="submit" className={primary} disabled={saving || !draftCategory || (Boolean(planError) && draftCategory !== (allowOriginal ? original.kategori : ""))}>{saving ? "Menyimpan…" : "Simpan transaksi"}</button></div>
          </form>}
        </div>
      </dialog>
    </div>
  );
}