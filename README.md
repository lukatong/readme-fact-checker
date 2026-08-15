# README Fact Checker

Verify a local repository's `README.md` against files and configuration that are present in the repository.

It is designed to support documentation audits with deterministic checks before an editor rewrites copy or changes the README structure.

## Checks

- Missing relative Markdown links and image paths.
- Relative references that escape the repository root.
- Mentioned root-level Markdown documents that do not exist.
- Untagged fenced code blocks.
- README references to Docker, Node, or Python with no expected setup file.
- Funding links without `.github/FUNDING.yml` and funding configuration not linked from the README.

The checker reports evidence, not product truth. It cannot prove that a command succeeds, a linked service exists, or a feature claim is correct.

## Requirements

Node.js 20 or later. The project has no runtime dependencies.

## Run

From this repository:

```bash
node bin/readme-fact-check.js /path/to/repository
```

Or run against the current directory:

```bash
node bin/readme-fact-check.js . --format json
```

Use `--strict` to return exit code `1` for warnings as well as errors. The default only fails when an error is found.

## Example Output

```text
# README Fact Check

Repository: /projects/example
README: README.md

Summary: 1 error(s), 1 warning(s), 0 info item(s).
```

## Development

```bash
npm test
```

## Scope

This tool never sends repository content anywhere and does not execute README commands. It reads local files only.

## License

[MIT](LICENSE)
