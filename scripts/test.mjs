// Runs the engine checks side by side. `npm test` for all, `npm test -- 7 14` for some.
import { spawn } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { availableParallelism } from 'node:os';

const dir = 'src/engine/__tests__';
const wanted = process.argv.slice(2);
const queue = readdirSync(dir)
  .map((f) => f.match(/^phase(\d+)\.verify\.ts$/)?.[1])
  .filter((n) => n && (!wanted.length || wanted.includes(n)))
  .sort((a, b) => a - b);
let failed = 0;

async function worker() {
  for (let n = queue.shift(); n; n = queue.shift()) {
    const from = Date.now();
    let out = '';
    const code = await new Promise((done) => {
      const p = spawn('npx', ['tsx', `${dir}/phase${n}.verify.ts`], { timeout: 420000 });
      p.stdout.on('data', (d) => (out += d));
      p.stderr.on('data', (d) => (out += d));
      p.on('close', done);
    });
    console.log(`${code === 0 ? 'ok  ' : 'FAIL'} phase${n} ${Math.round((Date.now() - from) / 1000)}s`);
    if (code !== 0) {
      failed++;
      console.log(out.split('\n').filter((l) => /Error|FAIL|✗/.test(l)).slice(0, 6).join('\n'));
    }
  }
}

await Promise.all(Array.from({ length: availableParallelism() }, worker));
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
