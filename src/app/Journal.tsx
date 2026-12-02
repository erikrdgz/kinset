import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Dumbbell,
  House,
  Layers,
  LineChart,
  User,
} from "lucide-react";
import { supabase } from "../backend";
import { clearLocalData, isLocalOwner } from "../data/localProfiles";
import { useJournal } from "../data/journal";
import {
  applyCommand,
  CommandError,
  findExercise,
  type Command,
  type Journal as JournalData,
  type Profile,
} from "../domain";
import { useRoute, tabFor, type Route, type TabName } from "./routes";
import { Onboarding } from "./Onboarding";
import { Brand } from "../ui/Brand";
import { Today } from "../features/today/Today";
import { Preview } from "../features/training/Preview";
import { SessionWorkspace } from "../features/training/Session";
import { Summary } from "../features/training/Summary";
import { WorkoutComplete } from "../features/training/WorkoutComplete";
import { Celebration } from "../features/training/Celebration";
import { Library } from "../features/library/Library";
import { Progress } from "../features/progress/Progress";
import { buildSession, nextWorkout, advancePlan } from "../features/training/workout";
import { advanceBlock } from "../features/training/planBuilder";
import { newAchievements, type Achievement } from "../domain/progression";
import Plans from "../PlanManager";
import { Run } from "../features/running/Run";
import { Sheet } from "../ui/Sheet";
import { ProfileSheet } from "../features/profile/ProfileSheet";


const tabs: Array<{ id: TabName; label: string; icon: typeof House; route: Route }> = [
  { id: "today", label: "Today", icon: House, route: { name: "today" } },
  { id: "train", label: "Plan", icon: Dumbbell, route: { name: "train" } },
  { id: "library", label: "Library", icon: Layers, route: { name: "library" } },
  { id: "progress", label: "Progress", icon: LineChart, route: { name: "progress" } },
];

/**
 * The signed-in application shell.
 *
 * Four tabs replace the audited six, settings moves under the profile, and navigation is
 * real history rather than `useState`. An active session takes over the whole screen and
 * hides the tab bar; minimising restores them and leaves a Resume bar behind, so the
 * user is never trapped in a wizard and never loses the session either.
 */
export function Journal({
  owner,
  entryName,
  email,
  onExit,
}: {
  owner: string;
  entryName?: string;
  email?: string;
  onExit: () => Promise<void>;
}) {
  const journal = useJournal(owner);
  const { data, update } = journal;
  const { route, go, replace, back } = useRoute();
  const [editingProfile, setEditingProfile] = useState(false);
  const [notice, setNotice] = useState("");
  const [menu, setMenu] = useState(false);
  const [deleting, setDeleting] = useState(false);
  // What the finished session earned, held until the summary has it on screen. The
  // achievements are diffed at finish time rather than recomputed on render: afterwards
  // the journal can prove them, so they would no longer look new.
  const [celebration, setCelebration] = useState<
    { sessionId: string; earned: Achievement[]; nextProgram?: string } | null
  >(null);


  // Each screen starts at the top; the session workspace manages its own scrolling.
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, [route.name, !!data.profile, journal.ready]);

  const exit = useCallback(async () => {
    await journal.flush();
    await onExit();
  }, [journal, onExit]);

  /**
   * Run a session command and persist the result.
   *
   * Commands compose within a tick. `data` from the render closure is a snapshot of
   * the last render, so two commands sent from one event handler both started from it
   * and the second silently threw the first away — logging a set and starting the rest
   * in the same gesture lost the set. The ref carries each result forward, and is
   * written during render too so it never trails the journal.
   */
  const latest = useRef(data);
  latest.current = data;
  const run = useCallback(
    (command: Command) => {
      const current = latest.current;
      if (!current.active) return;
      const next = applyCommand(current.active, command);
      if (next === current.active) return;
      const merged = { ...current, active: next };
      latest.current = merged;
      void update(merged);
    },
    [update],
  );

  if (!journal.ready)
    return (
      <div className="loading">
        <Brand />
        <p>Opening your journal…</p>
      </div>
    );

  if (journal.state === "updateRequired")
    return (
      <div className="loading">
        <Brand />
        <h1>Kinset needs updating</h1>
        <p className="muted">
          This journal was written by a newer version. Reload to update. Your work is
          safe and has not been changed.
        </p>
        <button className="primary" onClick={() => window.location.reload()}>
          Reload
        </button>
      </div>
    );

  if (journal.state === "quarantined")
    return (
      <div className="loading">
        <Brand />
        <h1>Your journal could not be read</h1>
        <p className="muted">
          A copy has been set aside on this device exactly as it was found. Nothing has
          been deleted or overwritten. Export it before continuing.
        </p>
        <button
          className="primary"
          onClick={() => downloadRaw(journal.quarantine)}
        >
          Export the saved copy
        </button>
        <button className="quiet" onClick={() => void exit()}>
          Back
        </button>
      </div>
    );

  if (!data.profile || editingProfile)
    return (
      <Onboarding
        initial={data.profile || undefined}
        entryName={entryName}
        onSave={(p, plan) => {
          void update({
            ...data,
            profile: p,
            ...(plan ? { plans: [...(data.plans ?? []), plan], activePlanId: plan.id } : {}),

          });
          setEditingProfile(false);
        }}
        onBack={() => {
          if (data.profile) setEditingProfile(false);
          else void exit();
        }}
      />
    );

  const profile: Profile = data.profile;

  const startWorkout = (index?: number) => {
    if (data.active) {
      if (index !== undefined && data.active.entries[index]) run({ type: "focusExercise", entryId: data.active.entries[index].entryId });
      go({ name: "session", entryId: index === undefined ? undefined : data.active.entries[index]?.entryId });
      return;
    }
    const session = buildSession(profile, nextWorkout(data, profile));
    if (index !== undefined) session.focusEntryId = session.entries[index]?.entryId;
    void update({ ...data, active: session });
    go({ name: "session", entryId: index === undefined ? undefined : session.entries[index]?.entryId });
  };

  const finishSession = () => {
    if (!data.active) return;
    try {
      const finished = applyCommand(data.active, { type: "finish" });
      const id = finished.id;
      // One record, one plan advance, however many times this is retried.
      const recorded = {
        ...data,
        active: null,
        sessions: [finished, ...data.sessions],
        planProgress: advancePlan(data, finished),
      };
      // The rotation advances against the plan just trained, so this runs after it: the
      // session that finishes a block is the moment the next one becomes the active plan.
      const advanced = advanceBlock(recorded);
      // Finishing a program hands over the next one, so the celebration can end on it.
      const handedOver = advanced.activePlanId !== recorded.activePlanId
        ? advanced.plans?.find(plan => plan.id === advanced.activePlanId)?.name
        : undefined;
      setCelebration({ sessionId: id, earned: newAchievements(data, advanced), nextProgram: handedOver });
      void update(advanced);
      go({ name: "summary", sessionId: id });
    } catch (e) {
      setNotice(
        e instanceof CommandError ? e.message : "That session could not be saved.",
      );
    }
  };

  /**
   * The wordmark wipes the device in development, the way it already does on the name
   * entry screen — running setup, onboarding and a first week over again is most of
   * what there is to test, and there is no other way back to an empty device once a
   * profile is open. In a build it is what it looks like: the way home.
   */
  const wipeable = import.meta.env.DEV;
  const wipeOrHome = async () => {
    if (!wipeable) { go({ name: "today" }); return; }
    if (!window.confirm("Delete all Kinset data on this device?")) return;
    try { await clearLocalData(); window.location.reload(); }
    catch { setNotice("That data could not be cleared."); }
  };

  const discardSession = () => {
    void update({ ...data, active: null });
    go({ name: "today" });
  };

  const activeTab = tabFor(route);
  const inSession = route.name === "session";
  const resumeControl = data.active && !inSession && route.name !== "today" ? (
    <button className="workout-resume" onClick={() => go({ name: "session" })} aria-label={`Resume ${data.active.name}`}>
      <strong>{data.active.name}</strong><span>Resume<ArrowUpRight size={18} aria-hidden="true"/></span>
    </button>
  ) : null;

  return (
    <div
      className="shell"
      data-route={route.name}
      data-session={inSession || undefined}
      data-resume={Boolean(resumeControl) || undefined}
    >
      {!inSession && (
        <header className="topbar">
          <button className="topbar-brand" onClick={wipeOrHome} aria-label={wipeable ? "Clear all Kinset data on this device" : "Kinset home"}><Brand /></button>

          <div className="topbar-right">
            {journal.state === "storageFailed" || (!isLocalOwner(owner) && journal.state !== "synced") ? (
              <span className="sync-status" data-state={journal.state}>
                {journal.status}
              </span>
            ) : null}
            <button
              className="avatar"
              aria-label="Profile and settings"
              onClick={() => setMenu(true)}
            >
              {profile.name === "You" ? <User size={20} aria-hidden="true"/> : profile.name[0].toUpperCase()}
            </button>
          </div>
        </header>
      )}

      <main className="workspace" aria-label={route.name}>
        {journal.conflict && (
          <section className="notice" role="alert">
            <strong>Another device has newer changes.</strong>
            <p>
              Export this device's copy first, then load the cloud copy. Unsynced
              changes here will be replaced.
            </p>
            <button className="quiet" onClick={() => downloadRaw(data)}>
              Export this copy
            </button>
            <button className="quiet" onClick={() => void journal.loadCloud()}>
              Load cloud copy
            </button>
          </section>
        )}

        {journal.migration && journal.migration.ok && (
          <MigrationNotice report={journal.migration} />
        )}

        {notice && (
          <div className="notice" role="status">
            {notice}
            <button onClick={() => setNotice("")}>Dismiss</button>
          </div>
        )}

        <div className="route-stage" key={route.name}>
        {(route.name === "today" || route.name === "settings") && (
          <Today
            journal={data}
            profile={profile}
            go={go}
            onStart={startWorkout}
          />
        )}

        {route.name === "preview" && (
          <Preview
            journal={data}
            profile={profile}
            onStart={startWorkout}
            onBack={back}
          />
        )}

        {route.name === "run" && (
          <Run owner={owner} unit={profile.unit === "kg" ? "km" : "mi"} />
        )}

        {route.name === "train" && (
          <div className="train-page">
            {!data.planDraft && <header className="editorial-heading"><h1>Your plan</h1><button className="quiet" onClick={() => go({ name: "run" })}>Record a run</button></header>}
          <Plans
            data={data}
            update={(next) => void update(next)}
            onPreview={(id) => go({ name: "library", exerciseId: id })}
            onStart={(plan, day) => {
              if (data.active) {
                go({ name: "session" });
                return;
              }
              void update({
                ...data,
                activePlanId: plan.id,
                active: buildSession(profile, {
                  name: day.name,
                  planName: plan.name,
                  planId: plan.id,
                  dayId: day.id,
                  entries: day.entries,
                  unmet: [],
                }),
              });
              go({ name: "session" });
            }}
            />
          </div>
        )}

        {route.name === "session" &&
          (data.active ? (
            <SessionWorkspace
              session={data.active}
              selectedEntryId={route.entryId}
              onSelectEntry={(entryId) => {
                if (data.active?.entries.some(e => e.entryId === entryId)) run({ type: "focusExercise", entryId });
                replace({ name: "session", entryId });
              }}
              journal={data}
              profile={profile}
              run={run}
              onMinimize={() => go({ name: "today" })}
              onFinish={finishSession}
              onDiscard={discardSession}
            />
          ) : (
            <div className="empty-inline">
              <p>
                <strong>No workout in progress.</strong>
              </p>
              <button className="primary" onClick={() => startWorkout()}>
                Start today's workout
              </button>
            </div>
          ))}

        {route.name === "summary" &&
          (() => {
            const session = data.sessions.find((s) => s.id === route.sessionId);
            if (!session)
              return (
                <div className="empty-inline">
                  <p>
                    <strong>That session is no longer here.</strong>
                  </p>
                  <button className="quiet" onClick={() => go({ name: "progress" })}>
                    View history
                  </button>
                </div>
              );
            return (
              <><Summary
                session={session}
                journal={data}
                onSavePlan={data.plans?.some(p => p.id === `saved-${session.id}`) ? undefined : (name) => {
                  const plan = { id: `saved-${session.id}`, name, days: [{ id: crypto.randomUUID(), name, entries: session.entries.filter(e => !e.skipped && e.sets.some(s => s.done)).map(e => {
                    const reps = findExercise(e.exerciseId)?.defaultReps ?? { min: 8, max: 12 };
                    return { exerciseId: e.exerciseId, sets: Math.min(10, e.sets.filter(s => s.done).length), repsMin: reps.min, repsMax: reps.max };
                  }).filter((e, i, all) => all.findIndex(x => x.exerciseId === e.exerciseId) === i) }] };
                  void update({ ...data, plans: [...(data.plans ?? []), plan], activePlanId: plan.id });
                  go({ name: "train" });
                }}
                nextName={profile && !data.active ? nextWorkout(data, profile).name : undefined}
                onDone={() => go({ name: "today" })}
                onNext={() => startWorkout()}
                onViewHistory={() => go({ name: "progress" })}
              />{celebration?.sessionId === session.id && ["savedLocal", "syncPending", "synced"].includes(journal.state) && (
                celebration.earned.length
                  ? <Celebration
                      achievements={celebration.earned}
                      nextProgram={celebration.nextProgram}
                      onDone={() => { setCelebration(null); go({ name:"today" }); }}
                    />
                  : <WorkoutComplete onDone={() => { setCelebration(null); go({ name:"today" }); }}/>
              )}</>
            );
          })()}

        {route.name === "library" && (
          <Library
            query={route.query ?? ""}
            group={route.group ?? "all"}
            exerciseId={route.exerciseId}
            // Typing replaces the history entry, so Back leaves the Library rather
            // than undoing one keystroke at a time.
            onQuery={(q) => replace({ ...route, name: "library", query: q })}
            onGroup={(g) => replace({ ...route, name: "library", group: g })}
            onClear={() => replace({ name: "library", group: "all" })}
            onSelect={(id) => go({ ...route, name: "library", exerciseId: id })}
            onClose={back}
          />
        )}

        {route.name === "progress" && (
          <Progress
            journal={data}
            profile={profile}
            onProfileChange={(profile) => void update({ ...data, profile })}
            exerciseId={route.exerciseId}
            onSelectExercise={(id) =>
              replace({ name: "progress", exerciseId: id })
            }
            onOpenSession={(id) => go({ name: "summary", sessionId: id })}
          />
        )}
        </div>
      </main>

      {resumeControl && <div className="mobile-resume">{resumeControl}</div>}

      {!inSession && (
        <nav className="tabbar" aria-label="Main" data-active={activeTab ?? "today"}>
          <div className="nav-brand"><Brand /></div>

          <div className="tabbar-items">
          <i className="tab-indicator" aria-hidden="true"/>
          {tabs.map(({ id, label, icon: Icon, route: target }) => (
            <button
              key={id}
              className={activeTab === id ? "active" : ""}
              aria-current={activeTab === id ? "page" : undefined}
              onClick={() => go(target)}
            >
              <Icon size={22} aria-hidden="true" />
              <span>{label}</span>
            </button>
          ))}
          </div>
          {resumeControl && <div className="sidebar-resume">{resumeControl}</div>}
          <button className="nav-profile" onClick={()=>setMenu(true)}><User size={18}/><span>Profile & settings</span></button>
        </nav>
      )}

      {(menu || route.name === "settings") && (
        <ProfileSheet
          initialView={route.name === "settings" ? "settings" : "home"}
          profile={profile}
          email={email}
          owner={owner}
          data={data}
          state={journal.state}
          status={journal.status}
          deleting={deleting}
          onClose={() => {
            setMenu(false);
            // Arriving by address means there is nothing behind the drawer to
            // return to, so closing it lands on the page it opened over.
            if (route.name === "settings") go({ name: "today" });
          }}
          onProfileChange={(next) => void update({ ...data, profile: next })}
          onDeleteAccount={async () => {
            if (isLocalOwner(owner) || !supabase) return;
            setDeleting(true);
            const { error } = await supabase.functions.invoke("delete-account", {
              method: "POST",
            });
            if (error) {
              setNotice("Account deletion failed. Your data has not been cleared.");
              setDeleting(false);
              return;
            }
            await journal.clear();
            await exit();
          }}
          onSignOut={() => void exit()}
        />
      )}
    </div>
  );
}

/** Confirms what a migration did, in counts the user can check against. */
function MigrationNotice({
  report,
}: {
  report: NonNullable<ReturnType<typeof useJournal>["migration"]>;
}) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;
  return (
    <section className="notice" role="status">
      <strong>Your journal has been upgraded.</strong>
      <p>
        {report.target.sessions} session
        {report.target.sessions === 1 ? "" : "s"} and {report.target.sets} sets carried
        across unchanged.
        {report.sessionsWithoutPlannedDetail > 0 &&
          ` ${report.sessionsWithoutPlannedDetail} older session${
            report.sessionsWithoutPlannedDetail === 1 ? "" : "s"
          } kept only the sets you completed — earlier versions did not record what was skipped.`}
      </p>
      <button className="quiet" onClick={() => setDismissed(true)}>
        Got it
      </button>
    </section>
  );
}

function downloadRaw(data: unknown) {
  const url = URL.createObjectURL(
    new Blob(
      [JSON.stringify({ exportedAt: new Date().toISOString(), data }, null, 2)],
      { type: "application/json" },
    ),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = "kinset-training.json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default Journal;
