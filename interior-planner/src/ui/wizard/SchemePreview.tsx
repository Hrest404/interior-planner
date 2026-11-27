import { roomClearRect, wallLeftNormal } from '../../domain/rooms';
import type { Apartment } from '../../domain/types';
import { wallFrame } from '../../geometry/openings';

/** Небольшое превью схемы: полы, стены и проёмы из той же геометрии, что и план. */
export function SchemePreview({ apartment, label }: { apartment: Apartment; label: string }) {
  const vs = Object.values(apartment.vertices);
  const pad = 40;
  const x0 = Math.min(...vs.map((v) => v.xCm)) - pad;
  const z0 = Math.min(...vs.map((v) => v.zCm)) - pad;
  const w = Math.max(...vs.map((v) => v.xCm)) + pad - x0;
  const h = Math.max(...vs.map((v) => v.zCm)) + pad - z0;
  return (
    <svg className="scheme-preview" viewBox={`${x0} ${z0} ${w} ${h}`} role="img" aria-label={label}>
      {Object.values(apartment.rooms).map((room) => {
        const r = roomClearRect(apartment, room);
        if (!r.ok) return null;
        const c = r.value;
        return (
          <g key={room.id}>
            <rect className="scheme-floor" x={c.x0} y={c.z0} width={c.x1 - c.x0} height={c.z1 - c.z0} />
            <text className="scheme-label" x={(c.x0 + c.x1) / 2} y={(c.z0 + c.z1) / 2} textAnchor="middle" dominantBaseline="central" fontSize={Math.min(60, (c.x1 - c.x0) / 6)}>
              {room.name}
            </text>
          </g>
        );
      })}
      {Object.values(apartment.walls).map((wall) => {
        const f = wallFrame(apartment, wall.id);
        if (!f) return null;
        const t = wall.thicknessCm;
        const x = Math.min(f.origin.xCm, f.origin.xCm + f.u.xCm * f.length) - t / 2;
        const y = Math.min(f.origin.zCm, f.origin.zCm + f.u.zCm * f.length) - t / 2;
        const ww = Math.abs(f.u.xCm) * f.length + t;
        const hh = Math.abs(f.u.zCm) * f.length + t;
        return <rect key={wall.id} className="scheme-wall" x={x} y={y} width={ww} height={hh} />;
      })}
      {Object.values(apartment.openings).map((o) => {
        const wall = apartment.walls[o.wallId];
        const f = wallFrame(apartment, o.wallId);
        const n = wall && wallLeftNormal(apartment, wall);
        if (!wall || !f || !n) return null;
        const h2 = wall.thicknessCm / 2 + 1;
        const p = (t: number, d: number) => `${f.origin.xCm + f.u.xCm * t + n.xCm * d},${f.origin.zCm + f.u.zCm * t + n.zCm * d}`;
        const t0 = o.offsetCm;
        const t1 = o.offsetCm + o.widthCm;
        return <polygon key={o.id} className={o.kind === 'door' ? 'scheme-door' : 'scheme-window'} points={`${p(t0, h2)} ${p(t1, h2)} ${p(t1, -h2)} ${p(t0, -h2)}`} />;
      })}
    </svg>
  );
}
