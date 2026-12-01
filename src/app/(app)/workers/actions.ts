"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth";
import type { ActionState } from "@/components/ActionForm";
import { getT } from "@/lib/i18n/server";

const s = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
const opt = (fd: FormData, k: string) => s(fd, k) || null;
const num = (fd: FormData, k: string) => (s(fd, k) ? Number(s(fd, k)) : null);
const TIME = /^([01]\d|2[0-4]):[0-5]\d$/;

function infoFrom(fd: FormData) {
  return {
    full_name: s(fd, "full_name"),
    alt_name: opt(fd, "alt_name"),
    emp_no: opt(fd, "emp_no"),
    nationality: opt(fd, "nationality"),
    gender: opt(fd, "gender"),
    phone: opt(fd, "phone"),
    email: opt(fd, "email"),
    birth_date: opt(fd, "birth_date"),
    blood_type: opt(fd, "blood_type"),
    emergency_contact: opt(fd, "emergency_contact"),
    joined_at: opt(fd, "joined_at"),
    status: s(fd, "status") || "active",
    housing_id: num(fd, "housing_id"),
    shoe_size: opt(fd, "shoe_size"),
    uniform_size: opt(fd, "uniform_size"),
    notes: opt(fd, "notes"),
  };
}

function scheduleFrom(fd: FormData) {
  const starts = fd.getAll("shift_start").map(String);
  const ends = fd.getAll("shift_end").map(String);
  const shifts = starts
    .map((st, i) => ({ start: st, end: ends[i] === "00:00" ? "24:00" : (ends[i] ?? "") }))
    .filter((x) => x.start || x.end);
  const bad = shifts.find((x) => !TIME.test(x.start) || !TIME.test(x.end));
  const days = fd.getAll("days_off").map(Number).filter((n) => n >= 0 && n <= 6);
  return { shifts, days, noDayOff: fd.get("no_day_off") === "on", breakTime: opt(fd, "break_time"), bad };
}

async function friendly(msg: string) {
  const { t } = await getT();
  if (msg.includes("workers_emp_no_key")) return t.worker.empNoTaken;
  if (msg.includes("transfer future date")) return t.worker.transferFuture;
  if (msg.includes("transfer before current")) return t.worker.transferBefore;
  if (msg.includes("transfer no change")) return t.worker.transferNoChange;
  if (msg.includes("not allowed")) return t.errors.notAllowed;
  return msg;
}

export async function updateWorkerInfo(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireAdmin();
  const data = infoFrom(fd);
  if (!data.full_name) return { error: (await getT()).t.worker.nameRequired };
  const { error } = await supabase.from("workers").update(data).eq("id", id);
  if (error) return { error: await friendly(error.message) };
  revalidatePath(`/workers/${id}`);
  return { ok: (await getT()).t.worker.savedDetails };
}

export async function saveSchedule(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireAdmin();
  const sch = scheduleFrom(fd);
  if (sch.bad) return { error: (await getT()).t.worker.shiftIncomplete };
  const { error } = await supabase.rpc("save_worker_schedule", {
    p_worker_id: id, p_shifts: sch.shifts, p_days_off: sch.days, p_no_day_off: sch.noDayOff,
    p_break_time: sch.breakTime,
  });
  if (error) return { error: await friendly(error.message) };
  revalidatePath(`/workers/${id}`);
  return { ok: (await getT()).t.worker.savedSchedule };
}

export async function transferWorker(id: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireAdmin();
  const branchId = num(fd, "branch_id");
  if (!branchId) return { error: (await getT()).t.worker.branchRequired };
  const { error } = await supabase.rpc("transfer_worker", {
    p_worker_id: id, p_branch_id: branchId, p_job_title_id: num(fd, "job_title_id") as number,
    p_start_date: opt(fd, "start_date") ?? undefined, p_note: opt(fd, "note") ?? undefined,
  });
  if (error) return { error: await friendly(error.message) };
  // branch and role feed every page (branches, workers, overview, housing), so refresh them all
  revalidatePath("/", "layout");
  return { ok: (await getT()).t.worker.transferred };
}

export async function saveDocument(workerId: number, docType: string, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireAdmin();
  const { error } = await supabase.from("worker_documents").upsert(
    { worker_id: workerId, doc_type: docType, number: opt(fd, "number"), issuer: opt(fd, "issuer"),
      expiry_date: opt(fd, "expiry_date"), notes: opt(fd, "notes") },
    { onConflict: "worker_id,doc_type" },
  );
  if (error) return { error: await friendly(error.message) };
  revalidatePath(`/workers/${workerId}`);
  revalidatePath("/documents");
  return { ok: (await getT()).t.common.saved };
}

export async function createWorker(_: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireAdmin();
  const data = infoFrom(fd);
  const branchId = num(fd, "branch_id");
  if (!data.full_name) return { error: (await getT()).t.worker.nameRequired };
  if (!branchId) return { error: (await getT()).t.worker.branchRequired };
  const sch = scheduleFrom(fd);
  if (sch.bad) return { error: (await getT()).t.worker.shiftIncomplete };

  const { data: w, error } = await supabase.from("workers").insert(data).select("id").single();
  if (error) return { error: await friendly(error.message) };
  const r1 = await supabase.rpc("transfer_worker", {
    p_worker_id: w.id, p_branch_id: branchId, p_job_title_id: num(fd, "job_title_id") as number,
    p_start_date: opt(fd, "start_date") ?? undefined, p_note: (await getT()).t.worker.hiredNote,
  });
  const r2 = await supabase.rpc("save_worker_schedule", {
    p_worker_id: w.id, p_shifts: sch.shifts, p_days_off: sch.days, p_no_day_off: sch.noDayOff,
    p_break_time: sch.breakTime,
  });
  if (r1.error || r2.error) return { error: await friendly((r1.error ?? r2.error)!.message) };
  revalidatePath("/");
  redirect(`/workers/${w.id}`);
}

/** Salary and IBAN (admin only table). */
export async function saveWorkerPay(workerId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireAdmin();
  const raw = s(fd, "salary").replace(/[^\d.]/g, "");
  const salary = raw ? Number(raw) : null;
  if (salary !== null && !Number.isFinite(salary)) return { error: (await getT()).t.worker.salary };
  const iban = s(fd, "iban").replace(/\s+/g, "").toUpperCase() || null;
  const { error } = await supabase.from("worker_pay").upsert({ worker_id: workerId, salary, iban }, { onConflict: "worker_id" });
  if (error) return { error: await friendly(error.message) };
  revalidatePath(`/workers/${workerId}`);
  revalidatePath("/branches", "layout");
  return { ok: (await getT()).t.common.saved };
}

/** The branches an operation-team member supervises. */
export async function saveSupervised(workerId: number, _: ActionState, fd: FormData): Promise<ActionState> {
  const { supabase } = await requireAdmin();
  const ids = [...new Set(fd.getAll("branch").map((v) => Number(v)).filter((n) => Number.isInteger(n) && n > 0))];
  const del = await supabase.from("operation_branches").delete().eq("worker_id", workerId);
  if (del.error) return { error: await friendly(del.error.message) };
  if (ids.length) {
    const ins = await supabase.from("operation_branches").insert(ids.map((branch_id) => ({ worker_id: workerId, branch_id })));
    if (ins.error) return { error: await friendly(ins.error.message) };
  }
  revalidatePath(`/workers/${workerId}`);
  revalidatePath("/branches", "layout");
  return { ok: (await getT()).t.common.saved };
}
