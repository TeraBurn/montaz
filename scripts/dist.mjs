// Builds the installers in a work folder outside Documents/Desktop/OneDrive, then copies only the finished
// files into release/.
//
// Why: while electron-builder makes the Windows installer, it runs the freshly built (unsigned) installer once
// to pull the uninstaller out of it, inside the output folder. Ransomware guards such as Trend Micro Folder
// Shield or Windows "Controlled folder access" protect Documents, Desktop and OneDrive, and they stop an
// unknown program from writing there. Building in the temp folder avoids that; copying the result back is
// done by Node, which those guards trust.
//
// Run: npm run dist:win  (or dist:mac on a Mac, dist for this machine's platform)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const work = process.env.MONTAZ_BUILD_DIR || path.join(os.tmpdir(), 'montaz-build');
const release = path.join(root, 'release');
const platformArgs = process.argv.slice(2);

fs.rmSync(work, { recursive: true, force: true });
fs.mkdirSync(work, { recursive: true });

// In CI a secret that is not set arrives as an empty string. electron-builder would take an empty CSC_LINK for a
// certificate file and stop ("not a file"), so empty signing settings are left out: the build is then unsigned.
const env = { ...process.env };
for (const k of ['CSC_LINK', 'CSC_KEY_PASSWORD', 'APPLE_API_KEY', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER']) if (!env[k]) delete env[k];

// Run electron-builder's own entry file with this Node (no shell, so paths with spaces are safe).
const cli = path.join(root, 'node_modules', 'electron-builder', 'cli.js');
const r = spawnSync(process.execPath, [cli, ...platformArgs, `--config.directories.output=${work}`], { cwd: root, stdio: 'inherit', env });
if (r.status !== 0) {
  console.error(`\nelectron-builder failed (exit ${r.status}). Work folder: ${work}`);
  process.exit(r.status || 1);
}

fs.mkdirSync(release, { recursive: true });
const finished = fs.readdirSync(work).filter((f) => /\.(exe|zip|dmg|AppImage|blockmap|yml)$/.test(f) && !f.includes('__uninstaller') && f !== 'builder-debug.yml');
for (const f of finished) fs.copyFileSync(path.join(work, f), path.join(release, f));
console.log(`\nCopied to ${release}:`);
for (const f of finished) console.log(`  ${f}  (${(fs.statSync(path.join(release, f)).size / 1048576).toFixed(0)} MB)`);
const unpacked = fs.readdirSync(work).find((f) => /-unpacked$|^mac/.test(f));
if (unpacked) console.log(`\nUnpacked app for testing (MONTAZ_TEST_APP): ${path.join(work, unpacked)}`);
