// Names that are used but neither defined nor imported, in the parts that are plain JavaScript (nothing else looks at
// them before they run). It takes two seconds: run it after every change in core/, server/, mcp/, electron/ or shared/.
//   node test/names.mjs
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const files = ['core', 'electron', 'mcp', 'scripts', 'server', 'shared', 'test'].flatMap((d) => fs.readdirSync(path.join(root, d)).filter((f) => /\.m?js$/.test(f)).map((f) => `${d}/${f}`));
let said = '';
try {
  execFileSync(process.execPath, [path.join(root, 'node_modules', 'typescript', 'bin', 'tsc'), '--ignoreConfig', '--allowJs', '--checkJs', '--noEmit', '--skipLibCheck', '--module', 'nodenext', '--moduleResolution', 'nodenext', '--target', 'esnext', '--lib', 'esnext,dom,dom.iterable', ...files], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 26 });
} catch (e) {
  said = `${e.stdout || ''}${e.stderr || ''}`; // it finds much to say about types that nobody wrote down; only names count here
  if (!/TS\d+/.test(said)) throw e;
}
// Not defined, not exported, a file that is not there, a shorthand property without a value.
const wrong = said.split('\n').filter((l) => /error TS(2304|2552|2305|2724|18004|2307)\b/.test(l) && !/@types|Cannot find module '(electron|@)/.test(l));
if (wrong.length) {
  console.error(wrong.join('\n'));
  process.exit(1);
}
console.log(`names: all good (${files.length} files)`);
