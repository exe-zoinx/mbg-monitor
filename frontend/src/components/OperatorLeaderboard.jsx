import { useMemo, useState } from 'react';
import { fmtNum } from '../lib/constants';
import { casesForSppg } from '../lib/links';

/**
 * Operator leaderboard — which yayasan/PT run the most kitchens, and how many of
 * their kitchens have been named in poisoning cases. Pure derivation from the
 * link index already in memory; no new network or payload.
 */
export default function OperatorLeaderboard({ linkIndex }) {
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => {
    const byOp = new Map();
    for (const [id, owner] of (linkIndex?.bySppg || [])) {
      const op = owner?.operators?.[0];
      if (!op?.name) continue;
      const name = op.name;
      const r = byOp.get(name) || { name, kitchens: 0, accused: 0, sources: op.source_type };
      r.kitchens++;
      // count accused kitchens: any case linked to this sppg id
      if (linkIndex?.cases?.some(c => String(c.sppg_id) === id)) r.accused++;
      byOp.set(name, r);
    }
    return [...byOp.values()]
      .sort((a, b) => (b.accused - a.accused) || (b.kitchens - a.kitchens))
      .slice(0, 20);
  }, [linkIndex]);

  if (!linkIndex?.bySppg?.size) return null;

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        title="Yayasan/penyelenggara dengan dapur terbanyak dan yang tersangkut kasus"
        style={{
          fontFamily: 'var(--mo)', fontSize: 9, padding: '3px 8px', borderRadius: 10,
          cursor: 'pointer', border: '1px solid var(--bd2)', background: 'var(--sf2)',
          color: 'var(--mu)', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 4,
        }}
      >
        <span>🏆</span> Top operator
      </button>
      {open && (
        <div
          onClick={() => setOpen(false)}
          style={{
            position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(0,0,0,0.55)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 'min(460px, 92vw)', maxHeight: '80vh', overflow: 'auto',
              background: 'var(--sf)', border: '1px solid var(--bd)', borderRadius: 10,
              padding: '14px 16px', color: 'var(--tx)', fontFamily: 'var(--fn)',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
              <div style={{ fontFamily: 'var(--mo)', fontSize: 11, fontWeight: 700 }}>Operator dengan dapur terbanyak</div>
              <button onClick={() => setOpen(false)} style={{ background: 'none', border: 'none', color: 'var(--mu)', cursor: 'pointer', fontSize: 16, lineHeight: 1 }}>×</button>
            </div>
            <div style={{ fontFamily: 'var(--mo)', fontSize: 9, color: 'var(--mu)', marginBottom: 10, lineHeight: 1.5 }}>
              Diurutkan berdasarkan jumlah dapur yang pernah disebut dalam kasus keracunan, lalu jumlah dapur total. Sumber: BGN roster + pemberitaan.
            </div>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontFamily: 'var(--mo)', fontSize: 10 }}>
              <thead>
                <tr style={{ color: 'var(--mu)', textAlign: 'left' }}>
                  <th style={{ padding: '4px 6px' }}>Operator / yayasan</th>
                  <th style={{ padding: '4px 6px', textAlign: 'right' }}>Dapur</th>
                  <th style={{ padding: '4px 6px', textAlign: 'right' }}>Tersangkut</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(r => (
                  <tr key={r.name} style={{ borderTop: '1px solid var(--bd)' }}>
                    <td style={{ padding: '4px 6px' }}>
                      {r.name}
                      <span style={{ color: 'var(--mu)', fontSize: 8, marginLeft: 4 }}>
                        {r.sources === 'bgn_roster' ? 'BGN' : 'artikel'}
                      </span>
                    </td>
                    <td style={{ padding: '4px 6px', textAlign: 'right' }}>{fmtNum(r.kitchens)}</td>
                    <td style={{ padding: '4px 6px', textAlign: 'right', color: r.accused ? 'var(--red)' : 'var(--mu)', fontWeight: r.accused ? 700 : 400 }}>
                      {r.accused ? `⚠ ${r.accused}` : '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
