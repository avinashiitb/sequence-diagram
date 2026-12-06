const assert = require("assert");
const { validateAndTransform, restoreLayout } = require("../validator");
const { toLlmText } = require("../llmparser");

const FLOW = `flowchart TD
    Start(["Start"])
    Login["Login"]
    Check{"Valid?"}
    Home["Home"]

    Start --> Login
    Login --> Check
    Check -->|yes| Home
    Check -->|no| Login`;

const saved = (code, extra = {}) =>
  JSON.stringify([{ ...validateAndTransform(code)[0], data: { ...validateAndTransform(code)[0].data, ...extra } }]);

let passed = 0;
const test = (name, fn) => {
  fn();
  passed++;
  console.log("ok -", name);
};

test("dragged flow nodes keep their offsets after an AI update", () => {
  const old = saved(FLOW, { nodePositions: { Login: { dx: 120, dy: 40 }, Home: { dx: -60, dy: 10 } } });
  const out = restoreLayout(validateAndTransform(FLOW + `\n    Home --> Logout["Logout"]`), old);
  assert.deepStrictEqual(out[0].data.nodePositions, { Login: { dx: 120, dy: 40 }, Home: { dx: -60, dy: 10 } });
  assert.ok(out[0].data.code.includes("Logout"));
});

test("offsets of deleted nodes are dropped", () => {
  const old = saved(FLOW, { nodePositions: { Login: { dx: 120, dy: 40 }, Home: { dx: -60, dy: 10 } } });
  const withoutHome = FLOW.replace(`    Home["Home"]\n`, "").replace(`    Check -->|yes| Home\n`, "");
  const out = restoreLayout(validateAndTransform(withoutHome), old);
  assert.deepStrictEqual(out[0].data.nodePositions, { Login: { dx: 120, dy: 40 } });
});

test("an id that is only part of another word does not count as present", () => {
  const old = saved(FLOW, { nodePositions: { Log: { dx: 5, dy: 5 }, Login: { dx: 1, dy: 1 } } });
  const out = restoreLayout(validateAndTransform(FLOW), old);
  assert.deepStrictEqual(out[0].data.nodePositions, { Login: { dx: 1, dy: 1 } });
});

test("view settings are kept", () => {
  const old = saved(FLOW, { viewMode: "diagram", isEditorCollapsed: true, editorWidth: 600 });
  const out = restoreLayout(validateAndTransform(FLOW), old);
  assert.strictEqual(out[0].data.viewMode, "diagram");
  assert.strictEqual(out[0].data.isEditorCollapsed, true);
  assert.strictEqual(out[0].data.editorWidth, 600);
});

const SEQ = `title: Login
actor User as User
participant App as Application
User -> App: Login
note over App: Validate token
App --> User: OK`;

test("sequence note offsets are kept when the notes are unchanged", () => {
  const old = saved(SEQ, { seqPositions: { "note:0": { dx: 30, dy: 0 } } });
  const out = restoreLayout(validateAndTransform(SEQ + "\nUser -> App: Logout"), old);
  assert.deepStrictEqual(out[0].data.seqPositions, { "note:0": { dx: 30, dy: 0 } });
});

test("sequence note offsets are dropped when notes are added or removed", () => {
  const old = saved(SEQ, { seqPositions: { "note:0": { dx: 30, dy: 0 } } });
  const out = restoreLayout(validateAndTransform(SEQ + "\nnote over User: Done"), old);
  assert.strictEqual(out[0].data.seqPositions, undefined);
});

test("switching between flow and sequence keeps the fresh diagram", () => {
  const fresh = validateAndTransform(SEQ);
  assert.strictEqual(restoreLayout(fresh, saved(FLOW, { nodePositions: { Login: { dx: 1, dy: 1 } } })), fresh);
});

test("missing or broken old document returns the new payload unchanged", () => {
  const fresh = validateAndTransform(FLOW);
  assert.strictEqual(restoreLayout(fresh, null), fresh);
  assert.strictEqual(restoreLayout(fresh, "not json"), fresh);
  assert.strictEqual(restoreLayout(fresh, "[]"), fresh);
});

test("llmparser gives the AI the diagram code, not raw JSON", () => {
  const old = saved(FLOW, { nodePositions: { Login: { dx: 1, dy: 1 } } });
  assert.strictEqual(toLlmText(old), FLOW.trim());
});

test("changing the flow direction drops node offsets, like the editor does", () => {
  const old = saved(FLOW, { nodePositions: { Login: { dx: 120, dy: 40 } } });
  const out = restoreLayout(validateAndTransform(FLOW.replace("flowchart TD", "flowchart LR")), old);
  assert.strictEqual(out[0].data.nodePositions, undefined);
});

test("edge positions are kept when the connections are unchanged", () => {
  const old = saved(FLOW, { edgePositions: { "0": { dx: 30, dy: 0 } } });
  const out = restoreLayout(validateAndTransform(FLOW.replace('Home["Home"]', 'Home["Dashboard"]')), old);
  assert.deepStrictEqual(out[0].data.edgePositions, { "0": { dx: 30, dy: 0 } });
});

test("edge positions are dropped when a connection changes", () => {
  const old = saved(FLOW, { edgePositions: { "0": { dx: 30, dy: 0 } } });
  const out = restoreLayout(validateAndTransform(FLOW + "\n    Home --> Logout"), old);
  assert.strictEqual(out[0].data.edgePositions, undefined);
});

test("AI reply that is the stored JSON block becomes diagram code, not raw JSON", () => {
  const stored = JSON.stringify(validateAndTransform("participant User as Customer\nparticipant Cart as Shopping Cart\n\nUser ->> Cart: Send order\nnote over Cart: validates stock"));
  const out = validateAndTransform(stored);
  assert.strictEqual(out[0].data.diagramType, "sequence");
  assert.ok(out[0].data.code.startsWith("participant User"));
  assert.ok(!out[0].data.code.includes('"type"'));
});

console.log(`\n${passed} tests passed`);
