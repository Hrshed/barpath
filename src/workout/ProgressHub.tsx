import { tr } from "../i18n/index";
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
      <nav className="progress-tabs" aria-label={tr("Progress sections")}>
        <NavLink to="/progress" end>
          {tr("Graphs")}
        </NavLink>
        <NavLink to="/progress/1rm">{tr("1RM")}</NavLink>
        <NavLink to="/history">{tr("History")}</NavLink>
      </nav>
      {section === "graphs" ? (
        <Progress />
      ) : section === "history" ? (
        <History />
      ) : (
        <>
          <div className="page-heading">
            <div>
              <h1>{tr("1RM")}</h1>
            </div>
          </div>
          <OneRmLedger />
        </>
      )}
    </>
  );
}
