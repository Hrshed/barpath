import {
  HashRouter,
  Link,
  NavLink,
  Route,
  Routes,
  useLocation,
} from "react-router-dom";
import { WorkoutProvider, useWorkout } from "./workout/context";
import { Today } from "./workout/Today";
import { Plans } from "./workout/Plans";
import { History, WorkoutDetail } from "./workout/WorkoutDetail";
import { Progress } from "./workout/Progress";
import { Settings } from "./workout/Settings";
import App from "./App";
import { appUrl } from "./urls";
import "./styles.css";
import "./companion.css";
function Shell() {
  const ctx = useWorkout(),
    location = useLocation(),
    measure = location.pathname === "/measure";
  return (
    <>
      {measure ? (
        <>
          <div className="lab-back">
            <Link
              to="/"
              onClick={(e) => {
                if (ctx.captureBusy) e.preventDefault();
              }}
              aria-disabled={ctx.captureBusy}
            >
              ← Workout companion
            </Link>
          </div>
          <App />
        </>
      ) : (
        <div className="companion-shell">
          <header className="companion-header">
            <Link className="wordmark" to="/">
              <img src={appUrl("icon.svg")} width="32" height="32" alt="" />
              barpath<span className="companion-tag">TRAINING JOURNAL</span>
            </Link>
            <span className="local-state">
              <i />
              {ctx.offlineReady ? "Ready offline" : "Preparing offline files…"}
            </span>
          </header>
          <nav className="companion-nav" aria-label="Main navigation">
            {[
              ["/", "Today", "◷"],
              ["/plans", "Plans", "▤"],
              ["/history", "History", "↺"],
              ["/progress", "Progress", "↗"],
              ["/settings", "Settings", "⚙"],
            ].map(([path, label, icon]) => (
              <NavLink key={path} to={path} end={path === "/"}>
                <span aria-hidden="true">{icon}</span>
                {label}
              </NavLink>
            ))}
          </nav>
          <main className="companion-main">
            {location.pathname !== "/" &&
              ctx.workouts.some((w) => w.status === "active") && (
                <Link className="card" to="/">
                  Workout in progress · Resume training →
                </Link>
              )}
            {ctx.error && (
              <div className="global-error" role="alert">
                <p>{ctx.error}</p>
                <button
                  className="text-button"
                  onClick={() => ctx.setError("")}
                >
                  Dismiss
                </button>
              </div>
            )}
            {ctx.needRefresh && (
              <div className="update-banner">
                <p>
                  {ctx.canUpdate
                    ? "An app update is ready. Your saved data will stay in place."
                    : "An app update is ready. Finish or cancel your workout before installing it."}
                </p>
                <button
                  className="button small"
                  disabled={!ctx.canUpdate}
                  onClick={ctx.updateApp}
                >
                  Update app
                </button>
              </div>
            )}
            {ctx.loading ? (
              <p role="status" className="empty-state">
                Opening your training journal…
              </p>
            ) : (
              <Routes>
                <Route path="/" element={<Today />} />
                <Route path="/plans" element={<Plans />} />
                <Route path="/history" element={<History />} />
                <Route path="/history/:id" element={<WorkoutDetail />} />
                <Route path="/progress" element={<Progress />} />
                <Route path="/settings" element={<Settings />} />
                <Route path="*" element={<Today />} />
              </Routes>
            )}
          </main>
          <footer className="companion-footer">
            <span>BUILT FOR YOUR NEXT REP</span>
            <span>LOCAL STORAGE · NO ACCOUNT</span>
          </footer>
        </div>
      )}
    </>
  );
}
export default function Companion() {
  return (
    <HashRouter>
      <WorkoutProvider>
        <Shell />
      </WorkoutProvider>
    </HashRouter>
  );
}
