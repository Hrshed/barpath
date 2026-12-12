import { applyLanguage, tr } from "../i18n/index";
import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useRegisterSW } from "virtual:pwa-register/react";
import { useIsolation } from "../capture/useIsolation";
import { builtInExercises } from "./schema";
import { readCompanion, recoverRecordings } from "./repository";
import { defaultSettings } from "./types";
type Data = Awaited<ReturnType<typeof readCompanion>>;
const empty: Data = {
  programs: [],
  workouts: [],
  attempts: [],
  exercises: builtInExercises,
  settings: defaultSettings,
  recordings: [],
};
interface State extends Data {
  loading: boolean;
  error: string;
  setError: (s: string) => void;
  refresh: () => Promise<void>;
  act: <T>(task: () => Promise<T>) => Promise<T | undefined>;
  captureBusy: boolean;
  setCaptureBusy: (b: boolean) => void;
  offlineReady: boolean;
  needRefresh: boolean;
  canUpdate: boolean;
  updateApp: () => void;
}
const Context = createContext<State | null>(null);
export function WorkoutProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState(empty),
    [loading, setLoading] = useState(true),
    [error, setError] = useState("");
  const [captureBusy, setCaptureBusy] = useState(false),
    [cached, setCached] = useState(false);
  const sequence = useRef(0);
  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisterError(error) {
      setError(`Offline files could not be prepared: ${String(error)}`);
    },
  });
  useEffect(() => {
    const changed = () => applyLanguage(data.settings.language ?? "auto");
    window.addEventListener("languagechange", changed);
    return () => window.removeEventListener("languagechange", changed);
  }, [data.settings.language]);
  const active = data.workouts.some((w) => w.status === "active");
  const canUpdate = !loading && !active && !captureBusy;
  useIsolation(canUpdate);
  async function refresh() {
    const n = ++sequence.current;
    const next = await readCompanion();
    applyLanguage(next.settings.language ?? "auto");
    if (n === sequence.current) setData(next);
  }
  async function act<T>(task: () => Promise<T>): Promise<T | undefined> {
    try {
      const result = await task();
      await refresh();
      setError("");
      return result;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      return undefined;
    }
  }
  useEffect(() => {
    let disposed = false;
    const blocked = () =>
      setError(
        "An older Barpath tab is holding the database open. Close older tabs, then reopen this app. Your saved data has not been deleted.",
      );
    window.addEventListener("barpath-storage-blocked", blocked);
    void recoverRecordings()
      .then(refresh)
      .catch((e) => setError(`Local storage: ${String(e)}`))
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    if ("serviceWorker" in navigator)
      void navigator.serviceWorker.ready.then(() => {
        if (!disposed) setCached(true);
      });
    return () => {
      disposed = true;
      window.removeEventListener("barpath-storage-blocked", blocked);
    };
  }, []);
  return (
    <Context.Provider
      value={{
        ...data,
        loading,
        error,
        setError,
        refresh,
        act,
        captureBusy,
        setCaptureBusy,
        offlineReady: offlineReady || cached,
        needRefresh,
        canUpdate,
        updateApp: () => {
          if (canUpdate) void updateServiceWorker(true);
        },
      }}
    >
      {children}
    </Context.Provider>
  );
}
export function useWorkout() {
  const value = useContext(Context);
  if (!value) throw new Error("WorkoutProvider is missing.");
  return value;
}
