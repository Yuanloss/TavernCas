import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(process.execPath);
let sea = false;
try { sea = require('node:sea').isSea(); } catch {}
if (sea) process.chdir(path.dirname(process.execPath));

async function main() {
  const cmd = (process.argv[2] || 'serve').toLowerCase();
  if (cmd === 'serve') {
    await import('./serve.mjs');
  } else if (cmd === 'fetch' || cmd === 'baseline') {
    process.argv.splice(2, 1);
    await import(cmd === 'fetch' ? './fetch.mjs' : './fetch-baseline.mjs');
  } else {
    console.log('用法：TavernCas.exe [serve|fetch|baseline]');
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
