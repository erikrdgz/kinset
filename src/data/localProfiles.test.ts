import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => new Map<string, unknown>());
vi.mock("idb-keyval", () => ({
  get: vi.fn(async (key: string) => structuredClone(db.get(key))),
  entries: vi.fn(async () => structuredClone([...db.entries()])),
  update: vi.fn(async (key: string, fn: (old: unknown) => unknown) => { db.set(key, structuredClone(fn(structuredClone(db.get(key))))); }),
}));
import { isLocalOwner, leaveLocalProfile, openLocalProfile, profileName, restoreLocalProfile } from "./localProfiles";

const indexKey = "kinset:local-profiles:v1";
const activeKey = "kinset:active-local-profile";
const session = new Map<string, string>();
function record(name: string, marker = "original") {
  return { data: { schemaVersion: 2, profile: { name }, sessions: [{ id: marker }], active: { id: "active-workout" } }, revision: 12, dirty: true };
}
beforeEach(() => {
  db.clear(); session.clear();
  vi.stubGlobal("sessionStorage", {
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => session.set(key, value),
    removeItem: (key: string) => session.delete(key),
  });
});

describe("name-only local profiles", () => {
  it("normalizes names and rejects empty or oversized input", () => {
    expect(profileName("  ÉRIK   Rodríguez  ")).toEqual({ name: "ÉRIK Rodríguez", key: "érik rodríguez" });
    expect(() => profileName("   ")).toThrow();
    expect(() => profileName("a".repeat(41))).toThrow();
  });
  it("creates separate profiles and recognizes a returning name", async () => {
    const first = await openLocalProfile("Alex");
    expect(first.owner).toMatch(/^local:/);
    expect(await openLocalProfile(" ALEX ")).toEqual(first);
    const other = await openLocalProfile("Sam");
    expect(other.owner).not.toBe(first.owner);
    expect(db.get(`kinset:v2:${other.owner}`)).toBeUndefined();
    expect(db.get(indexKey)).toHaveLength(2);
  });
  it("preserves an old anonymous journal, active workout and runs under the first name", async () => {
    const old = record("Alex");
    db.set("kinset:v2:demo", old);
    db.set("kinset:runs:v1:demo", [{ id: "run" }]);
    db.set("kinset:run-active:v1:demo", { id: "run-active" });
    const identity = await openLocalProfile("Erik");
    expect(db.get("kinset:v2:demo")).toEqual(old);
    const copied = db.get(`kinset:v2:${identity.owner}`) as ReturnType<typeof record>;
    expect(copied.data.profile.name).toBe("Erik");
    expect(copied.data.sessions).toEqual(old.data.sessions);
    expect(copied.data.active).toEqual(old.data.active);
    expect(copied.dirty).toBe(false);
    expect(db.get(`kinset:runs:v1:${identity.owner}`)).toEqual([{ id: "run" }]);
    const another = await openLocalProfile("Taylor");
    expect(another.sourceOwner).toBeUndefined();
    expect(db.get(`kinset:v2:${another.owner}`)).toBeUndefined();
  });
  it("migrates a matching cached account to a local owner, without modifying its original", async () => {
    const old = record("Erik");
    db.set("kinset:v2:old-cloud-user-id", old);
    db.set("kinset:v1:old-cloud-user-id", record("Erik", "old-version"));
    const identity = await openLocalProfile("erik");
    expect(identity.owner).not.toBe("old-cloud-user-id");
    expect(isLocalOwner(identity.owner)).toBe(true);
    expect(db.get(`kinset:v2:${identity.owner}`)).toMatchObject({ data: { sessions: [{ id: "original" }] } });
    expect(db.get("kinset:v2:old-cloud-user-id")).toEqual(old);
  });
  it("does not restore an old active run or overwrite newer work after migration", async () => {
    db.set("kinset:v2:demo", record("Alex"));
    db.set("kinset:run-active:v1:demo", { id: "finished-run" });
    const identity = await openLocalProfile("Alex");
    db.delete(`kinset:run-active:v1:${identity.owner}`);
    db.set(`kinset:v2:${identity.owner}`, record("Alex", "new-workout"));
    await openLocalProfile("Alex");
    expect(db.has(`kinset:run-active:v1:${identity.owner}`)).toBe(false);
    expect(db.get(`kinset:v2:${identity.owner}`)).toMatchObject({ data: { sessions: [{ id: "new-workout" }] } });
  });
  it("restores only a registered local identity and switching leaves all training intact", async () => {
    session.set(activeKey, "cloud-user-id");
    expect(await restoreLocalProfile()).toBeNull();
    session.set(activeKey, "local:unknown");
    expect(await restoreLocalProfile()).toBeNull();
    const identity = await openLocalProfile("Alex");
    expect(await restoreLocalProfile()).toEqual(identity);
    leaveLocalProfile();
    expect(await restoreLocalProfile()).toBeNull();
    expect(db.get(indexKey)).toHaveLength(1);
  });
  it("recognizes a profile's edited display name while keeping its original entry name", async () => {
    const first = await openLocalProfile("Alex");
    db.set(`kinset:v2:${first.owner}`, record("Alexander"));
    const renamed = await openLocalProfile("Alexander");
    expect(renamed.owner).toBe(first.owner);
    expect((await openLocalProfile("Alex")).owner).toBe(first.owner);
    expect(db.get(indexKey)).toHaveLength(1);
  });
  it("handles simultaneous same-name entry and claims the legacy cache only once", async () => {
    const same = await Promise.all([openLocalProfile("Alex"), openLocalProfile("alex")]);
    expect(same[0].owner).toBe(same[1].owner);
    expect(db.get(indexKey)).toHaveLength(1);
    db.clear();
    db.set("kinset:v2:demo", record("You"));
    const different = await Promise.all([openLocalProfile("Alex"), openLocalProfile("Sam")]);
    expect(different.filter(p => p.sourceOwner === "demo")).toHaveLength(1);
    expect(different[0].owner).not.toBe(different[1].owner);
  });
  it("does not reset a corrupt index or let an unrelated invalid cached name block entry", async () => {
    db.set(indexKey, { corrupt: true });
    await expect(openLocalProfile("Alex")).rejects.toThrow("Saved profiles");
    expect(db.get(indexKey)).toEqual({ corrupt: true });
    db.delete(indexKey);
    db.set("kinset:v2:invalid", record("a".repeat(50)));
    await expect(openLocalProfile("Alex")).resolves.toMatchObject({ name: "Alex" });
  });
});
