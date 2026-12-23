import { formatCurrency } from '../data/appStore';

interface ChartPoint {
  label: string;
  receita: number;
  despesa: number;
}

export function RevenueChart({ data }: { data: ChartPoint[] }) {
  const maxVal = Math.max(
    100,
    ...data.flatMap((d) => [d.receita, d.despesa])
  );

  const width = 640;
  const height = 220;
  const padLeft = 56;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 34;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const slotW = data.length > 0 ? chartW / data.length : chartW;
  const barW = Math.max(8, Math.min(22, slotW * 0.28));

  const gridLines = [0, 0.25, 0.5, 0.75, 1];

  return (
    <div className="scroll-strip w-full min-w-0 max-w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-auto w-full min-w-[380px]"
        role="img"
        aria-label="Gráfico comparativo de receitas e despesas"
      >
        {gridLines.map((ratio) => {
          const y = padTop + chartH * (1 - ratio);
          return (
            <g key={ratio}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke="rgba(255,255,255,0.08)"
                strokeDasharray={ratio === 0 ? undefined : '3 4'}
                strokeWidth={0.8}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                fill="#A09D96"
                fontSize={10}
                className="tabular-nums"
              >
                {Math.round(maxVal * ratio)}
              </text>
            </g>
          );
        })}

        {data.map((point, idx) => {
          const cx = padLeft + idx * slotW + slotW / 2;
          const rH = (point.receita / maxVal) * chartH;
          const dH = (point.despesa / maxVal) * chartH;
          return (
            <g key={point.label}>
              <rect
                x={cx - barW - 2}
                y={padTop + chartH - rH}
                width={barW}
                height={Math.max(2, rH)}
                rx={3}
                fill="#E2C480"
              >
                <title>{`${point.label} · Receita: ${formatCurrency(point.receita)}`}</title>
              </rect>
              <rect
                x={cx + 2}
                y={padTop + chartH - dH}
                width={barW}
                height={Math.max(2, dH)}
                rx={3}
                fill="#5E5A58"
              >
                <title>{`${point.label} · Despesa: ${formatCurrency(point.despesa)}`}</title>
              </rect>
              <text
                x={cx}
                y={height - 12}
                textAnchor="middle"
                fill="#A09D96"
                fontSize={10}
              >
                {point.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="mt-3 flex flex-wrap items-center gap-6 text-xs text-[#A09D96]">
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#E2C480]" />
          Receitas
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-[#5E5A58]" />
          Despesas
        </span>
      </div>
    </div>
  );
}
