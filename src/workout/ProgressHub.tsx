import { NavLink } from "react-router-dom";
import { Progress, OneRmLedger } from "./Progress";
import { History } from "./WorkoutDetail";
export function ProgressHub({
  section = "graphs",
}: {
  section?: "graphs" | "1rm" | "history";
}) {
  return (
    <>
      <nav className="progress-tabs" aria-label="Progress sections">
        <NavLink to="/progress" end>
          Graphs
        </NavLink>
        <NavLink to="/progress/1rm">1RM</NavLink>
        <NavLink to="/history">History</NavLink>
      </nav>
      {section === "graphs" ? (
        <Progress />
      ) : section === "history" ? (
        <History />
      ) : (
        <>
          <div className="page-heading">
            <div>
              <h1>1RM</h1>
            </div>
          </div>
          <OneRmLedger />
        </>
      )}
    </>
  );
}
