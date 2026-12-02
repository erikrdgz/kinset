import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Brand } from "./ui/Brand";
import { Hero, Question } from "./app/Question";
import { Journal } from "./app/Journal";
import { BrandIntro } from "./ui/BrandIntro";
import { clearLocalData, leaveLocalProfile, openLocalProfile, restoreLocalProfile, type LocalIdentity } from "./data/localProfiles";

export default function App() {
  const [identity, setIdentity] = useState<LocalIdentity | null>(null);
  const [loading, setLoading] = useState(true);
  const [intro, setIntro] = useState(true);
  const [error, setError] = useState("");
  const finishIntro = useCallback(() => setIntro(false), []);
  useEffect(() => {
    let live = true;
    restoreLocalProfile().then(profile => {
      if (!live) return;
      setIdentity(profile);
      if (profile) setIntro(false);
    }).catch(() => {
      if (live) setError("Your saved profile could not be opened. Try entering your name again.");
    }).finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, []);
  const exit = async () => {
    leaveLocalProfile();
    setIdentity(null);
    setError("");
  };
  const enter = (profile: LocalIdentity) => {
    // A profile switch cannot carry another person's exercise/history deep link.
    window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/today`);
    setIdentity(profile);
  };
  return <>
    <div className="app-content" inert={intro || undefined}>
      {loading ? <div className="loading"><Brand/></div> : identity
        ? <Journal key={identity.owner} owner={identity.owner} entryName={identity.name} onExit={exit}/>
        : <NameEntry ready={!intro} error={error} onEnter={enter}/>}
    </div>
    {intro && <BrandIntro onComplete={finishIntro}/>}
  </>;
}

function NameEntry({ ready, error: initialError, onEnter }: { ready: boolean; error: string; onEnter: (profile: LocalIdentity) => void }) {
  const [name, setName] = useState("");
  const [error, setError] = useState(initialError);
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try { onEnter(await openLocalProfile(name)); }
    catch (e) { setError(e instanceof Error ? e.message : "Couldn't open your training. Try again."); setBusy(false); }
  }
  // Temporary: the wordmark wipes this device so setup can be run again from scratch.
  async function wipe() {
    if (!window.confirm("Delete all Kinset data on this device?")) return;
    try { await clearLocalData(); window.location.reload(); }
    catch { setError("That data could not be cleared."); }
  }
  // The same question screen the guided setup uses. There is only one name question in
  // the app, and this is it: asking again inside setup showed the same thing twice, in
  // two different designs.
  return <main className="setup name-entry" data-step="name">
    <header className="setup-top"><button type="button" className="entry-brand" onClick={wipe} aria-label="Clear all Kinset data on this device"><Brand/></button></header>
    <form className="setup-stage" onSubmit={submit}>
      <div className="setup-slide-area">
        <div className="setup-slide" data-step="name">
          <Question title="What's your name?">
            <Hero label="Name" kind="text" value={name} onChange={setName} maxLength={40} autoFocus={ready}/>
          </Question>
        </div>
      </div>
      <footer className="setup-actions">
        {error && <p className="error" id="entry-error" role="alert">{error}</p>}
        <div className="setup-nav">
          <button className="setup-submit" data-finish disabled={busy || !name.trim()}>{busy ? "Opening\u2026" : "Continue"}</button>
        </div>
        <p className="entry-credit">Made to make you healthy. By Erik Rodriguez.</p>
      </footer>
    </form>
  </main>;
}
