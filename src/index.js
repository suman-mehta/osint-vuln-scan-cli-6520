#!/usr/bin/env node
import { readFile } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { resolve, extname } from "node:path";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { createHash } from "node:crypto";
import { stdout, exit } from "node:process";

/** Simple HTTP/HTTPS GET returning a Promise with the response body */
function fetchUrl(targetUrl) {
  return new Promise((resolvePromise, reject) => {
    const lib = targetUrl.startsWith("https") ? httpsRequest : httpRequest;
    const req = lib(targetUrl, (res) => {
      if (res.statusCode && res.statusCode >= 400) {
        reject(new Error(`HTTP error ${res.statusCode}`));
        return;
      }
      const chunks = [];
      res.on("data", (chunk) => chunks.push(chunk));
      res.on("end", () => resolvePromise(Buffer.concat(chunks).toString("utf8")));
    });
    req.on("error", reject);
    req.end();
  });
}

/** Scan JavaScript source for a set of risky patterns */
function scanCode(source) {
  const patterns = [
    /eval\s*\(/i,
    /new\s+Function\s*\(/i,
    /child_process\.exec\s*\(/i,
    /child_process\.spawn\s*\(/i,
    /require\s*\(\s*['"]fs['"]\s*\)/i,
  ];
  const findings = [];
  const lines = source.split(/\r?
/);
  lines.forEach((line, idx) => {
    patterns.forEach((regex) => {
      if (regex.test(line)) {
        findings.push({ line: idx + 1, snippet: line.trim() });
      }
    });
  });
  return findings;
}

/** Compute SHA‑256 hash of a string */
function sha256(data) {
  return createHash("sha256").update(data, "utf8").digest("hex");
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    stdout.write("Usage: osint-vuln-scan <URL|file-path>
");
    exit(1);
  }
  const target = args[0];
  try {
    if (target.startsWith("http://") || target.startsWith("https://")) {
      const body = await fetchUrl(target);
      const hash = sha256(body);
      stdout.write(`Fetched ${target}
SHA‑256: ${hash}
`);
    } else {
      const filePath = resolve(process.cwd(), target);
      const content = await readFile(filePath, "utf8");
      const findings = scanCode(content);
      if (findings.length === 0) {
        stdout.write(`No risky patterns detected in ${extname(filePath)} file.
`);
      } else {
        stdout.write(`Potential issues found in ${filePath}:
`);
        findings.forEach((f) => {
          stdout.write(`  Line ${f.line}: ${f.snippet}
`);
        });
      }
    }
    exit(0);
  } catch (err) {
    stdout.write(`Error: ${err.message}
`);
    exit(1);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  // Executed directly as CLI
  main();
}

export { fetchUrl, scanCode, sha256 };