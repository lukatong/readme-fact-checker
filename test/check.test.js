import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { checkRepository, formatMarkdown } from "../src/check.js";

async function fixture(files) {
  const directory = await mkdtemp(join(tmpdir(), "readme-fact-checker-"));
  for (const [path, content] of Object.entries(files)) {
    const target = join(directory, path);
    await mkdir(join(target, ".."), { recursive: true });
    await writeFile(target, content);
  }
  return directory;
}

test("reports missing local references and untagged fences", async () => {
  const directory = await fixture({
    "README.md": "# Demo\n\n[Guide](GUIDE.md)\n\n```\necho hello\n```\n",
  });
  const report = await checkRepository(directory);

  assert.equal(report.summary.error, 1);
  assert.equal(report.summary.warning, 1);
  assert.deepEqual(report.findings.map((finding) => finding.code), ["missing-local-reference", "missing-code-language"]);
});

test("accepts existing links and reports funding configuration without a README link", async () => {
  const directory = await fixture({
    "README.md": "# Demo\n\n[Guide](docs/guide.md)\n\n```bash\necho hello\n```\n",
    "docs/guide.md": "# Guide\n",
    ".github/FUNDING.yml": "github: example\n",
  });
  const report = await checkRepository(directory);

  assert.deepEqual(report.summary, { error: 0, warning: 0, info: 1 });
  assert.match(formatMarkdown(report), /funding-not-linked/);
});

test("reports a missing README", async () => {
  const directory = await fixture({ "package.json": "{}\n" });
  const report = await checkRepository(directory);

  assert.equal(report.findings[0].code, "missing-readme");
  assert.equal(report.summary.error, 1);
});
