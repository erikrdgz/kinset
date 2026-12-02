import { delMany, entries, get, keys, update } from "idb-keyval";
import { z } from "zod";

const INDEX_KEY = "kinset:local-profiles:v1";
const ACTIVE_KEY = "kinset:active-local-profile";
const identitySchema = z.object({
  owner: z.string().startsWith("local:"),
  name: z.string().min(1).max(40),
  names: z.array(z.string().min(1)).min(1),
  sourceOwner: z.string().optional(),
  migrated: z.boolean().optional(),
});
const indexSchema = z.array(identitySchema);
export type LocalIdentity = z.infer<typeof identitySchema>;

export function isLocalOwner(owner: string) {
  return owner === "demo" || owner.startsWith("local:");
}

export function profileName(value: string) {
  const name = value.normalize("NFKC").trim().replace(/\s+/gu, " ");
  if (!name || name.length > 40) throw new Error("Enter a name using 1–40 characters.");
  return { name, key: name.toLowerCase() };
}

type CachedRecord = { data?: { profile?: { name?: unknown }; [key: string]: unknown }; [key: string]: unknown };
type CachedProfile = { owner: string; record: CachedRecord; version: 1 | 2 };

/** A name selects a device-local profile, never a cloud account. */
function cachedProfiles(records: [IDBValidKey, unknown][]): CachedProfile[] {
  const byOwner = new Map<string, CachedProfile>();
  for (const [key, value] of records) {
    if (typeof key !== "string" || !value || typeof value !== "object") continue;
    const match = /^kinset:v([12]):(.+)$/.exec(key);
    if (!match) continue;
    const version = Number(match[1]) as 1 | 2;
    const owner = match[2];
    if ((byOwner.get(owner)?.version ?? 0) > version) continue;
    byOwner.set(owner, { owner, version, record: value as CachedRecord });
  }
  return [...byOwner.values()];
}

function readIndex(raw: unknown): LocalIdentity[] {
  if (raw === undefined) return [];
  const parsed = indexSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Saved profiles could not be opened. Your training data is still on this device.");
  return parsed.data;
}

/** Copy old device data without moving or overwriting it. Retry safely after an
 * interrupted migration; the original journal and run records remain untouched. */
async function preserveCachedTraining(identity: LocalIdentity) {
  if (!identity.sourceOwner || identity.sourceOwner === identity.owner || identity.migrated) return;
  for (const prefix of ["kinset:v2:", "kinset:v1:", "kinset:runs:v1:", "kinset:run-active:v1:"]) {
    const original = await get(prefix + identity.sourceOwner);
    if (original === undefined) continue;
    const copy = structuredClone(original);
    if (prefix === "kinset:v2:" || prefix === "kinset:v1:") {
      if (copy?.data?.profile && typeof copy.data.profile === "object") copy.data.profile.name = identity.name;
      copy.dirty = false;
      copy.revision = 0;
    }
    await update(prefix + identity.owner, current => current ?? copy);
  }
  await update(INDEX_KEY, raw => readIndex(raw).map(p => p.owner === identity.owner ? { ...p, migrated: true } : p));
  identity.migrated = true;
}

export async function openLocalProfile(value: string): Promise<LocalIdentity> {
  const { name, key } = profileName(value);
  const index = readIndex(await get(INDEX_KEY));
  let identity = index.find(p => p.names.includes(key));
  if (!identity) {
    const cached = cachedProfiles(await entries());
    const matching = cached.filter(p => {
      const saved = p.record.data?.profile?.name;
      if (typeof saved !== "string") return false;
      try { return profileName(saved).key === key; } catch { return false; }
    });
    const candidates = matching.filter(p => !index.some(i => i.sourceOwner === p.owner));
    if (candidates.length > 1) throw new Error("More than one saved profile has that name. Use the original profile name.");
    const source = candidates[0] ?? (index.length === 0 ? cached.find(p => p.owner === "demo") : undefined);
    const previous = source?.owner.startsWith("local:") ? index.find(p => p.owner === source.owner) : undefined;
    const proposed: LocalIdentity = previous
      ? { ...previous, name, names: [...new Set([...previous.names, key])] }
      : { owner: `local:${crypto.randomUUID()}`, name, names: [key], ...(source ? { sourceOwner: source.owner } : {}) };
    // One IndexedDB read/write transaction prevents same-name races across tabs.
    await update(INDEX_KEY, raw => {
      const current = readIndex(raw);
      const sameName = current.find(p => p.names.includes(key));
      if (sameName) { identity = sameName; return current; }
      const sameSource = proposed.sourceOwner && current.find(p => p.sourceOwner === proposed.sourceOwner && p.owner !== proposed.owner);
      const next = sameSource ? { owner: `local:${crypto.randomUUID()}`, name, names: [key] } : proposed;
      identity = next;
      return current.some(p => p.owner === next.owner)
        ? current.map(p => p.owner === next.owner ? next : p)
        : [...current, next];
    });
  }
  await preserveCachedTraining(identity!);
  try { sessionStorage.setItem(ACTIVE_KEY, identity!.owner); } catch { /* The current tab still works. */ }
  return identity!;
}

export async function restoreLocalProfile(): Promise<LocalIdentity | null> {
  let owner: string | null;
  try { owner = sessionStorage.getItem(ACTIVE_KEY); } catch { return null; }
  if (!owner?.startsWith("local:")) return null;
  const identity = readIndex(await get(INDEX_KEY)).find(p => p.owner === owner);
  if (!identity) return null;
  await preserveCachedTraining(identity);
  return identity;
}

export function leaveLocalProfile() {
  try { sessionStorage.removeItem(ACTIVE_KEY); } catch { /* The in-memory selection still clears. */ }
}

/**
 * Development affordance: erase every Kinset record on this device — the profile
 * index, all journals and all run history — so setup runs from the start again.
 * Irreversible, and not an account deletion: it only touches this browser.
 */
export async function clearLocalData() {
  const stored = await keys();
  await delMany(stored.filter((key): key is string => typeof key === "string" && key.startsWith("kinset:")));
  leaveLocalProfile();
}
