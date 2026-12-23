'use client';

import { useState } from 'react';
import { TimeChart, type ChartSeries } from './TimeChart';

export function ChargeChart({ power, soc }: { power: ChartSeries[]; soc: ChartSeries[] }) {
  const [mode, setMode] = useState<'power' | 'soc'>('power');
  const hasPower = power.some((series) => series.points.length > 1);
  const hasSoc = soc.some((series) => series.points.length > 1);

  if (!hasPower && !hasSoc) {
    return <div className="empty">Bu oturumda grafik için yeterli örnek yok.</div>;
  }

  return (
    <div>
      <div className="row between" style={{ marginBottom: 10 }}>
        <div className="chips">
          <button
            type="button"
            className={`chip ${mode === 'power' ? 'active' : ''}`}
            onClick={() => setMode('power')}
            disabled={!hasPower}
          >
            Güç
          </button>
          <button
            type="button"
            className={`chip ${mode === 'soc' ? 'active' : ''}`}
            onClick={() => setMode('soc')}
            disabled={!hasSoc}
          >
            SOC
          </button>
        </div>
      </div>
      {mode === 'power' || !hasSoc ? (
        <TimeChart series={power} unit="kW" decimals={1} height={250} />
      ) : (
        <TimeChart series={soc} unit="%" decimals={0} height={250} />
      )}
    </div>
  );
}
