#!/usr/bin/env node

import { resolve } from "node:path";
import process from "node:process";
import { checkRepository, formatMarkdown } from "../src/check.js";

const usage = `Usage: readme-fact-check [directory] [--format markdown|json] [--strict]

Verify README.md claims against files in a local repository.

Options:
  --format <format>  Output format: markdown (default) or json
  --strict           Return a non-zero status for warnings as well as errors
  --help             Show this help message
`;

const args = process.argv.slice(2);
let directory = ".";
let format = "markdown";
let strict = false;

for (let index = 0; index < args.length; index += 1) {
  const argument = args[index];

  if (argument === "--help" || argument === "-h") {
    process.stdout.write(usage);
    process.exit(0);
  }

  if (argument === "--strict") {
    strict = true;
    continue;
  }

  if (argument === "--format") {
    format = args[index + 1];
    index += 1;
    continue;
  }

  if (argument.startsWith("--format=")) {
    format = argument.slice("--format=".length);
    continue;
  }

  if (argument.startsWith("-")) {
    process.stderr.write(`Unknown option: ${argument}\n\n${usage}`);
    process.exit(2);
  }

  directory = argument;
}

if (!new Set(["markdown", "json"]).has(format)) {
  process.stderr.write(`Unsupported format: ${format}\n\n${usage}`);
  process.exit(2);
}

try {
  const report = await checkRepository(resolve(directory));
  process.stdout.write(format === "json" ? `${JSON.stringify(report, null, 2)}\n` : formatMarkdown(report));

  const hasErrors = report.summary.error > 0;
  const hasWarnings = report.summary.warning > 0;
  process.exit(hasErrors || (strict && hasWarnings) ? 1 : 0);
} catch (error) {
  process.stderr.write(`${error.message}\n`);
  process.exit(2);
}
