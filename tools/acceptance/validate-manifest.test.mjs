// Vendored copy marker: salgadinhos acceptance manifest validator test.
//
// The validator's own gate, vendored beside it into every app repo. The inline fixtures prove the
// two contract cases — a valid v2 manifest passes and a deliberately malformed one fails — and the
// last test validates the repo's own committed `docs/acceptance/dependency-smoke.json` when one is
// present (so the same file that ships the schema check also proves each app repo's real manifest;
// salgadinhos has no such manifest and skips it).

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ManifestValidationError,
  main,
  validateManifestDoc,
  validateManifestFile,
} from "./validate-manifest.mjs";

const repoRoot = resolve(fileURLToPath(new URL("../..", import.meta.url)));
const committedManifest = join(repoRoot, "docs/acceptance/dependency-smoke.json");

const VALID_MANIFEST = {
  manifest_version: 2,
  runbook: "docs/runbooks/acceptance.md",
  intents: [
    {
      id: "health",
      surface: "HTTP",
      intent: "GET /health answers 200",
      anchor: "/health",
      expect: { status: 200 },
    },
  ],
};

test("a valid manifest passes validation", async () => {
  const validated = await validateManifestDoc(VALID_MANIFEST);
  assert.equal(validated.intents.length, 1);
  assert.equal(validated.intents[0].id, "health");
});

test("a deliberately malformed manifest fails validation", async () => {
  await assert.rejects(
    () => validateManifestDoc({ ...VALID_MANIFEST, manifest_version: 1 }),
    (error) => error instanceof ManifestValidationError && /manifest_version/.test(error.message),
  );
  await assert.rejects(
    () => validateManifestDoc({ ...VALID_MANIFEST, intents: [] }),
    (error) => error instanceof ManifestValidationError && /intents/.test(error.message),
  );
});

test("a malformed manifest file fails the check", async () => {
  const dir = mkdtempSync(join(tmpdir(), "acceptance-manifest-"));
  try {
    const path = join(dir, "dependency-smoke.json");
    writeFileSync(path, "{ not json");
    await assert.rejects(
      () => validateManifestFile(path),
      (error) => error instanceof ManifestValidationError && /not valid JSON/.test(error.message),
    );
    writeFileSync(path, JSON.stringify({ ...VALID_MANIFEST, manifest_version: 2, start_url: "not-a-url", intents: [
      { id: "x", surface: "Browser", intent: "x", anchor: { by: "text", text: "x" }, expect: { visible: true } },
    ] }));
    await assert.rejects(
      () => validateManifestFile(path),
      (error) => error instanceof ManifestValidationError && /start_url/.test(error.message),
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the CLI exits 0 for a valid manifest and 1 for a malformed one", async () => {
  const dir = mkdtempSync(join(tmpdir(), "acceptance-manifest-cli-"));
  const io = () => {
    const out = [];
    const err = [];
    return {
      stdout: { write: (line) => out.push(line) },
      stderr: { write: (line) => err.push(line) },
      out,
      err,
    };
  };
  try {
    const validPath = join(dir, "valid.json");
    writeFileSync(validPath, JSON.stringify(VALID_MANIFEST));
    const validIo = io();
    assert.equal(await main([validPath], validIo), 0);
    assert.match(validIo.out.join(""), /^OK /);

    const invalidPath = join(dir, "invalid.json");
    writeFileSync(invalidPath, JSON.stringify({ ...VALID_MANIFEST, manifest_version: 1 }));
    const invalidIo = io();
    assert.equal(await main([invalidPath], invalidIo), 1);
    assert.match(invalidIo.err.join(""), /^FAIL /);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the committed dependency-smoke manifest validates against the schema", async (t) => {
  if (!existsSync(committedManifest)) {
    t.skip("no docs/acceptance/dependency-smoke.json in this repo");
    return;
  }
  const validated = await validateManifestFile(committedManifest);
  assert.ok(validated.intents.length > 0);
});
