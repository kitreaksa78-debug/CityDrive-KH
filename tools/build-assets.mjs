#!/usr/bin/env node
/**
 * City Drive — asset pack builder.
 *
 * Downloads CC0 1.0 models from mint.gg, optimizes each GLB for phones
 * (Meshopt geometry + 256px WebP textures), and writes assets/manifest.json.
 *
 *   node tools/build-assets.mjs            # download + optimize + manifest
 *   node tools/build-assets.mjs --keep-src # keep the original downloads
 *
 * Every model is CC0 1.0 (public domain, no attribution needed).
 * Sources: https://mint.gg/free-cc0-3d-models
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ASSETS = path.join(ROOT, 'assets');
const SRC = path.join(ASSETS, 'src');
const MINT = 'https://mint.gg';
const KEEP_SRC = process.argv.includes('--keep-src');
const CONCURRENCY_DL = 6;
const CONCURRENCY_OPT = 4;

const TARGET = {
  house: 170,
  shop: 136,
  tower: 50,
  building: 144,
  palm: 15,
  tree: 45,
  prop: 40,
  boat: 8,
};

const RE = {
  house: /\b(house|home|cottage|villa|bungalow|farmhouse|mansion|cabin|townhouse|duplex|brownstone|chalet|residence|dwelling|hut|trullo|yurt|riad|farmstead|ranch)\b/i,
  shop: /\b(shop|store|market|mall|restaurant|cafe|caf\u00e9|bar|pub|tavern|diner|bakery|butcher|grocery|supermarket|pharmacy|hotel|motel|boutique|kiosk|salon|barber|bank|cinema|theater|theatre|food court|food stand|bookstore|convenience|gas station|liquor|florist|delicatessen|deli|arcade|museum|school|hospital|station|terminal|city hall|library|university|college|resort|office|stadium|arena|casino|club|gym|factory|warehouse)\b/i,
  tower: /\b(tower|skyscraper|high-rise|highrise|spire|apartment|condo|condominium|penthouse|dormitory|pagoda|minaret|loft|flats|suites)\b/i,
  palm: /\b(palm|coconut)\b/i,
  // Small street furniture; skip dioramas, interiors, road slabs and giant scenes.
  propSkip: /interior|room|court|diorama|street|alley|garden|field|pad|rooftop|onsen|scene|section|segment|intersection|roundabout|highway|terrace|harbor|harbour/i,
  boat: /\b(boat|yacht|sailboat|catamaran|gondola|kayak|dinghy|skiff|trawler|schooner|speedboat)\b/i,
  // Interiors, floor plans and giant dioramas are not street buildings.
  badBuilding: /interior|floor plan|cutaway|diorama|kitchen|bathroom|bedroom|living room|basement|attic|laboratory|chemistry lab|room\b/i,
};

function parseCsv(text) {
  const lines = text.trim().split(/\r?\n/);
  const head = lines[0].split('\",\"').map((s) => s.replace(/^\"|\"$/g, ''));
  return lines.slice(1).map((line) => {
    const cols = line.split('\",\"').map((s) => s.replace(/^\"|\"$/g, ''));
    const row = Object.fromEntries(head.map((h, i) => [h, cols[i]]));
    row.triangles = Number(row.triangles) || 0;
    row.bytes = Number(row.glb_bytes) || 0;
    row.w = Number(row.width_x_m) || 1;
    row.h = Number(row.height_y_m) || 1;
    row.d = Number(row.depth_z_m) || 1;
    row.slug = (row.source_page || '').split('/').pop();
    return row;
  }).filter((r) => r.slug && r.model);
}

async function catalog(category) {
  const res = await fetch(`${MINT}/free-3d-models/category/${category}/catalog.csv`);
  if (!res.ok) throw new Error(`catalog ${category}: HTTP ${res.status}`);
  return parseCsv(await res.text());
}

function pickBuildings(rows) {
  const realistic = rows.filter((r) => r.style === 'realistic' && !RE.badBuilding.test(r.model));
  const seen = new Set();
  const take = (list, kind, n) => list.filter((r) => {
    if (seen.has(r.slug)) return false;
    seen.add(r.slug);
    r.kind = kind;
    return true;
  }).slice(0, n);

  const houses = take(realistic.filter((r) => RE.house.test(r.model)), 'house', TARGET.house);
  const shops = take(realistic.filter((r) => RE.shop.test(r.model)), 'shop', TARGET.shop);
  const towers = take(realistic.filter((r) => RE.tower.test(r.model)), 'tower', TARGET.tower);
  const total = TARGET.house + TARGET.shop + TARGET.tower + TARGET.building;
  const rest = take(realistic, 'building', total - houses.length - shops.length - towers.length);
  return [...houses, ...shops, ...towers, ...rest];
}

function pickTrees(rows) {
  const realistic = rows.filter((r) => r.style === 'realistic');
  // 15 palms: every realistic palm first, then the best stylized palms to fill.
  const allPalms = rows.filter((r) => RE.palm.test(r.model));
  const palms = [
    ...realistic.filter((r) => RE.palm.test(r.model)),
    ...allPalms.filter((r) => r.style !== 'realistic' && !/cartoon/i.test(r.model)),
    ...allPalms.filter((r) => /cartoon/i.test(r.model)),
  ].slice(0, TARGET.palm);
  const used = new Set(palms.map((r) => r.slug));
  const trees = realistic.filter((r) => !used.has(r.slug) && !RE.palm.test(r.model)).slice(0, TARGET.tree);
  return [
    ...palms.map((r) => ({ ...r, kind: 'palm' })),
    ...trees.map((r) => ({ ...r, kind: 'tree' })),
  ];
}

function pickProps(rows) {
  const realistic = rows.filter((r) => r.style === 'realistic' && !RE.propSkip.test(r.model));
  return realistic.slice(0, TARGET.prop).map((r) => ({ ...r, kind: 'prop' }));
}

function pickBoats(rows) {
  const realistic = rows.filter((r) => r.style === 'realistic' && RE.boat.test(r.model));
  const small = realistic.filter((r) => !/carrier|cruise|titanic|submarine|container|freighter|barge/i.test(r.model));
  return (small.length >= TARGET.boat ? small : realistic).slice(0, TARGET.boat).map((r) => ({ ...r, kind: 'boat' }));
}

async function run(cmd, args, label) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error(`${label}: ${err.slice(-500)}`)));
  });
}

async function pool(items, n, fn) {
  const queue = items.slice();
  let done = 0;
  const total = queue.length;
  async function worker() {
    while (queue.length) {
      const item = queue.shift();
      try {
        await fn(item);
      } catch (err) {
        console.error(`  ✗ ${item.slug}: ${err.message}`);
      }
      done++;
      if (done % 25 === 0 || done === total) console.log(`  ${done}/${total}`);
    }
  }
  await Promise.all(Array.from({ length: n }, worker));
}

async function download(item) {
  const file = path.join(SRC, `${item.slug}.glb`);
  const stat = await fs.stat(file).catch(() => null);
  if (stat && stat.size > 5000) return;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(`${MINT}/free-3d-models/download/${item.slug}`, {
        headers: { 'user-agent': 'city-drive-asset-builder/1.0' },
        signal: AbortSignal.timeout(60000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 5000 || buf.subarray(0, 4).toString() !== 'glTF') throw new Error('not a GLB');
      await fs.writeFile(file, buf);
      return;
    } catch (err) {
      if (attempt === 4) throw err;
      await new Promise((r) => setTimeout(r, 800 * attempt));
    }
  }
}

async function optimize(item) {
  const kindDir = path.join(ASSETS, item.kind + 's');
  await fs.mkdir(kindDir, { recursive: true });
  const input = path.join(SRC, `${item.slug}.glb`);
  const output = path.join(kindDir, `${item.slug}.glb`);
  const stat = await fs.stat(output).catch(() => null);
  if (stat && stat.size > 2000) return;
  const cli = process.env.GLTF_TRANSFORM || 'gltf-transform';
  await run(cli, [
    'optimize', input, output,
    '--compress', 'meshopt',
    '--texture-size', '256',
    '--texture-compress', 'webp',
    '--simplify', 'true',
    '--simplify-ratio', '0.45',
    '--simplify-error', '0.002',
  ], 'optimize');
  await fs.rm(input, { force: true });
}

async function main() {
  await fs.mkdir(SRC, { recursive: true });
  console.log('Fetching Mint catalogs…');
  const [buildings, trees, props, boats] = await Promise.all([
    catalog('buildings'), catalog('trees'), catalog('street-props'), catalog('boats'),
  ]);

  const chosen = [
    ...pickBuildings(buildings),
    ...pickTrees(trees),
    ...pickProps(props),
    ...pickBoats(boats),
  ];

  const counts = chosen.reduce((a, r) => { a[r.kind] = (a[r.kind] || 0) + 1; return a; }, {});
  console.log('Selected:', counts, 'total', chosen.length);

  console.log('Downloading…');
  await pool(chosen, CONCURRENCY_DL, download);

  console.log('Optimizing…');
  await pool(chosen, CONCURRENCY_OPT, optimize);

  // Keep only models that made it through.
  const done = [];
  for (const item of chosen) {
    const out = path.join(ASSETS, item.kind + 's', `${item.slug}.glb`);
    const stat = await fs.stat(out).catch(() => null);
    if (!stat) continue;
    done.push({
      slug: item.slug,
      name: item.model,
      kind: item.kind,
      style: item.style,
      file: `${item.kind}s/${item.slug}.glb`,
      w: +item.w.toFixed(3),
      h: +item.h.toFixed(3),
      d: +item.d.toFixed(3),
      tri: item.triangles,
      bytes: stat.size,
    });
  }

  const manifest = {
    source: 'https://mint.gg/free-cc0-3d-models',
    license: 'CC0 1.0 Universal',
    generated: new Date().toISOString().slice(0, 10),
    counts: done.reduce((a, r) => { a[r.kind] = (a[r.kind] || 0) + 1; return a; }, {}),
    models: done,
  };
  await fs.writeFile(path.join(ASSETS, 'manifest.json'), JSON.stringify(manifest, null, 2));
  if (!KEEP_SRC) await fs.rm(SRC, { recursive: true, force: true });

  const mb = (done.reduce((a, r) => a + r.bytes, 0) / 1048576).toFixed(1);
  console.log(`Wrote ${done.length} models (${mb} MB) + manifest.json`);
}

main().catch((err) => { console.error(err); process.exit(1); });
