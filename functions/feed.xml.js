/**
 * GET /feed.xml — Atom feed of the latest MBG incidents (poisoning focus).
 *
 * Lets journalists/monitors subscribe in any newsreader and get every new
 * incident the crawler records, without polling the map. Rows come straight
 * from D1 (same source as /api/data), newest first, capped at 60 so the
 * document stays small. Cached 5 min at the edge.
 */
const LIMIT = 60;

const xesc = (v) =>
  String(v ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

function isoDate(d) {
  const t = Date.parse(d);
  return Number.isFinite(t) ? new Date(t).toISOString() : new Date(0).toISOString();
}

/** `schools_list` is a JSON array of names ("[]" when absent); legacy rows hold free text. */
function schoolNames(raw) {
  if (!raw) return '';
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) return arr.filter(Boolean).slice(0, 3).join(', ');
  } catch { /* free text */ }
  return String(raw).startsWith('[') ? '' : String(raw);
}

export async function onRequestGet(ctx) {
  const { DB } = ctx.env;
  const origin = new URL(ctx.request.url).origin;
  if (!DB) return new Response('D1 not bound', { status: 503 });

  try {
    // Mirror useIncidents' sort: only ISO dates sort correctly; free-text dates
    // ("Tidak Disebutkan", "7 S/d 9 Mei 2025") would land at epoch, so exclude
    // them — same as the app, which pushes them to the bottom of the list.
    const res = await DB.prepare(`
      SELECT id, cat, date, title, loc, province, kabupaten, victims, deaths,
             url, source_url, schools_list, note
      FROM incidents
      WHERE date GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]*'
      ORDER BY date DESC, id DESC
      LIMIT ${LIMIT}
    `).all();

    const rows = res.results || [];
    const updated = rows.length ? isoDate(rows[0].date) : new Date().toISOString();

    const entries = rows.map((r) => {
      const link = /^https?:\/\//i.test(r.url || '') ? r.url.trim()
        : /^https?:\/\//i.test(r.source_url || '') ? r.source_url.trim()
        : `${origin}/?id=${encodeURIComponent(r.id)}`;
      const bits = [];
      const place = [r.kabupaten, r.province].filter(Boolean).join(', ');
      if (place) bits.push(place);
      if (r.loc) bits.push(r.loc);
      if (r.victims) bits.push(`${r.victims} korban`);
      if (r.deaths) bits.push(`${r.deaths} jiwa`);
      const schools = schoolNames(r.schools_list);
      if (schools) bits.push(schools);
      if (r.note) bits.push(r.note);
      const summary = bits.join(' · ');
      return `  <entry>
    <id>urn:mbg-monitor:incident:${xesc(r.id)}</id>
    <title>${xesc(r.title || `${r.cat || 'insiden'} — ${place || 'Indonesia'}`)}</title>
    <link href="${xesc(link)}" rel="alternate"/>
    <published>${isoDate(r.date)}</published>
    <updated>${isoDate(r.date)}</updated>
    <category term="${xesc(r.cat || 'lainnya')}"/>
    <summary>${xesc(summary.slice(0, 600))}</summary>
  </entry>`;
    });

    const xml = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <id>${xesc(origin)}/feed.xml</id>
  <title>MBG Monitor — Insiden Terbaru</title>
  <subtitle>Insiden terkait program Makan Bergizi Gratis: keracunan, korban jiwa, SPPG, sensor, dan anggaran. Sumber terbuka JejakMBG.</subtitle>
  <link href="${xesc(origin)}/feed.xml" rel="self"/>
  <link href="${xesc(origin)}/" rel="alternate"/>
  <icon>${xesc(origin)}/favicon.svg</icon>
  <updated>${updated}</updated>
  <generator uri="${xesc(origin)}">MBG Monitor</generator>
${entries.join('\n')}
</feed>
`;

    return new Response(xml, {
      headers: {
        'Content-Type': 'application/atom+xml; charset=utf-8',
        'Cache-Control': 'public, max-age=300, stale-while-revalidate=600',
      },
    });
  } catch (err) {
    return new Response(`feed error: ${err.message}`, { status: 500 });
  }
}
