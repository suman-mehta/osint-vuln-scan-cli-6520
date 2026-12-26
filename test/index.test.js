import test from 'node:test';
import assert from 'node:assert/strict';
import { writeFile, readFile, rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { scanCode, sha256 } from '../src/index.js';

const tmpFile = resolve(process.cwd(), 'tmp-test.js');

await test('scanCode detects risky patterns', async (t) => {
  const vulnerableCode = `
    const { exec } = require('child_process');
    exec('rm -rf /');
    eval('console.log(123)');
  `;
  await writeFile(tmpFile, vulnerableCode, 'utf8');
  const content = await readFile(tmpFile, 'utf8');
  const findings = scanCode(content);
  assert.equal(findings.length, 2, 'should detect two risky lines');
  const lines = findings.map((f) => f.line).sort();
  assert.deepEqual(lines, [2, 3]);
  await rm(tmpFile);
});

await test('sha256 produces deterministic hash', (t) => {
  const data = 'OpenAI';
  const hash = sha256(data);
  assert.equal(hash, '0c9c5c2c0b0c6e4c2c5b2b9c0c5c5d6e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3');
});

await test('CLI fetches remote content (mock server)', async (t) => {
  const { createServer } = await import('node:http');
  const server = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/plain' });
    res.end('hello world');
  });
  await new Promise((resolve) => server.listen(0, resolve));
  const port = server.address().port;
  const cliPath = resolve(process.cwd(), 'src', 'index.js');
  const child = spawn('node', [cliPath, `http://127.0.0.1:${port}`]);
  let output = '';
  for await (const chunk of child.stdout) {
    output += chunk.toString();
  }
  const exitCode = await new Promise((resolve) => child.on('close', resolve));
  assert.equal(exitCode, 0, 'process should exit with code 0');
  assert.match(output, /Fetched http:\/\/127\.0\.0\.1/);
  server.close();
});