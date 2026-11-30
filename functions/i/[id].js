/**
 * GET /i/:id — shareable OG preview page for one incident.
 *
 * Social/WhatsApp cards need server-rendered meta tags; the SPA is static.
 * This Page Function renders title + summary for the card, then forwards the
 * visitor to the map's deep link `/?id=<id>` which opens the popup.
 * Content is immutable per id, so it caches long at the edge.
 */
const xesc = (v) =>
  String(v ?? '')
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

export async function onRequestGet(ctx) {
  const { DB } = ctx.env;
  const { params, request } = ctx;
  const id = String(params.id || '');
  const origin = new URL(request.url).origin;

  if (!DB || !/^\d+$/.test(id)) {
    return htmlPage(`<!DOCTYPE html><html lang="id"><body><p>Insiden tidak ditemukan.</p><p><a href="/">Kembali ke peta</a></p></body></html>`, 'noindex, nofollow', 404);
  }

  try {
    const row = await DB.prepare(`
      SELECT id, cat, date, title, loc, province, kabupaten, victims, deaths, note
      FROM incidents WHERE id = ?1
    `).bind(id).first();

    if (!row) {
      return htmlPage(`<!DOCTYPE html><html lang="id"><body><p>Insiden tidak ditemukan.</p><p><a href="/">Kembali ke peta</a></p></body></html>`, 'noindex, nofollow', 404);
    }

    const place = [row.kabupaten, row.province].filter(Boolean).join(', ');
    const bits = [];
    if (place) bits.push(place);
    if (row.loc) bits.push(row.loc);
    if (row.victims) bits.push(`${row.victims} korban`);
    if (row.deaths) bits.push(`${row.deaths} korban jiwa`);
    if (row.date) bits.push(row.date);
    const summary = bits.join(' · ') || 'Insiden program Makan Bergizi Gratis';

    const body = `<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<meta name="robots" content="noindex, follow"/>
<title>${xesc(row.title || 'Insiden MBG')} — MBG Monitor</title>
<meta name="description" content="${xesc(summary)}"/>
<meta property="og:type" content="article"/>
<meta property="og:site_name" content="MBG Monitor"/>
<meta property="og:title" content="${xesc(row.title || 'Insiden MBG')}"/>
<meta property="og:description" content="${xesc(summary)}"/>
<meta property="og:url" content="${xesc(origin)}/i/${xesc(row.id)}"/>
<meta name="twitter:card" content="summary"/>
<script>location.replace(${JSON.stringify(`/?id=${encodeURIComponent(row.id)}`)});</script>
<noscript><meta http-equiv="refresh" content="0;url=${xesc(`/?id=${row.id}`)}"/><p><a href="${xesc(`/?id=${row.id}`)}">Buka di peta</a></p></noscript>
</head>
<body>
<p>Memuat peta…</p>
<p><a href="${xesc(`/?id=${row.id}`)}">Buka di peta</a></p>
</body>
</html>`;
    return htmlPage(body, 'public, max-age=3600, stale-while-revalidate=86400');
  } catch (err) {
    return htmlPage(`<!DOCTYPE html><html lang="id"><body><p>Terjadi kesalahan: ${xesc(err.message)}</p><p><a href="/">Kembali ke peta</a></p></body></html>`, 'noindex, nofollow', 500);
  }
}

function htmlPage(body, cacheControl, status = 200) {
  return new Response(body, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': cacheControl,
    },
  });
}
