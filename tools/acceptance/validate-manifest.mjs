#!/usr/bin/env node
// Vendored copy marker: salgadinhos acceptance manifest validator.
//
// One shared validation of a committed dependency-smoke acceptance manifest, against the browser
// capability's single schema (v2). It exists once here and is vendored byte-for-byte into every app
// repo, so a malformed `docs/acceptance/dependency-smoke.json` fails that repo's CI before any
// acceptance run boots a stack — never mid-run. The check reads only the manifest and the schema;
// it boots nothing.
//
// The schema lives beside the browser capability canonically (`adapters/browser/schema.mjs`) and
// beside this file in a vendored checkout (`./schema.mjs`, from the same `acceptance-manifest-
// validation` family-propagate artifact). Resolving whichever exists keeps this one file identical
// in salgadinhos and in every destination.

import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

export const DEFAULT_MANIFEST = "docs/acceptance/dependency-smoke.json";

const SCHEMA_CANDIDATES = [
  new URL("./schema.mjs", import.meta.url),
  new URL("../../adapters/browser/schema.mjs", import.meta.url),
];

export class ManifestValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = "ManifestValidationError";
  }
}

let schemaModulePromise;

function loadSchema() {
  if (schemaModulePromise) return schemaModulePromise;
  const found = SCHEMA_CANDIDATES.find((url) => existsSync(fileURLToPath(url)));
  if (!found) {
    throw new ManifestValidationError(
      "browser-capability schema not found (looked for ./schema.mjs and ../../adapters/browser/schema.mjs)",
    );
  }
  schemaModulePromise = import(found.href);
  return schemaModulePromise;
}

// Validate an already-parsed manifest object against the schema. Resolves to the normalised
// manifest (the schema's own output) or rejects with a ManifestValidationError naming the first
// offending path, so the CI message points straight at the bad field.
export async function validateManifestDoc(doc) {
  const schema = await loadSchema();
  try {
    return schema.validateManifest(doc);
  } catch (error) {
    if (error instanceof schema.SchemaError) throw new ManifestValidationError(error.message);
    throw error;
  }
}

// Read, parse and validate a manifest file. A missing file, invalid JSON and a schema violation all
// surface as a ManifestValidationError, so the CLI has one failure shape.
export async function validateManifestFile(manifestPath) {
  let raw;
  try {
    raw = readFileSync(manifestPath, "utf8");
  } catch (error) {
    throw new ManifestValidationError(`cannot read ${manifestPath}: ${error.message}`);
  }
  let doc;
  try {
    doc = JSON.parse(raw);
  } catch (error) {
    throw new ManifestValidationError(`${manifestPath}: not valid JSON (${error.message})`);
  }
  try {
    return await validateManifestDoc(doc);
  } catch (error) {
    if (error instanceof ManifestValidationError) throw new ManifestValidationError(`${manifestPath}: ${error.message}`);
    throw error;
  }
}

export async function main(argv = process.argv.slice(2), io = process) {
  const manifestPath = argv[0] ?? DEFAULT_MANIFEST;
  try {
    await validateManifestFile(manifestPath);
    io.stdout.write(`OK ${manifestPath}\n`);
    return 0;
  } catch (error) {
    io.stderr.write(`FAIL ${error.message}\n`);
    return 1;
  }
}

function isMainModule() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1]);
  } catch {
    return false;
  }
}

if (isMainModule()) {
  process.exitCode = await main();
}
