// Vendored copy marker: salgadinhos browser-capability schema.
//
// The single manifest schema (v2) the browser capability validates against. It is also vendored
// beside the acceptance-manifest validator into every app repo (the `acceptance-manifest-validation`
// family-propagate artifact), so CI can validate a committed manifest without the machine-local
// capability installed.
export const DEFAULT_TIMEOUT_MS = 30000;
export const MANIFEST_VERSION = 2;
export const DEFAULT_VIEWPORT = Object.freeze({ width: 1280, height: 720 });

export const LOCATOR_KINDS = ["role", "label", "text", "testid", "css"];
export const ASSERTION_KEYS = ["visible", "hidden", "enabled", "text", "count", "url"];
export const SURFACES = ["HTTP", "Browser", "Terminal"];
export const ACTION_TYPES = ["navigate", "newPage", "click", "hover", "fill", "select", "press", "upload"];
export const STEP_VERBS = [...ACTION_TYPES, "expect", "screenshot"];

export const DEMO_VERSION = 1;
export const DEMO_PRESETS = ["showcase", "onboarding"];
export const DEMO_ONLY_VERBS = ["wait", "scroll", "type"];
// A demo drives one continuous take, so the steps-file-only verbs are absent: `newPage` would
// open a second recording and `screenshot` belongs to the take's still capture, not the script.
export const DEMO_STEP_VERBS = [
  "navigate",
  "click",
  "hover",
  "fill",
  "select",
  "press",
  "expect",
  ...DEMO_ONLY_VERBS,
];

const LOCATOR_PAYLOAD = {
  role: "role",
  label: "label",
  text: "text",
  testid: "testid",
  css: "selector",
};

export class SchemaError extends Error {
  constructor(message) {
    super(message);
    this.name = "SchemaError";
  }
}

function fail(path, message) {
  throw new SchemaError(`${path}: ${message}`);
}

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function requireObject(value, path) {
  if (!isObject(value)) fail(path, "must be an object");
  return value;
}

function requireString(value, path) {
  if (typeof value !== "string" || value.trim() === "") fail(path, "must be a non-empty string");
  return value;
}

function requireValueString(value, path) {
  if (typeof value !== "string") fail(path, "must be a string");
  return value;
}

function requireBoolean(value, path) {
  if (typeof value !== "boolean") fail(path, "must be a boolean");
  return value;
}

function requireNonNegativeInteger(value, path) {
  if (!Number.isInteger(value) || value < 0) fail(path, "must be a non-negative integer");
  return value;
}

function requirePositiveInteger(value, path) {
  if (!Number.isInteger(value) || value <= 0) fail(path, "must be a positive integer");
  return value;
}

function requirePositiveNumber(value, path) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    fail(path, "must be a positive number");
  }
  return value;
}

function requireUrl(value, path) {
  requireString(value, path);
  let parsed;
  try {
    parsed = new URL(value);
  } catch {
    fail(path, `must be an absolute URL (got ${JSON.stringify(value)})`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    fail(path, `must use http or https (got ${JSON.stringify(value)})`);
  }
  return value;
}

export function assertRepoRelativePath(value, path) {
  requireString(value, path);
  if (/^(?:[A-Za-z]:[\\/]|[\\/])/.test(value) || value.split(/[\\/]/).includes("..")) {
    fail(path, `must be a repo-relative path (got ${JSON.stringify(value)})`);
  }
  return value;
}

function rejectUnknownKeys(object, allowed, path, label = "key") {
  for (const key of Object.keys(object)) {
    if (!allowed.includes(key)) fail(path, `unknown ${label} "${key}"`);
  }
}

export function validateViewport(viewport, path = "viewport") {
  requireObject(viewport, path);
  rejectUnknownKeys(viewport, ["width", "height"], path, "viewport key");
  requirePositiveInteger(viewport.width, `${path}.width`);
  requirePositiveInteger(viewport.height, `${path}.height`);
  return viewport;
}

export const DEVICE_KEYS = ["isMobile", "hasTouch", "deviceScaleFactor", "userAgent"];

// A device is either a Playwright device name (resolved through `devices` when the
// context is built) or an explicit context descriptor. This validator stays pure:
// it checks the shape and leaves name resolution to the session, which owns the
// Playwright dependency. A descriptor fully describes the device, so the three
// driving options are required; only the user agent is optional.
export function validateDevice(device, path = "device") {
  if (typeof device === "string") return requireString(device, path);
  requireObject(device, path);
  rejectUnknownKeys(device, DEVICE_KEYS, path, "device key");
  requireBoolean(device.isMobile, `${path}.isMobile`);
  requireBoolean(device.hasTouch, `${path}.hasTouch`);
  requirePositiveNumber(device.deviceScaleFactor, `${path}.deviceScaleFactor`);
  if ("userAgent" in device) requireString(device.userAgent, `${path}.userAgent`);
  return device;
}

export function validateLocator(locator, path = "locator", { allowFrame = true } = {}) {
  requireObject(locator, path);
  const by = locator.by;
  if (!LOCATOR_KINDS.includes(by)) {
    fail(path, `unknown locator kind ${JSON.stringify(by)} (expected one of ${LOCATOR_KINDS.join(", ")})`);
  }
  const payload = LOCATOR_PAYLOAD[by];
  const allowed = ["by", "exact", payload];
  if (by === "role") allowed.push("name");
  if (allowFrame) allowed.push("frame");
  rejectUnknownKeys(locator, allowed, path);

  requireString(locator[payload], `${path}.${payload}`);
  if (by === "role" && "name" in locator) requireString(locator.name, `${path}.name`);
  if (locator.exact === false && (by === "testid" || by === "css")) {
    fail(`${path}.exact`, `a ${by} locator is exact by construction`);
  }
  if ("exact" in locator) requireBoolean(locator.exact, `${path}.exact`);

  if ("frame" in locator) {
    if (!allowFrame) fail(path, "a frame locator may not carry its own frame chain");
    if (!Array.isArray(locator.frame) || locator.frame.length === 0) {
      fail(`${path}.frame`, "must be a non-empty array of locators");
    }
    locator.frame.forEach((frameLocator, index) =>
      validateLocator(frameLocator, `${path}.frame[${index}]`, { allowFrame: false }),
    );
  }
  return locator;
}

export function validateAssertion(assertion, path = "expect", { defaultAnchor = null } = {}) {
  requireObject(assertion, path);
  rejectUnknownKeys(assertion, [...ASSERTION_KEYS, "anchor"], path, "assertion key");

  const keys = ASSERTION_KEYS.filter((key) => key in assertion);
  if (keys.length === 0) fail(path, `needs at least one of ${ASSERTION_KEYS.join(", ")}`);

  for (const key of ["visible", "hidden", "enabled"]) {
    if (key in assertion) requireBoolean(assertion[key], `${path}.${key}`);
  }
  if ("text" in assertion) requireString(assertion.text, `${path}.text`);
  if ("count" in assertion) requireNonNegativeInteger(assertion.count, `${path}.count`);
  if ("url" in assertion) requireUrl(assertion.url, `${path}.url`);
  if ("anchor" in assertion) validateLocator(assertion.anchor, `${path}.anchor`);

  const anchor = assertion.anchor ?? defaultAnchor;
  const needsAnchor = ["visible", "hidden", "enabled", "count"].some((key) => key in assertion);
  if (needsAnchor && !anchor) {
    fail(path, "element assertions (visible, hidden, enabled, count) need an anchor");
  }
  return assertion;
}

function validateStep(step, path, verbSet) {
  requireObject(step, path);
  const verbs = Object.keys(step);
  if (verbs.length !== 1 || !verbSet.includes(verbs[0])) {
    const found = verbs.length === 1 ? `unknown steps verb "${verbs[0]}"` : "must carry exactly one steps verb";
    fail(path, `${found} (expected one of ${verbSet.join(", ")})`);
  }
  const [verb] = verbs;
  const payload = step[verb];
  const payloadPath = `${path}.${verb}`;

  switch (verb) {
    case "navigate":
    case "newPage":
      requireUrl(payload, payloadPath);
      break;
    case "click":
    case "hover":
    case "scroll":
      validateLocator(payload, payloadPath);
      break;
    case "fill":
    case "select":
    case "press":
    case "upload":
      requireObject(payload, payloadPath);
      rejectUnknownKeys(payload, ["target", "value"], payloadPath);
      validateLocator(payload.target, `${payloadPath}.target`);
      if (verb === "upload") assertRepoRelativePath(payload.value, `${payloadPath}.value`);
      else requireValueString(payload.value, `${payloadPath}.value`);
      break;
    case "type":
      requireObject(payload, payloadPath);
      rejectUnknownKeys(payload, ["target", "value", "delay_ms"], payloadPath);
      validateLocator(payload.target, `${payloadPath}.target`);
      requireValueString(payload.value, `${payloadPath}.value`);
      if (payload.delay_ms !== undefined) {
        if (!Number.isInteger(payload.delay_ms) || payload.delay_ms < 0 || payload.delay_ms > 250) {
          fail(`${payloadPath}.delay_ms`, "must be an integer between 0 and 250");
        }
      }
      break;
    case "wait":
      if (!Number.isInteger(payload) || payload <= 0 || payload > 10000) {
        fail(payloadPath, "must be a positive integer of at most 10000 ms");
      }
      break;
    case "expect":
      validateAssertion(payload, payloadPath);
      break;
    case "screenshot":
      requireString(payload, payloadPath);
      if (payload.includes("/") || payload.includes("\\") || payload.includes("..")) {
        fail(payloadPath, "must be a filename stem inside the run directory");
      }
      break;
  }
  return verb;
}

export function validateSteps(doc) {
  requireObject(doc, "steps file");
  rejectUnknownKeys(doc, ["name", "start_url", "steps"], "steps file");
  requireString(doc.name, "steps file.name");
  if ("start_url" in doc) requireUrl(doc.start_url, "steps file.start_url");
  if (!Array.isArray(doc.steps) || doc.steps.length === 0) {
    fail("steps file.steps", "must be a non-empty array");
  }
  doc.steps.forEach((step, index) => validateStep(step, `steps[${index}]`, STEP_VERBS));
  return doc;
}

const DEMO_CHAPTER_KEYS = [
  "id",
  "title",
  "subtitle",
  "caption",
  "target",
  "steps",
  "expect",
  "visual",
  "hold_ms",
];

function validateDemoChapter(chapter, path, seen) {
  requireObject(chapter, path);
  rejectUnknownKeys(chapter, DEMO_CHAPTER_KEYS, path, "chapter key");

  requireString(chapter.id, `${path}.id`);
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(chapter.id)) {
    fail(`${path}.id`, `must be a slug (got ${JSON.stringify(chapter.id)})`);
  }
  if (seen.has(chapter.id)) fail(`${path}.id`, `duplicate chapter id ${JSON.stringify(chapter.id)}`);
  seen.add(chapter.id);

  requireString(chapter.caption, `${path}.caption`);
  requireString(chapter.visual, `${path}.visual`);

  const hasTitle = chapter.title !== undefined;
  if (hasTitle) requireString(chapter.title, `${path}.title`);
  if (chapter.subtitle !== undefined) {
    if (!hasTitle) fail(`${path}.subtitle`, "is legal only with a title");
    requireString(chapter.subtitle, `${path}.subtitle`);
  }

  const target = chapter.target === undefined ? null : chapter.target;
  if (chapter.target !== undefined) validateLocator(target, `${path}.target`);
  if (chapter.hold_ms !== undefined && (!Number.isInteger(chapter.hold_ms) || chapter.hold_ms <= 0)) {
    fail(`${path}.hold_ms`, "must be a positive integer");
  }
  if (chapter.steps !== undefined) {
    if (!Array.isArray(chapter.steps)) fail(`${path}.steps`, "must be an array");
    chapter.steps.forEach((step, index) => validateStep(step, `${path}.steps[${index}]`, DEMO_STEP_VERBS));
  }

  if (!("expect" in chapter)) fail(`${path}.expect`, "is required");
  validateAssertion(chapter.expect, `${path}.expect`, { defaultAnchor: target });

  const normalised = { ...chapter, expect: { ...chapter.expect } };
  if (target && normalised.expect.anchor === undefined) normalised.expect.anchor = target;
  return normalised;
}

export function validateDemoScript(doc) {
  requireObject(doc, "demo script");
  rejectUnknownKeys(
    doc,
    ["demo_version", "preset", "start_url", "runbook", "chapters"],
    "demo script",
    "demo key",
  );
  if (doc.demo_version !== DEMO_VERSION) {
    fail(
      "demo script.demo_version",
      `must be ${DEMO_VERSION}; ${JSON.stringify(doc.demo_version ?? "<missing>")} is rejected with no compatibility path`,
    );
  }
  if (!DEMO_PRESETS.includes(doc.preset)) {
    fail(
      "demo script.preset",
      `must be one of ${DEMO_PRESETS.join(", ")} (got ${JSON.stringify(doc.preset ?? "<missing>")})`,
    );
  }
  if (!("start_url" in doc)) {
    fail("demo script.start_url", "is required and must be an absolute http/https URL");
  }
  requireUrl(doc.start_url, "demo script.start_url");
  if (doc.runbook !== undefined) assertRepoRelativePath(doc.runbook, "demo script.runbook");
  if (!Array.isArray(doc.chapters) || doc.chapters.length === 0) {
    fail("demo script.chapters", "must be a non-empty array");
  }

  const seen = new Set();
  const chapters = doc.chapters.map((chapter, index) =>
    validateDemoChapter(chapter, `demo script.chapters[${index}]`, seen),
  );
  return { ...doc, chapters };
}

function validateAction(action, path) {
  requireObject(action, path);
  const type = action.type;
  if (!ACTION_TYPES.includes(type)) {
    fail(path, `unknown action type ${JSON.stringify(type)} (expected one of ${ACTION_TYPES.join(", ")})`);
  }
  const takesValue = ["fill", "select", "press", "upload"].includes(type);
  const takesUrl = type === "navigate" || type === "newPage";
  const allowed = takesValue ? ["type", "value"] : takesUrl ? ["type", "url"] : ["type"];
  rejectUnknownKeys(action, allowed, path, "action key");
  if (type === "upload") assertRepoRelativePath(action.value, `${path}.value`);
  else if (takesValue) requireValueString(action.value, `${path}.value`);
  if (takesUrl) requireUrl(action.url, `${path}.url`);
  return action;
}

function validateAfter(after, path, defaultAnchor) {
  requireObject(after, path);
  rejectUnknownKeys(after, ["anchor", "expect", "visual"], path, "after key");
  if (!("expect" in after) && !("visual" in after)) {
    fail(path, "needs at least one of expect, visual");
  }
  if ("anchor" in after) validateLocator(after.anchor, `${path}.anchor`);
  const anchor = after.anchor ?? defaultAnchor;
  if ("expect" in after) validateAssertion(after.expect, `${path}.expect`, { defaultAnchor: anchor });
  if ("visual" in after) requireString(after.visual, `${path}.visual`);
  return after;
}

const BROWSER_INTENT_KEYS = ["id", "surface", "intent", "anchor", "expect", "action", "after", "visual", "timeout_ms", "viewport", "device"];
const INTENT_KEYS = ["id", "surface", "intent", "anchor", "expect", "action", "after", "timeout_ms"];
const HTTP_EXPECT_KEYS = ["status"];
const MIN_HTTP_STATUS = 100;
const MAX_HTTP_STATUS = 599;

function validateHttpExpect(expect, path) {
  requireObject(expect, path);
  rejectUnknownKeys(expect, HTTP_EXPECT_KEYS, path, "expect key");
  if (!("status" in expect)) return expect;
  const { status } = expect;
  if (!Number.isInteger(status) || status < MIN_HTTP_STATUS || status > MAX_HTTP_STATUS) {
    fail(
      `${path}.status`,
      `must be an integer HTTP status code between ${MIN_HTTP_STATUS} and ${MAX_HTTP_STATUS} (got ${JSON.stringify(status)})`,
    );
  }
  return expect;
}

function validateBrowserIntent(intent, path) {
  rejectUnknownKeys(intent, BROWSER_INTENT_KEYS, path, "intent key");
  if ("viewport" in intent) validateViewport(intent.viewport, `${path}.viewport`);
  if ("device" in intent) validateDevice(intent.device, `${path}.device`);
  validateLocator(intent.anchor, `${path}.anchor`);
  if (!("expect" in intent)) fail(path, "a Browser intent needs expect (the before gate for an interaction)");
  validateAssertion(intent.expect, `${path}.expect`, { defaultAnchor: intent.anchor });

  const interactive = "action" in intent;
  if ("action" in intent) validateAction(intent.action, `${path}.action`);
  if ("after" in intent) {
    if (!interactive) fail(path, "a static intent may not carry after; after belongs to an interaction");
    validateAfter(intent.after, `${path}.after`, intent.anchor);
  }
  if ("visual" in intent) {
    requireString(intent.visual, `${path}.visual`);
    if (interactive) {
      fail(`${path}.visual`, "an interaction intent's visual clause is terminal on after.visual");
    }
  }

  // Anchor normalisation is the schema's job, so the runner and the wrapper
  // cannot drift on the precedence: item anchor, then an explicit after anchor.
  const normalised = { ...intent, expect: { ...intent.expect, anchor: intent.expect.anchor ?? intent.anchor } };
  if (intent.after) {
    const after = { ...intent.after };
    if (after.expect) {
      after.expect = { ...after.expect, anchor: after.expect.anchor ?? after.anchor ?? intent.anchor };
    }
    normalised.after = after;
  }
  return normalised;
}

function validateIntent(intent, path, seen) {
  requireObject(intent, path);
  requireString(intent.id, `${path}.id`);
  if (!/^[a-z0-9][a-z0-9._-]*$/.test(intent.id)) {
    fail(`${path}.id`, `must be a slug (got ${JSON.stringify(intent.id)})`);
  }
  if (seen.has(intent.id)) fail(`${path}.id`, `duplicate intent id ${JSON.stringify(intent.id)}`);
  seen.add(intent.id);

  if (!SURFACES.includes(intent.surface)) {
    fail(`${path}.surface`, `unknown surface ${JSON.stringify(intent.surface)} (expected one of ${SURFACES.join(", ")})`);
  }
  requireString(intent.intent, `${path}.intent`);
  if ("timeout_ms" in intent && (!Number.isInteger(intent.timeout_ms) || intent.timeout_ms <= 0)) {
    fail(`${path}.timeout_ms`, "must be a positive integer");
  }

  if (intent.surface !== "Browser") {
    rejectUnknownKeys(intent, INTENT_KEYS, path, "intent key");
    if (intent.surface === "HTTP" && "expect" in intent) {
      validateHttpExpect(intent.expect, `${path}.expect`);
    }
    return intent;
  }
  return validateBrowserIntent(intent, path);
}

export function validateManifest(doc) {
  requireObject(doc, "manifest");
  rejectUnknownKeys(
    doc,
    ["manifest_version", "start_url", "runbook", "intents", "viewport", "device"],
    "manifest",
    "manifest key",
  );
  if (doc.manifest_version !== MANIFEST_VERSION) {
    fail(
      "manifest.manifest_version",
      `must be ${MANIFEST_VERSION}; v${doc.manifest_version ?? "<missing>"} is rejected with no compatibility path`,
    );
  }
  if ("runbook" in doc) requireString(doc.runbook, "manifest.runbook");
  if ("viewport" in doc) validateViewport(doc.viewport, "manifest.viewport");
  if ("device" in doc) validateDevice(doc.device, "manifest.device");
  if (!Array.isArray(doc.intents) || doc.intents.length === 0) {
    fail("manifest.intents", "must be a non-empty array");
  }

  const seen = new Set();
  const intents = doc.intents.map((intent, index) =>
    validateIntent(intent, `manifest.intents[${index}]`, seen),
  );

  const hasBrowser = intents.some((intent) => intent.surface === "Browser");
  if (hasBrowser && !("start_url" in doc)) {
    fail("manifest.start_url", "is required when the manifest contains Browser intents");
  }
  if ("start_url" in doc) requireUrl(doc.start_url, "manifest.start_url");
  return { ...doc, intents };
}
