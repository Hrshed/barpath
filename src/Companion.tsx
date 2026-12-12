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
import { ProgressHub } from "./workout/ProgressHub";
import { Settings } from "./workout/Settings";
import App from "./App";
import { appUrl } from "./urls";
import "./styles.css";
import "./companion.css";
function Navigation() {
  const { pathname } = useLocation();
  return (
    <nav className="companion-nav" aria-label="Main navigation">
      {[
        ["/", "Today", "◷"],
        ["/plans", "Plans", "▤"],
        ["/progress", "Progress", "↗"],
        ["/settings", "Settings", "⚙"],
      ].map(([path, label, icon]) => (
        <NavLink
          key={path}
          to={path}
          end={path === "/"}
          className={({ isActive }) =>
            isActive ||
            (path === "/progress" && pathname.startsWith("/history"))
              ? "active"
              : undefined
          }
        >
          <span aria-hidden="true">{icon}</span>
          {label}
        </NavLink>
      ))}
    </nav>
  );
}
function Shell() {
  const ctx = useWorkout(),
    location = useLocation(),
    measure = location.pathname === "/measure";
  return (
    <>
      {measure ? (
        <>
          <div className="lab-back">
            <Link to="/">← Workout companion</Link>
          </div>
          <App />
          <Navigation />
        </>
      ) : (
        <div className="companion-shell">
          <header className="companion-header">
            <Link className="wordmark" to="/">
              <img src={appUrl("icon.svg")} width="32" height="32" alt="" />
              barpath<span className="companion-tag">TRAINING JOURNAL</span>
            </Link>
            <Link
              className="header-tool"
              to="/measure"
              aria-label="Velocity"
              title="Velocity tool"
            >
              〰
            </Link>
            <span className="local-state">
              <i />
              {ctx.offlineReady ? "Ready offline" : "Preparing offline files…"}
            </span>
          </header>
          <Navigation />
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
                <Route
                  path="/history"
                  element={<ProgressHub section="history" />}
                />
                <Route path="/history/:id" element={<WorkoutDetail />} />
                <Route path="/progress" element={<ProgressHub />} />
                <Route
                  path="/progress/1rm"
                  element={<ProgressHub section="1rm" />}
                />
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
