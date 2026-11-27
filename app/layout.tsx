"use client";

import "./globals.css";
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BarChart3, BookOpen, ClipboardList, LayoutDashboard, LogOut, Menu, Settings, User, Wallet, X } from "lucide-react";

type Account = { id?: number | string; name?: string; email: string; phone?: string; authority?: string };
const routes = {
  keluarga: [
    { label: "Jurnal", path: "/keluarga/form_response", icon: BookOpen },
    { label: "Ringkasan", path: "/keluarga/summary", icon: LayoutDashboard },
    { label: "Dashboard", path: "/keluarga/dashboard", icon: BarChart3 },
    { label: "Tutup Buku", path: "/keluarga/form_tutup_buku", icon: ClipboardList },
    { label: "Dream Bag", path: "/keluarga/dream_bag", icon: Settings },
  ],
  perusahaan: [
    { label: "Jurnal", path: "/perusahaan/form_response", icon: BookOpen },
    { label: "Dashboard", path: "/perusahaan/dashboard", icon: BarChart3 },
    { label: "Maintenance", path: "/perusahaan/maintenance", icon: Settings },
  ],
};
const field = "min-h-12 w-full rounded-xl border border-slate-700 bg-[#0b1321] px-3 text-base text-slate-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-teal-300";
const action = "min-h-12 rounded-xl bg-teal-300 px-4 font-semibold text-slate-950 hover:bg-teal-200 disabled:opacity-50";
const iconButton = "grid min-h-11 min-w-11 place-items-center rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800";
const blank = { name: "", email: "", phone: "", password: "", confirmation: "" };
function publicProfile(u: Account): Account {
  return { id: u.id, name: u.name, email: u.email, phone: u.phone, authority: u.authority };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const workspace = path?.startsWith("/perusahaan") ? "perusahaan" : "keluarga";
  const label = workspace === "keluarga" ? "Keluarga" : "Perusahaan";
  const items = routes[workspace];
  const [ready, setReady] = useState(false);
  const [account, setAccount] = useState<Account | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [reg, setReg] = useState(blank);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [notice, setNotice] = useState("");
  const [mode, setMode] = useState<"login" | "register">("login");
  const [sidebar, setSidebar] = useState(true);
  const [panel, setPanel] = useState<"menu" | "account" | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("currentUser");
      if (localStorage.getItem("isLoggedIn") === "true" && saved) {
        const u: Account = JSON.parse(saved);
        if (typeof u?.email === "string") {
          const profile = publicProfile(u);
          localStorage.setItem("currentUser", JSON.stringify(profile));
          setAccount(profile);
        }
      }
    } catch { /* Invalid legacy session: show sign-in. */ }
    setReady(true);
  }, []);
  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (panel && !el.open) el.showModal();
    if (!panel && el.open) el.close();
  }, [panel]);

  function finishLogin(u: Account) {
    const profile = publicProfile(u);
    localStorage.setItem("currentUser", JSON.stringify(profile));
    localStorage.setItem("isLoggedIn", "true");
    setAccount(profile);
    setPassword("");
    router.push("/keluarga/form_response");
  }
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setMessage("");
    setNotice("");
    setBusy(true);
    try {
      if (mode === "register") {
        if (!reg.name.trim() || !reg.email.trim()) throw new Error("Nama dan email wajib diisi.");
        if (reg.password !== reg.confirmation) throw new Error("Konfirmasi kata sandi tidak cocok.");
        const r = await fetch("/api/users", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: reg.name.trim(), email: reg.email.trim(), phone: reg.phone.trim(), password: reg.password, authority: "User" }) });
        if (!r.ok) throw new Error("Pendaftaran gagal. Periksa data dan coba lagi.");
        setEmail(reg.email);
        setReg(blank);
        setMode("login");
        setNotice("Akun berhasil dibuat. Silakan masuk.");
      } else {
        const login = email.trim().toLowerCase();
        if (!login || !password) throw new Error("Isi username/email dan kata sandi.");
        // Legacy API retained for UI compatibility. Replace with server-side auth before production.
        const r = await fetch("/api/users", { cache: "no-store" });
        if (!r.ok) throw new Error("Tidak dapat memeriksa akun. Coba lagi.");
        const list: unknown = await r.json();
        if (!Array.isArray(list)) throw new Error("Respons akun tidak valid.");
        const u = (list as (Account & { password?: string })[]).find((row) => {
          const mail = typeof row?.email === "string" ? row.email.toLowerCase() : "";
          return mail && (mail === login || mail.split("@")[0] === login) && row.password === password;
        });
        if (!u) throw new Error("Username/email atau kata sandi salah.");
        finishLogin(u);
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : "Terjadi kesalahan."); }
    finally { setBusy(false); }
  }
  function logout() {
    localStorage.removeItem("isLoggedIn");
    localStorage.removeItem("currentUser");
    setAccount(null);
    setPanel(null);
    setEmail("");
    setPassword("");
    router.push("/");
  }
  const isActive = (href: string) => path === href || Boolean(path?.startsWith(href + "/"));
  const links = (compact = false) => (compact ? items.slice(0, 3) : items).map(({ label: title, path: href, icon: Icon }) => (
    <Link key={href} href={href} aria-current={isActive(href) ? "page" : undefined} onClick={() => setPanel(null)} className={`${compact ? "flex min-h-12 flex-col items-center justify-center gap-1 text-[11px]" : "flex min-h-11 items-center gap-3 px-3 text-sm"} rounded-xl font-medium ${isActive(href) ? "bg-teal-300/10 text-teal-200" : "text-slate-300 hover:bg-slate-800"}`}>
      <Icon aria-hidden="true" className="h-5 w-5 shrink-0" /><span>{title}</span>
    </Link>
  ));
  const workspaceLinks = (close = false) => (
    <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950 p-1">
      {(["keluarga", "perusahaan"] as const).map((key) => (
        <Link key={key} href={routes[key][0].path} onClick={() => { if (close) setPanel(null); }} className={`flex min-h-11 items-center justify-center rounded-lg px-2 text-xs font-semibold capitalize ${key === workspace ? "bg-slate-800 text-teal-200" : "text-slate-300 hover:bg-slate-800"}`}>{key}</Link>
      ))}
    </div>
  );
  const nickname = account?.name?.trim().split(/\s+/)[0] || "Akun";

  return (
    <html lang="id" style={{ colorScheme: "dark" }}>
      <head><meta name="theme-color" content="#0b1321" /></head>
      <body className="m-0 bg-[#0b1321] font-sans text-slate-100 antialiased">
        {!ready ? <div role="status" className="grid min-h-screen place-items-center text-sm text-slate-300">Memuat SAKHI…</div> : !account ? (
          <main className="grid min-h-screen min-h-[100dvh] place-items-center px-4 py-8">
            <section className="w-full max-w-md rounded-3xl border border-slate-800 bg-[#111c2c] p-5 shadow-2xl sm:p-8">
              <div className="mb-5 grid h-12 w-12 place-items-center rounded-2xl bg-teal-300 text-slate-950"><Wallet aria-hidden="true" /></div>
              <p className="text-xs font-semibold uppercase tracking-widest text-teal-200">SAKHI · Buku Keuangan</p>
              <h1 className="mt-2 text-2xl font-bold">{mode === "login" ? "Masuk ke akun" : "Buat akun baru"}</h1>
              <p className="mb-5 mt-2 text-sm text-slate-300">Catat pemasukan, pengeluaran, dan anggaran dalam satu tempat.</p>
              {message && <p role="alert" className="mb-4 rounded-xl bg-rose-900/30 p-3 text-sm text-rose-200">{message}</p>}
              {notice && <p role="status" className="mb-4 rounded-xl bg-teal-900/40 p-3 text-sm text-teal-200">{notice}</p>}
              <form key={mode} onSubmit={submit} className="grid gap-3">
                {mode === "login" ? <>
                  <label className="grid gap-1 text-sm">Username atau email<input className={field} required autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
                  <label className="grid gap-1 text-sm">Kata sandi<input className={field} required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
                </> : ([
                  ["name", "Nama lengkap", "text", "name"], ["email", "Email", "email", "email"], ["phone", "Telepon (opsional)", "tel", "tel"], ["password", "Kata sandi", "password", "new-password"], ["confirmation", "Konfirmasi kata sandi", "password", "new-password"],
                ] as const).map(([key, title, type, auto]) => <label key={key} className="grid gap-1 text-sm">{title}<input className={field} type={type} autoComplete={auto} required={key !== "phone"} value={reg[key]} onChange={(e) => setReg((old) => ({ ...old, [key]: e.target.value }))} /></label>)}
                <button disabled={busy} className={action}>{busy ? "Memproses…" : mode === "login" ? "Masuk" : "Daftar"}</button>
                <button type="button" disabled={busy} className="min-h-11 text-sm font-semibold text-teal-200" onClick={() => { setMessage(""); setNotice(""); setReg(blank); setPassword(""); setMode(mode === "login" ? "register" : "login"); }}>{mode === "login" ? "Belum punya akun? Daftar" : "Kembali ke halaman masuk"}</button>
              </form>
            </section>
          </main>
        ) : (
          <div className="flex min-h-screen min-h-[100dvh] flex-col">
            <header className="sticky top-0 z-30 border-b border-slate-800 bg-[#0b1321]/95 pt-[env(safe-area-inset-top)] backdrop-blur-md">
              <div className="flex min-h-16 items-center gap-3 px-4 lg:px-6">
                <button type="button" className="hidden min-h-11 min-w-11 place-items-center rounded-xl border border-slate-700 bg-slate-900 hover:bg-slate-800 md:grid" aria-label={sidebar ? "Sembunyikan navigasi" : "Tampilkan navigasi"} aria-expanded={sidebar} onClick={() => setSidebar(!sidebar)}><Menu aria-hidden="true" className="h-5 w-5" /></button>
                <Link href={routes[workspace][0].path} className="flex min-w-0 items-center gap-2.5">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-300 text-slate-950"><Wallet aria-hidden="true" className="h-5 w-5" /></span>
                  <span className="min-w-0"><span className="block truncate font-bold tracking-wide">SAKHI</span><span className="block truncate text-xs text-slate-400">Keuangan {label}</span></span>
                </Link>
                <div className="ml-auto flex items-center gap-3">
                  <div className="hidden sm:block">{workspaceLinks()}</div>
                  <button type="button" className={`${iconButton} shrink-0`} aria-label={`Buka profil ${nickname}`} aria-haspopup="dialog" onClick={() => setPanel("account")}><User aria-hidden="true" className="h-5 w-5 text-teal-200" /></button>
                </div>
              </div>
            </header>
            <div className="flex flex-1 items-stretch">
              {sidebar && <aside className="hidden w-56 shrink-0 border-r border-slate-800 bg-[#101a29] p-3 md:block"><nav aria-label={`Navigasi ${label}`} className="sticky top-[calc(5rem+env(safe-area-inset-top))] grid gap-1"><p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</p>{links()}</nav></aside>}
              <div className="flex min-w-0 flex-1 flex-col">
                <main id="main-content" className="min-w-0 flex-1 p-3 sm:p-5 lg:p-7">{children}</main>
                <footer className="flex flex-wrap justify-between gap-2 border-t border-slate-800 px-4 py-4 text-xs text-slate-400 md:px-7"><span>SAKHI · Buku Keuangan</span><span>Ruang kerja {label} · IDR</span></footer>
              </div>
            </div>
            <nav aria-label="Navigasi cepat" className="sticky bottom-0 z-30 grid grid-cols-4 gap-1 border-t border-slate-800 bg-[#0b1321]/95 px-2 pt-1.5 pb-[calc(.375rem+env(safe-area-inset-bottom))] backdrop-blur-md md:hidden">
              {links(true)}<button type="button" aria-haspopup="dialog" onClick={() => setPanel("menu")} className="flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl text-[11px] text-slate-300"><Menu aria-hidden="true" className="h-5 w-5" />Menu</button>
            </nav>
            <dialog ref={dialog} onCancel={() => setPanel(null)} onClose={() => setPanel(null)} onClick={(e) => { if (e.target === e.currentTarget) setPanel(null); }} aria-labelledby="shell-panel-title" className="fixed inset-x-0 bottom-0 top-auto m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-3xl border border-slate-700 bg-[#111c2c] p-0 text-slate-100 backdrop:bg-black/70 sm:inset-0 sm:m-auto sm:max-w-sm sm:rounded-3xl">
              <div className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))]">
                <div className="mb-4 flex items-center justify-between gap-3"><h2 id="shell-panel-title" className="font-bold">{panel === "menu" ? "Menu & ruang kerja" : "Profil akun"}</h2><button type="button" className={iconButton} aria-label="Tutup" onClick={() => setPanel(null)}><X aria-hidden="true" className="h-5 w-5" /></button></div>
                {panel === "menu" ? <><div className="mb-3">{workspaceLinks(true)}</div><nav aria-label="Semua menu" className="grid gap-1">{links()}</nav></> : <>
                  <dl className="grid gap-3 break-words text-sm">{[["Nama", account.name || "Akun"], ["Email", account.email], ["Telepon", account.phone || "Tidak diisi"], ["Peran", account.authority || "User"], ["ID", account.id ?? "Tidak tersedia"]].map(([title, value]) => <div key={title}><dt className="text-xs text-slate-400">{title}</dt><dd>{value}</dd></div>)}</dl>
                  <button type="button" onClick={logout} className="mt-5 flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-rose-900/30 text-sm font-semibold text-rose-200"><LogOut aria-hidden="true" className="h-4 w-4" />Keluar</button>
                </>}
              </div>
            </dialog>
          </div>
        )}
      </body>
    </html>
  );
}
