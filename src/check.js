import { access, readFile } from "node:fs/promises";
import { constants } from "node:fs";
import { basename, extname, isAbsolute, normalize, relative, resolve, sep } from "node:path";

const MARKDOWN_LINK = /!?(?:\[([^\]]*)\])\(([^\s)]+)(?:\s+"[^"]*")?\)/g;
const HTML_IMAGE = /<img\s+[^>]*src=["']([^"']+)["'][^>]*>/gi;
const DOCUMENT_LINK = /\b([A-Z][A-Z0-9_-]*\.md)\b/g;
const FUNDING_LINK = /https?:\/\/(?:github\.com\/sponsors\/|opencollective\.com\/|patreon\.com\/|ko-fi\.com\/|liberapay\.com\/)[^\s)]+/gi;

const INSTALL_SIGNALS = {
  docker: {
    files: ["Dockerfile", "docker-compose.yml", "docker-compose.yaml", "compose.yml", "compose.yaml"],
    command: /\bdocker\s+(?:compose|run|build)\b/i,
  },
  node: {
    files: ["package.json"],
    command: /\b(?:npm|pnpm|yarn)\s+(?:install|run|exec)\b|\bnode\s+[^\s]/i,
  },
  python: {
    files: ["pyproject.toml", "requirements.txt", "setup.py"],
    command: /\bpip\s+install\b|\bpython(?:3)?\s+-m\s+pip\b|\bpython(?:3)?\s+setup\.py\b/i,
  },
};

async function exists(path) {
  try {
    await access(path, constants.F_OK);
    return true;
  } catch {
    return false;
  }
}

function lineFor(content, offset) {
  return content.slice(0, offset).split("\n").length;
}

function isExternal(target) {
  return /^(?:[a-z][a-z0-9+.-]*:|#|mailto:|tel:)/i.test(target);
}

function cleanTarget(target) {
  return target.replace(/^<|>$/g, "").split(/[?#]/, 1)[0];
}

function safeLocalPath(root, target) {
  const path = resolve(root, target);
  const fromRoot = relative(root, path);
  return fromRoot === "" || (!fromRoot.startsWith(`..${sep}`) && fromRoot !== ".." && !isAbsolute(fromRoot)) ? path : null;
}

function addFinding(findings, severity, code, message, line = null) {
  findings.push({ severity, code, message, line });
}

async function checkReference({ root, readme, target, line, findings, kind }) {
  const pathTarget = cleanTarget(target);
  if (!pathTarget || isExternal(pathTarget)) return;

  const localPath = safeLocalPath(root, pathTarget);
  if (!localPath) {
    addFinding(findings, "warning", "outside-repository-link", `${kind} points outside the repository: ${target}`, line);
    return;
  }

  if (!(await exists(localPath))) {
    addFinding(findings, "error", "missing-local-reference", `${kind} target does not exist: ${target}`, line);
  }
}

function checkCodeFences(readme, findings) {
  let insideFence = false;
  for (const [index, line] of readme.split("\n").entries()) {
    const match = /^\s*```([^\s`]*)\s*$/.exec(line);
    if (!match) continue;

    if (!insideFence) {
      if (!match[1]) {
        addFinding(findings, "warning", "missing-code-language", "Code fence has no language tag.", index + 1);
      }
      insideFence = true;
    } else {
      insideFence = false;
    }
  }
}

async function checkLinks(root, readme, findings) {
  const linkedDocuments = new Set();
  let match;
  while ((match = MARKDOWN_LINK.exec(readme)) !== null) {
    const target = cleanTarget(match[2]);
    if (/\.md$/i.test(target)) linkedDocuments.add(target.toUpperCase());
    await checkReference({
      root,
      readme,
      target: match[2],
      line: lineFor(readme, match.index),
      findings,
      kind: match[0].startsWith("!") ? "Image" : "Link",
    });
  }

  while ((match = HTML_IMAGE.exec(readme)) !== null) {
    await checkReference({
      root,
      readme,
      target: match[1],
      line: lineFor(readme, match.index),
      findings,
      kind: "Image",
    });
  }

  return linkedDocuments;
}

async function checkDocumentMentions(root, readme, linkedDocuments, findings) {
  let match;
  while ((match = DOCUMENT_LINK.exec(readme)) !== null) {
    const name = match[1];
    if (name === "README.md" || linkedDocuments.has(name.toUpperCase())) continue;
    if (!(await exists(resolve(root, name)))) {
      addFinding(findings, "warning", "missing-mentioned-document", `README mentions ${name}, but the file is absent from the repository root.`, lineFor(readme, match.index));
    }
  }
}

async function checkInstallSignals(root, readme, findings) {
  for (const [signal, { files, command }] of Object.entries(INSTALL_SIGNALS)) {
    if (!command.test(readme)) continue;
    const found = await Promise.all(files.map((file) => exists(resolve(root, file))));
    if (!found.some(Boolean)) {
      addFinding(findings, "warning", "missing-install-source", `README mentions ${signal}, but no expected repository entry file was found (${files.join(", ")}).`);
    }
  }
}

async function checkFunding(root, readme, findings) {
  const fundingPath = resolve(root, ".github", "FUNDING.yml");
  const hasFundingFile = await exists(fundingPath);
  const hasFundingLink = FUNDING_LINK.test(readme);

  if (hasFundingLink && !hasFundingFile) {
    addFinding(findings, "warning", "unverified-funding-link", "README contains a funding link, but .github/FUNDING.yml was not found.");
  }

  if (hasFundingFile && !hasFundingLink) {
    addFinding(findings, "info", "funding-not-linked", "A funding configuration exists, but README does not link to a funding destination.");
  }
}

export async function checkRepository(root) {
  const readmePath = resolve(root, "README.md");
  if (!(await exists(readmePath))) {
    return {
      repository: root,
      readme: "README.md",
      summary: { error: 1, warning: 0, info: 0 },
      findings: [{ severity: "error", code: "missing-readme", message: "README.md was not found.", line: null }],
    };
  }

  const readme = await readFile(readmePath, "utf8");
  const findings = [];
  const linkedDocuments = await checkLinks(root, readme, findings);
  await checkDocumentMentions(root, readme, linkedDocuments, findings);
  checkCodeFences(readme, findings);
  await checkInstallSignals(root, readme, findings);
  await checkFunding(root, readme, findings);

  const summary = { error: 0, warning: 0, info: 0 };
  for (const finding of findings) summary[finding.severity] += 1;

  return { repository: root, readme: basename(readmePath), summary, findings };
}

export function formatMarkdown(report) {
  const lines = [
    "# README Fact Check",
    "",
    `Repository: \`${normalize(report.repository)}\``,
    `README: \`${report.readme}\``,
    "",
    `Summary: ${report.summary.error} error(s), ${report.summary.warning} warning(s), ${report.summary.info} info item(s).`,
    "",
  ];

  if (report.findings.length === 0) {
    lines.push("No issues found.", "");
    return lines.join("\n");
  }

  lines.push("| Severity | Code | Location | Finding |", "| --- | --- | --- | --- |");
  for (const finding of report.findings) {
    lines.push(`| ${finding.severity} | \`${finding.code}\` | ${finding.line ? `line ${finding.line}` : "-"} | ${finding.message} |`);
  }
  lines.push("");
  return lines.join("\n");
}
