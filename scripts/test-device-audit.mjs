import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const output = path.resolve(".hallmark/test-results/all-devices"); mkdirSync(output, { recursive: true });
const devices = (process.env.AUDIT_DEVICES || "desktop,android,iphone").split(",");
const scripts = (process.env.AUDIT_SCRIPTS || "test-photobooth.mjs,test-frame-options.mjs,test-meme-mode.mjs,test-beauty-preview.mjs").split(",");
const queue = devices.flatMap((device) => scripts.map((script) => ({ device, script })));
const results = [];
async function consume() {
  for (let job; (job = queue.shift());) {
    const started = Date.now(), log = [];
    const child = spawn(process.execPath, [path.join("scripts", job.script)], { env: { ...process.env, TEST_DEVICE: job.device }, windowsHide: true });
    child.stdout.on("data", (data) => log.push(data)); child.stderr.on("data", (data) => log.push(data));
    const exitCode = await new Promise((resolve) => { child.once("error", (error) => { log.push(Buffer.from(error.stack)); resolve(1); }); child.once("close", (code) => resolve(code ?? 1)); });
    const filename = `${job.device}-${job.script}.log`;
    writeFileSync(path.join(output, filename), Buffer.concat(log));
    const result = { ...job, passed: exitCode === 0, exitCode, seconds: (Date.now() - started) / 1000, log: filename };
    results.push(result); console.log(JSON.stringify(result));
    writeFileSync(path.join(output, "results.json"), JSON.stringify({ passed: results.length === devices.length * scripts.length && results.every((result) => result.passed), finished: results.length, total: devices.length * scripts.length, results }, null, 2));
  }
}
await Promise.all([consume(), consume()]);
if (results.some((result) => !result.passed)) process.exitCode = 1;
