import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import { supabase } from "./lib/supabase";
import AuthGate from "./components/AuthGate";
import { AnimatePresence, motion } from "framer-motion";
import Universe from "./components/Universe";
import WorldPage from "./pages/WorldPage";
import { syncExistingData, syncLiveData } from "./lib/cloudSync";

export type WorldId = "past" | "future" | "void" | "kitchen";

const worlds: { id: WorldId; name: string; subtitle: string }[] = [
  { id: "past", name: "THE PAST", subtitle: "Remember where you've been" },
  { id: "future", name: "THE FUTURE", subtitle: "Shape where you're going" },
  { id: "void", name: "THE VOID", subtitle: "Explore what lives within" },
  { id: "kitchen", name: "THE KITCHEN", subtitle: "A place for everything you cook" },
];

export default function App() {
  const [activeWorld, setActiveWorld] = useState<WorldId | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncMessage, setSyncMessage] = useState("");

  useEffect(() => {
    if (!user) return;
    let running = false;
    let disposed = false;
    const runSync = async () => {
      if (running || disposed || !navigator.onLine || document.visibilityState === "hidden") return;
      running = true;
      try { await syncLiveData(); } catch (error) { console.warn("LIFE IN SPACE background sync:", error); }
      finally { running = false; }
    };
    void runSync();
    const timer = window.setInterval(runSync, 8000);
    window.addEventListener("online", runSync);
    const onVisible = () => { if (document.visibilityState === "visible") void runSync(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      disposed = true;
      window.clearInterval(timer);
      window.removeEventListener("online", runSync);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user]);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setUser(data.session?.user ?? null);
      setAuthLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
      setAuthLoading(false);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  if (authLoading) return <main className="auth-screen"><p className="auth-loading">OPENING YOUR UNIVERSE…</p></main>;
  if (!user) return <AuthGate />;

  return (
    <main className="app-shell">
      <AnimatePresence mode="wait">
        {activeWorld ? (
          <motion.div
            key={activeWorld}
            className="page-layer"
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -12 }}
            transition={{ duration: 0.45 }}
          >
            <WorldPage
              world={worlds.find((item) => item.id === activeWorld)!}
              onBack={() => setActiveWorld(null)}
            />
          </motion.div>
        ) : (
          <motion.div
            key="universe"
            className="universe-layer"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
          >
            <div className="account-actions">
              <button className="sign-out-button" disabled={syncing} onClick={async () => { setSyncing(true); setSyncMessage(""); try { const result = await syncExistingData(); setSyncMessage(`SYNC COMPLETE · ${result.uploaded} uploaded · ${result.downloaded} restored`); } catch (error) { setSyncMessage(error instanceof Error ? error.message : "Sync failed. Please try again."); } finally { setSyncing(false); } }}>{syncing ? "SYNCING…" : "SYNC DATA"}</button>
              <button className="sign-out-button" onClick={() => supabase.auth.signOut()}>SIGN OUT</button>
            </div>
            {syncMessage && <p className="sync-message" role="status">{syncMessage}</p>}
            <header className="home-heading">
              <p className="eyebrow">A PERSONAL UNIVERSE</p>
              <h1>LIFE IN SPACE</h1>
              <p className="home-subtitle">Every life has its own universe.</p>
            </header>
            <Universe onSelect={setActiveWorld} />
            <footer className="home-footer">
              <span>SELECT A WORLD TO ENTER</span>
              <span>01 — 04</span>
            </footer>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
