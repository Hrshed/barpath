import { useLocale, tr } from "../i18n/index";
import { useEffect, useRef } from "react";
import {
  Chart,
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  Filler,
} from "chart.js";
import type { VelocitySample } from "../types";
Chart.register(
  LinearScale,
  LineController,
  LineElement,
  PointElement,
  Tooltip,
  Filler,
);
export function VelocityChart({
  samples,
  compact = false,
}: {
  samples: VelocitySample[];
  compact?: boolean;
}) {
  const language = useLocale();
  const canvas = useRef<HTMLCanvasElement>(null);
  const chart = useRef<Chart<"line"> | null>(null);
  useEffect(() => {
    if (!canvas.current) return;
    chart.current = new Chart(canvas.current, {
      type: "line",
      data: {
        datasets: [
          {
            data: [],
            borderColor: "#5d7d37",
            backgroundColor: "#cfe5af38",
            borderWidth: 2,
            pointRadius: 0,
            fill: "origin",
            spanGaps: false,
          },
        ],
      },
      options: {
        animation: false,
        responsive: true,
        maintainAspectRatio: false,
        parsing: false,
        normalized: true,
        plugins: {
          legend: { display: false },
          tooltip: {
            enabled: true,
            displayColors: false,
            callbacks: { label: (ctx) => `${ctx.parsed.y?.toFixed(2)} m/s` },
          },
        },
        scales: {
          x: {
            type: "linear",
            grid: { display: false },
            border: { display: false },
            ticks: { maxTicksLimit: 6, color: "#8a9188", font: { size: 10 } },
            title: {
              display: !compact,
              text: tr("TIME / s"),
              color: "#8a9188",
              font: { size: 9 },
            },
          },
          y: {
            type: "linear",
            suggestedMin: -0.2,
            suggestedMax: 0.6,
            border: { display: false },
            grid: { color: "#e8eae2" },
            ticks: { maxTicksLimit: 5, color: "#8a9188", font: { size: 10 } },
            title: {
              display: !compact,
              text: tr("VERTICAL VELOCITY / m/s"),
              color: "#8a9188",
              font: { size: 9 },
            },
          },
        },
      },
    });
    return () => {
      chart.current?.destroy();
      chart.current = null;
    };
  }, [compact, language]);
  useEffect(() => {
    if (!chart.current) return;
    chart.current.data.datasets[0].data = samples.map((s) => ({
      x: s.time,
      y: s.valid ? s.velocityMps : null,
    })) as never;
    chart.current.update("none");
  }, [samples, language]);
  return (
    <div className={`velocity-chart ${compact ? "compact" : ""}`}>
      <canvas
        ref={canvas}
        aria-label={tr("Vertical velocity over time")}
        role="img"
      />
    </div>
  );
}
