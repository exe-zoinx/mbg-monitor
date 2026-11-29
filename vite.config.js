import { readFileSync, copyFileSync, writeFileSync, mkdirSync } from 'fs';
import react from '@vitejs/plugin-react';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { defineConfig } from 'vite';

const __dirname = dirname(fileURLToPath(import.meta.url));


// Indonesian month names → numeric
const IND_MONTHS = {
  'januari':'01','februari':'02','maret':'03','april':'04',
  'mei':'05','juni':'06','juli':'07','agustus':'08',
  'september':'09','oktober':'10','november':'11','desember':'12',
};

function normalizeDate(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const s = raw.trim();
  // Already YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  // "Tidak Disebutkan" or empty
  if (/tidak\s+disebutkan|tidak\s+ada/i.test(s) || !s) return '';
  // "7 S/d 9 Mei 2025" → take first day
  const rangeMatch = s.match(/^(\d{1,2})\s+S\/d\s+\d{1,2}\s+(\w+)\s+(\d{4})/i);
  if (rangeMatch) {
    const m = IND_MONTHS[rangeMatch[2].toLowerCase()];
    if (m) return `${rangeMatch[3]}-${m}-${rangeMatch[1].padStart(2,'0')}`;
  }
  // "Agustus 2025" — month + year only → 1st of month
  const monthYearMatch = s.match(/^(\w+)\s+(\d{4})$/);
  if (monthYearMatch) {
    const m = IND_MONTHS[monthYearMatch[1].toLowerCase()];
    if (m) return `${monthYearMatch[2]}-${m}-01`;
  }
  // "7 Mei 2025" — standard Indonesian date
  const dateMatch = s.match(/^(\d{1,2})\s+(\w+)\s+(\d{4})$/);
  if (dateMatch) {
    const m = IND_MONTHS[dateMatch[2].toLowerCase()];
    if (m) return `${dateMatch[3]}-${m}-${dateMatch[1].padStart(2,'0')}`;
  }
  // Fallback: try Date parse
  const d = new Date(s);
  if (!isNaN(d.getTime())) return d.toISOString().slice(0, 10);
  return '';
}

// `data/sppg_links.json` carries ~30 fields per case for offline analysis;
// the frontend reads 16 of them. Projecting here cuts the shipped payload by
// ~70% (556 KB → 167 KB) without touching the source file other tools use.
const CASE_FIELDS = [
  'incident_key', 'sppg_lat', 'sppg_lng', 'sppg_id', 'sppg_nama', 'sppg_distance_km',
  'match_confidence', 'operator', 'kitchen_label', 'link_confidence', 'link_basis',
  'event_date', 'school_or_site',
];

function slimCase(c) {
  const out = {};
  for (const k of CASE_FIELDS) if (c[k] != null && c[k] !== '') out[k] = c[k];
  if (c.operator_sources?.length) out.operator_sources = c.operator_sources.slice(0, 1);
  if (c.sources?.length) {
    out.sources = c.sources.slice(0, 1)
      .map(s => ({ url: s.url, outlet: s.outlet }))
      .filter(s => s.url);
  }
  return out;
}

function slimOwner(o) {
  if (!o) return null;
  const op = o.operators?.[0];
  return {
    sppg_id: o.sppg_id,
    nama: o.nama,
    kabupaten: o.kabupaten,
    provinsi: o.provinsi,
    case_ids: o.case_ids,
    operators: op ? [{
      name: op.name,
      source_type: op.source_type,
      site_shared: op.site_shared,
      sources: (op.sources || []).slice(0, 1).map(s => ({
        url: s.url, outlet: s.outlet, url_archive: s.url_archive,
      })),
    }] : [],
  };
}

function slimLinks(doc) {
  return {
    generated_at: doc.generated_at,
    attribution: doc.attribution,
    meta: doc.meta,
    sppg: Object.fromEntries(Object.entries(doc.sppg || {}).map(([k, v]) => [k, slimOwner(v)])),
    cases: (doc.cases || []).map(slimCase),
  };
}

function copyCloudflareFiles() {
  return {
    name: 'copy-cloudflare-files',
    closeBundle() {
      try {
        mkdirSync(resolve('dist/data'), { recursive: true });
        copyFileSync(resolve('data/sppg.json'), resolve('dist/data/sppg.json'));
        const links = JSON.parse(readFileSync(resolve('data/sppg_links.json'), 'utf8'));
        writeFileSync(resolve('dist/data/sppg_links.json'), JSON.stringify(slimLinks(links)));
        copyFileSync(resolve('_headers'), resolve('dist/_headers'));
        copyFileSync(resolve('_redirects'), resolve('dist/_redirects'));
      } catch (e) {
        console.warn('Could not copy Cloudflare files:', e.message);
      }
    },
  };
}

/**
 * Local dev: serve /api/data from wiki_incidents.json only.
 * Mirrors production Pages Function (functions/api/data.js) without D1/KV.
 */
function serveLocalData() {
  let wikiCache = null;

  return {
    name: 'serve-local-data',
    configureServer(server) {
      server.middlewares.use('/api/data', (_req, res) => {
        try {
          if (!wikiCache) {
            const raw = readFileSync(
              resolve(__dirname, 'data/wiki_incidents.json'), 'utf-8'
            );
            wikiCache = JSON.parse(raw);
          }

          const wikiIncidents = wikiCache.incidents.map((inc, i) => ({
            id: 9000 + i,
            cat: inc.cat || 'keracunan',
            date: normalizeDate(inc.date),
            lat: inc.lat ?? null,
            lng: inc.lng ?? null,
            title: inc.title || inc.school || inc.loc || 'Tidak disebutkan',
            loc: inc.loc || inc.kabupaten || inc.province || '',
            victims: inc.victims ?? 0,
            deaths: inc.deaths ?? 0,
            note: inc.note || '',
            source: inc.source || 'Wikipedia',
            source_url: inc.source_url || '',
            url: inc.source_url || inc.url || '',
            school: inc.school || '',
            province: inc.province || '',
            kabupaten: inc.kabupaten || '',
            schools_list: inc.schools_list || [],
            is_baseline: 0,
          }));

          const merged = wikiIncidents;

          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.end(JSON.stringify({
            ok: true,
            incidents: merged,
            stats: null,
            meta: {
              refreshed_at: new Date().toISOString(),
              source: 'local-wiki',
              provider: 'local-dev',
            },
          }));
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'LOCAL_DATA_ERROR', message: err.message }));
        }
      });

      server.middlewares.use('/api/sppg', (_req, res) => {
        try {
          const raw = readFileSync(resolve(__dirname, 'data/sppg.json'), 'utf-8');
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.end(raw);
        } catch (err) {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'LOCAL_SPPG_ERROR', message: err.message }));
        }
      });
      // Static data assets (sppg_links.json …) — in production these are real
      // files under dist/data, copied by copyCloudflareFiles().
      server.middlewares.use('/data/', (req, res) => {
        const name = String(req.url || '').replace(/^\/+/, '').split('?')[0];
        if (!/^[\w.-]+\.json$/.test(name)) {
          res.statusCode = 404;
          return res.end('not found');
        }
        try {
          const raw = readFileSync(resolve(__dirname, 'data', name), 'utf-8');
          res.setHeader('Content-Type', 'application/json');
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.end(raw);
        } catch (err) {
          res.statusCode = 404;
          res.end(JSON.stringify({ error: 'NOT_FOUND', message: err.message }));
        }
      });
    },
  };
}

export default defineConfig({
  root: 'frontend',
  plugins: [react(), copyCloudflareFiles(), serveLocalData()],
  build: {
    outDir: '../dist',
    emptyOutDir: true,
  },
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://localhost:8787',
    },
  },
});
