import {
  donutDash,
  lineChartPoints,
  niceChartMax,
  pointsAttr,
} from "@shared/admin-charts";

type Dia = {
  fecha: string;
  emitidos: number;
  atendidos: number;
};

function shortDate(fecha: string): string {
  const parts = fecha.split("-");
  if (parts.length !== 3) return fecha;
  return `${parts[2]}/${parts[1]}`;
}

/** Tendencia del histórico: emitidos vs atendidos por día (SVG liviano, sin librerías). */
export function TrendChart({ dias }: { dias: Dia[] }) {
  const W = 640;
  const H = 190;
  const padX = 34;
  const padY = 20;
  const innerW = W - padX * 2;
  const innerH = H - padY * 2;

  const emitidos = dias.map((d) => d.emitidos);
  const atendidos = dias.map((d) => d.atendidos);
  const max = niceChartMax([...emitidos, ...atendidos]);
  const ptsE = lineChartPoints(emitidos, {
    width: W,
    height: H,
    padX,
    padY,
    max,
  });
  const ptsA = lineChartPoints(atendidos, {
    width: W,
    height: H,
    padX,
    padY,
    max,
  });
  const baseY = H - padY;
  const midY = padY + innerH / 2;
  const labelEvery = dias.length <= 8 ? 1 : Math.ceil(dias.length / 6);
  const r = dias.length > 12 ? 2 : 3.2;
  const totalE = emitidos.reduce((a, b) => a + b, 0);
  const totalA = atendidos.reduce((a, b) => a + b, 0);

  return (
    <div className="ad-chart">
      <div className="ad-legend">
        <span>
          <i className="ad-dot brand" /> Emitidos ({totalE})
        </span>
        <span>
          <i className="ad-dot grey" /> Atendidos ({totalA})
        </span>
      </div>
      <svg
        className="ad-chart-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Tendencia de los últimos ${dias.length} días: ${totalE} emitidos y ${totalA} atendidos`}
      >
        <line
          x1={padX}
          y1={padY}
          x2={W - padX}
          y2={padY}
          className="ad-chart-grid"
        />
        <line
          x1={padX}
          y1={midY}
          x2={W - padX}
          y2={midY}
          className="ad-chart-grid"
        />
        <line
          x1={padX}
          y1={baseY}
          x2={W - padX}
          y2={baseY}
          className="ad-chart-axis"
        />
        <text x={padX - 8} y={padY + 4} textAnchor="end" className="ad-chart-tick">
          {max}
        </text>
        <text x={padX - 8} y={midY + 4} textAnchor="end" className="ad-chart-tick">
          {max / 2}
        </text>
        <text x={padX - 8} y={baseY + 4} textAnchor="end" className="ad-chart-tick">
          0
        </text>

        <polyline
          points={pointsAttr(ptsE)}
          className="ad-chart-line brand"
          fill="none"
        />
        <polyline
          points={pointsAttr(ptsA)}
          className="ad-chart-line grey"
          fill="none"
        />

        {ptsE.map((p, i) => (
          <circle
            key={`e-${dias[i]!.fecha}`}
            cx={p.x}
            cy={p.y}
            r={r}
            className="ad-chart-dot brand"
          >
            <title>
              {dias[i]!.fecha}: {dias[i]!.emitidos} emitidos,{" "}
              {dias[i]!.atendidos} atendidos
            </title>
          </circle>
        ))}
        {ptsA.map((p, i) => (
          <circle
            key={`a-${dias[i]!.fecha}`}
            cx={p.x}
            cy={p.y}
            r={r}
            className="ad-chart-dot grey"
          />
        ))}

        {dias.map((d, i) => {
          if (i % labelEvery !== 0 && i !== dias.length - 1) return null;
          const x =
            dias.length === 1
              ? W / 2
              : padX + (i / (dias.length - 1)) * innerW;
          return (
            <text
              key={`x-${d.fecha}`}
              x={x}
              y={H - 5}
              textAnchor="middle"
              className="ad-chart-tick"
            >
              {shortDate(d.fecha)}
            </text>
          );
        })}
      </svg>
    </div>
  );
}

/** Donut de atendidos por área (Secretaría vs Extracción). */
export function AreaDonut({
  secretaria,
  extraccion,
}: {
  secretaria: number;
  extraccion: number;
}) {
  const total = secretaria + extraccion;
  const R = 40;
  const C = 2 * Math.PI * R;
  const dashS = donutDash(secretaria, total, C);
  const dashE = donutDash(extraccion, total, C);

  return (
    <div className="ad-donut-wrap">
      <svg
        viewBox="0 0 110 110"
        className="ad-donut"
        role="img"
        aria-label={`Atendidos por área: Secretaría ${secretaria}, Extracción ${extraccion}`}
      >
        <circle
          cx="55"
          cy="55"
          r={R}
          className="ad-donut-track"
          fill="none"
          strokeWidth="14"
        />
        {total > 0 ? (
          <>
            <circle
              cx="55"
              cy="55"
              r={R}
              className="ad-donut-seg brand"
              fill="none"
              strokeWidth="14"
              strokeDasharray={`${dashS} ${C - dashS}`}
              strokeDashoffset="0"
              transform="rotate(-90 55 55)"
            />
            <circle
              cx="55"
              cy="55"
              r={R}
              className="ad-donut-seg grey"
              fill="none"
              strokeWidth="14"
              strokeDasharray={`${dashE} ${C - dashE}`}
              strokeDashoffset={-dashS}
              transform="rotate(-90 55 55)"
            />
          </>
        ) : null}
        <text
          x="55"
          y="51"
          textAnchor="middle"
          className="ad-donut-num"
        >
          {total}
        </text>
        <text
          x="55"
          y="68"
          textAnchor="middle"
          className="ad-donut-lbl"
        >
          atendidos
        </text>
      </svg>
      <div className="ad-donut-legend">
        <div>
          <i className="ad-dot brand" /> Secretaría{" "}
          <strong>
            {secretaria}
            {total > 0 ? ` · ${Math.round((secretaria / total) * 100)}%` : ""}
          </strong>
        </div>
        <div>
          <i className="ad-dot grey" /> Extracción{" "}
          <strong>
            {extraccion}
            {total > 0 ? ` · ${Math.round((extraccion / total) * 100)}%` : ""}
          </strong>
        </div>
      </div>
    </div>
  );
}
