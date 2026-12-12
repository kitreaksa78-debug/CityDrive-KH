#!/usr/bin/env node
/**
 * City Drive — vehicle pack builder.
 *
 * Downloads realistic CC0 1.0 cars, tuk-tuks and motorbikes from mint.gg,
 * optimizes them for phones and writes assets/vehicles/vehicles.json.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'assets', 'vehicles');
const SRC = '/tmp/city-drive-vehicles';
const MINT = 'https://mint.gg';
const CLI = process.env.GLTF_TRANSFORM || '/tmp/gt/node_modules/.bin/gltf-transform';

/* slug, display name, vehicle class, real-world length in metres */
const PICKS = [
  { slug: 'black-sedan-car', name: 'Black Sedan', kind: 'car', role: 'player', length: 4.6, tex: 512 },
  { slug: 'champagne-luxury-sedan', name: 'Champagne Luxury Sedan', kind: 'car', role: 'traffic', length: 4.9 },
  { slug: 'white-sports-car', name: 'White Sports Car', kind: 'car', role: 'traffic', length: 4.5 },
  { slug: 'blue-sedan-car', name: 'Blue Sedan', kind: 'car', role: 'traffic', length: 4.6 },
  { slug: 'brown-suv', name: 'Brown SUV', kind: 'car', role: 'traffic', length: 4.7 },
  { slug: 'black-city-taxi', name: 'Black City Taxi', kind: 'car', role: 'traffic', length: 4.6 },
  { slug: 'green-city-car', name: 'Green City Car', kind: 'car', role: 'traffic', length: 3.8 },
  { slug: 'motorcycle-rickshaw', name: 'Motorcycle Rickshaw (Tuk-Tuk)', kind: 'tuktuk', role: 'traffic', length: 2.8 },
  { slug: 'cargo-motor-tricycle', name: 'Cargo Motor Tricycle', kind: 'tuktuk', role: 'parked', length: 3.0 },
  { slug: 'modern-commuter-scooter', name: 'Modern Commuter Scooter', kind: 'moto', role: 'parked', length: 1.9 },
  { slug: 'naked-street-motorcycle', name: 'Naked Street Motorcycle', kind: 'moto', role: 'parked', length: 2.1 },
  { slug: 'motorcycle-taxi-with-rider', name: 'Motorcycle Taxi with Rider', kind: 'moto', role: 'traffic', length: 2.0 },
];

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error(err.slice(-400))));
  });
}

async function download(item) {
  const file = path.join(SRC, `${item.slug}.glb`);
  const ok = await fs.stat(file).catch(() => null);
  if (ok && ok.size > 5000) return file;
  const res = await fetch(`${MINT}/free-3d-models/download/${item.slug}`, {
    headers: { 'user-agent': 'city-drive-vehicle-builder/1.0' },
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 5000 || buf.subarray(0, 4).toString() !== 'glTF') throw new Error('not a GLB');
  await fs.writeFile(file, buf);
  return file;
}

async function main() {
  await fs.mkdir(OUT, { recursive: true });
  await fs.mkdir(SRC, { recursive: true });
  const done = [];
  for (let i = 0; i < PICKS.length; i++) {
    const item = PICKS[i];
    const input = await download(item);
    const output = path.join(OUT, `${item.slug}.glb`);
    const stat = await fs.stat(output).catch(() => null);
    if (!stat || stat.size < 5000) {
      await run(CLI, [
        'optimize', input, output,
        '--compress', 'meshopt',
        '--texture-size', String(item.tex || 256),
        '--texture-compress', 'webp',
        '--simplify', 'true',
        '--simplify-ratio', '0.6',
        '--simplify-error', '0.001',
      ]);
    }
    const out = await fs.stat(output);
    done.push({
      slug: item.slug,
      name: item.name,
      kind: item.kind,
      role: item.role,
      length: item.length,
      file: `vehicles/${item.slug}.glb`,
      bytes: out.size,
    });
    console.log(`  ${i + 1}/${PICKS.length} ${item.slug} ${(out.size / 1024).toFixed(0)} KB`);
  }
  const data = {
    source: 'https://mint.gg/free-cc0-3d-models',
    license: 'CC0 1.0 Universal',
    models: done,
  };
  await fs.writeFile(path.join(OUT, 'vehicles.json'), JSON.stringify(data, null, 2));
  const mb = (done.reduce((a, r) => a + r.bytes, 0) / 1048576).toFixed(1);
  console.log(`Wrote ${done.length} vehicles (${mb} MB) + vehicles.json`);
}

main().catch((err) => { console.error(err); process.exit(1); });
