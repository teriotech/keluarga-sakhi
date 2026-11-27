import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/app/lib/supabase";

const MAX = 999_999_999_999;
const SIZE = 20;
const UUID = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const goalCols = "id,category,target_rupiah,created_at";
const depositCols = "id,dream_id,deposit_date,amount_rupiah,location,note,created_at";
class ApiError extends Error { constructor(public status: number, message: string) { super(message); } }
const json = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });

function session(request: Request) {
  const url = new URL(request.url);
  const localHosts = new Set(["localhost", "127.0.0.1", "[::1]"]);
  // Bind Next.js to 127.0.0.1; URL checks are not a network boundary.
  if (process.env.NODE_ENV !== "development" || !localHosts.has(url.hostname)) {
    throw new ApiError(403, "Dream List tanpa kode hanya tersedia di server development lokal.");
  }
  const site = request.headers.get("sec-fetch-site");
  const origin = request.headers.get("origin");
  if ((site && site !== "same-origin" && site !== "none") || (origin && origin !== url.origin)) {
    throw new ApiError(403, "Permintaan lintas origin tidak diizinkan.");
  }
  if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_SECRET_KEY) {
    throw new ApiError(503, "NEXT_PUBLIC_SUPABASE_URL dan NEXT_PUBLIC_SUPABASE_SECRET_KEY belum dikonfigurasi di .env.");
  }
  return createServerSupabaseClient();
}
function uuid(value: unknown) {
  if (typeof value !== "string" || !UUID.test(value)) throw new ApiError(400, "ID tidak valid.");
  return value;
}
function text(value: unknown, label: string, max: number, required = true) {
  if (!required && (value === undefined || value === null)) return "";
  if (typeof value !== "string" || value.trim().length > max || (required && !value.trim())) throw new ApiError(400, `${label} ${required ? "wajib diisi, " : ""}maksimal ${max} karakter.`);
  return value.trim();
}
function rupiah(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > MAX) throw new ApiError(400, "Nominal harus berupa Rupiah bulat, minimal Rp1 dan maksimal Rp999.999.999.999.");
  return value;
}
function date(value: unknown) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value < "1900-01-01") throw new ApiError(400, "Tanggal setoran tidak valid.");
  const d = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw new ApiError(400, "Tanggal setoran tidak valid.");
  return value;
}
function mapError(error: unknown) {
  if (error instanceof ApiError) return json({ success: false, error: error.message }, error.status);
  const code = error && typeof error === "object" && "code" in error ? error.code : null;
  if (code === "23505") return json({ success: false, error: "Kategori tersebut sudah ada." }, 409);
  if (code === "23503") return json({ success: false, error: "Kategori tidak ditemukan." }, 404);
  if (code === "42501") return json({ success: false, error: "Tidak memiliki akses ke data ini." }, 403);
  console.error("Dream List API error", code ?? "unclassified");
  return json({ success: false, error: "Dream List gagal memproses permintaan. Periksa konfigurasi dan coba lagi." }, 500);
}
async function bodyOf(request: Request): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") throw new ApiError(415, "Gunakan application/json.");
  const data: unknown = await request.json().catch(() => null);
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new ApiError(400, "Isi permintaan tidak valid.");
  return data as Record<string, unknown>;
}
function sameOrigin(request: Request) {
  if (request.headers.get("sec-fetch-site") === "cross-site") throw new ApiError(403, "Permintaan lintas situs tidak diizinkan.");
}

async function readDream(request: Request) {
  try {
    const db = session(request);
    const params = new URL(request.url).searchParams;
    const page = Number(params.get("page") ?? "1");
    if (!Number.isInteger(page) || page < 1 || page > 10000) throw new ApiError(400, "Nomor halaman tidak valid.");
    const start = (page - 1) * SIZE;
    const dream = params.get("dreamId");
    if (dream !== null) {
      const dreamId = uuid(dream);
      const goal = await db.from("dream_workspace_goals").select("id").eq("id", dreamId).maybeSingle();
      if (goal.error) throw goal.error;
      if (!goal.data) throw new ApiError(404, "Kategori tidak ditemukan.");
      const result = await db.from("dream_workspace_deposits").select(depositCols).eq("dream_id", dreamId).order("deposit_date", { ascending: false }).order("created_at", { ascending: false }).order("id", { ascending: false }).range(start, start + SIZE);
      if (result.error) throw result.error;
      return json({ success: true, data: result.data.slice(0, SIZE), page, hasMore: result.data.length > SIZE });
    }
    const result = await db.rpc("dream_workspace_balances").order("created_at", { ascending: false }).order("id", { ascending: false }).range(start, start + SIZE);
    if (result.error) throw result.error;
    return json({ success: true, data: result.data.slice(0, SIZE), page, hasMore: result.data.length > SIZE });
  } catch (error) { return mapError(error); }
}

async function writeDream(request: Request, update: boolean) {
  try {
    sameOrigin(request);
    const db = session(request);
    const body = await bodyOf(request);
    if (body.type === "goal") {
      const category = text(body.category, "Kategori", 100).replace(/\s+/g, " ");
      const fields = { category, target_rupiah: rupiah(body.targetRupiah) };
      if (update) {
        const result = await db.from("dream_workspace_goals").update(fields).eq("id", uuid(body.id)).select(goalCols).maybeSingle();
        if (result.error) throw result.error;
        if (!result.data) throw new ApiError(404, "Kategori tidak ditemukan.");
        return json({ success: true, data: result.data });
      }
      const result = await db.from("dream_workspace_goals").insert(fields).select(goalCols).single();
      if (result.error) throw result.error;
      return json({ success: true, data: result.data }, 201);
    }
    if (!update && body.type === "deposit") {
      const result = await db.from("dream_workspace_deposits").insert({ dream_id: uuid(body.dreamId), deposit_date: date(body.depositDate), amount_rupiah: rupiah(body.amountRupiah), location: text(body.location, "Lokasi menabung", 100), note: text(body.note, "Memo", 500, false) || null }).select(depositCols).single();
      if (result.error) throw result.error;
      return json({ success: true, data: result.data }, 201);
    }
    throw new ApiError(400, "Jenis permintaan tidak valid.");
  } catch (error) { return mapError(error); }
}

async function removeDream(request: Request) {
  try {
    sameOrigin(request);
    const db = session(request);
    const params = new URL(request.url).searchParams;
    const dreamId = uuid(params.get("dreamId"));
    const depositId = params.get("depositId");
    if (depositId === null) {
      // Hapus kategori: pastikan ada, hapus semua setorannya dulu, lalu kategorinya.
      const goal = await db.from("dream_workspace_goals").select("id").eq("id", dreamId).maybeSingle();
      if (goal.error) throw goal.error;
      if (!goal.data) throw new ApiError(404, "Kategori tidak ditemukan.");
      const deposits = await db.from("dream_workspace_deposits").delete().eq("dream_id", dreamId);
      if (deposits.error) throw deposits.error;
      const removed = await db.from("dream_workspace_goals").delete().eq("id", dreamId).select("id").maybeSingle();
      if (removed.error) throw removed.error;
      if (!removed.data) throw new ApiError(404, "Kategori tidak ditemukan.");
      return json({ success: true, data: removed.data });
    }
    const result = await db.from("dream_workspace_deposits").delete().eq("dream_id", dreamId).eq("id", uuid(depositId)).select("id").maybeSingle();
    if (result.error) throw result.error;
    if (!result.data) throw new ApiError(404, "Setoran tidak ditemukan.");
    return json({ success: true, data: result.data });
  } catch (error) { return mapError(error); }
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export function GET(request: Request) { return readDream(request); }
export function POST(request: Request) { return writeDream(request, false); }
export function PUT(request: Request) { return writeDream(request, true); }
export function DELETE(request: Request) { return removeDream(request); }