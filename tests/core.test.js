// Tests the logic block inside index.html. Run with: node --test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const source = html.match(/<script id="core">([\s\S]*?)<\/script>/)[1];
const Core = new Function(source + "\nreturn Core;")();

const example = () => JSON.parse(fs.readFileSync(path.join(root, "examples", "workflow_api.json"), "utf8"));
const node = (class_type, inputs, title) => ({ class_type, inputs, _meta: { title: title || class_type } });
const names = fields => fields.map(f => f.node + "." + f.key);
const job = extra => Object.assign({ prompt: "a red boat", negative: null, seed: 42, settings: {}, fields: {} }, extra);

// A workflow built from separate sampler nodes, with primitive values and no negative prompt.
const customSampler = () => ({
  "1": node("UNETLoader", { unet_name: "flux\\dev.safetensors" }),
  "2": node("CLIPTextEncode", { text: ["12", 0], clip: ["1", 1] }),
  "3": node("FluxGuidance", { guidance: 3.5, conditioning: ["2", 0] }),
  "4": node("BasicGuider", { model: ["1", 0], conditioning: ["3", 0] }),
  "5": node("RandomNoise", { noise_seed: 5 }),
  "6": node("KSamplerSelect", { sampler_name: "euler" }),
  "7": node("BasicScheduler", { scheduler: "simple", steps: 20, denoise: 1, model: ["1", 0] }),
  "8": node("EmptySD3LatentImage", { width: ["10", 0], height: ["11", 0], batch_size: 1 }),
  "9": node("SamplerCustomAdvanced", { noise: ["5", 0], guider: ["4", 0], sampler: ["6", 0], sigmas: ["7", 0], latent_image: ["8", 0] }),
  "10": node("PrimitiveInt", { value: 1344 }),
  "11": node("PrimitiveInt", { value: 768 }),
  "12": node("PrimitiveStringMultiline", { value: "old prompt" })
});

test("finds the prompt, size and sampler settings of a basic workflow", () => {
  const a = Core.analyzeWorkflow(example());
  assert.deepEqual(names(a.roles.positive), ["6.text"]);
  assert.deepEqual(names(a.roles.negative), ["7.text"]);
  assert.deepEqual(names(a.roles.width), ["5.width"]);
  assert.deepEqual(names(a.roles.seed), ["3.seed"]);
  assert.deepEqual(names(a.models), ["4.ckpt_name"]);
  assert.deepEqual(a.warnings, []);
});

test("follows links in a custom sampler workflow", () => {
  const wf = customSampler();
  const a = Core.analyzeWorkflow(wf);
  assert.deepEqual(names(a.roles.positive), ["12.value"]);
  assert.deepEqual(names(a.roles.negative), []);
  assert.deepEqual(names(a.roles.width), ["10.value"]);
  assert.deepEqual(names(a.roles.height), ["11.value"]);
  assert.deepEqual(names(a.roles.seed), ["5.noise_seed"]);
  assert.deepEqual(names(a.roles.steps), ["7.steps"]);
  const out = Core.buildPrompt(wf, a, job({ settings: { width: 1024, guidance: 4 } }));
  assert.equal(out["12"].inputs.value, "a red boat");
  assert.equal(out["5"].inputs.noise_seed, 42);
  assert.equal(out["10"].inputs.value, 1024);
  assert.equal(out["3"].inputs.guidance, 4);
});

test("a zeroed-out negative does not overwrite the prompt", () => {
  const wf = example();
  wf["10"] = node("ConditioningZeroOut", { conditioning: ["6", 0] });
  wf["3"].inputs.negative = ["10", 0];
  delete wf["7"];
  const a = Core.analyzeWorkflow(wf);
  assert.deepEqual(names(a.roles.positive), ["6.text"]);
  assert.deepEqual(names(a.roles.negative), []);
});

test("a changed setting leaves a second pass with its own value alone", () => {
  const wf = example();
  wf["20"] = node("KSampler", Object.assign({}, wf["3"].inputs, { steps: 12, denoise: 0.45, latent_image: ["3", 0] }));
  const out = Core.buildPrompt(wf, Core.analyzeWorkflow(wf), job({ settings: { steps: 30 } }));
  assert.equal(out["3"].inputs.steps, 30);
  assert.equal(out["20"].inputs.steps, 12);
  assert.equal(out["20"].inputs.seed, 42);
});

test("a job without a picture skips the adapter", () => {
  const wf = example();
  wf["30"] = node("LoadImage", { image: "someone.png" }, "Reference face");
  wf["31"] = node("ApplyFaceAdapter", { model: ["4", 0], image: ["30", 0], weight: 0.8 });
  wf["3"].inputs.model = ["31", 0];
  const a = Core.analyzeWorkflow(wf);
  assert.equal(a.adapter.node, "31");
  assert.deepEqual(Core.buildPrompt(wf, a, job()) ["3"].inputs.model, ["4", 0]);
  const withPicture = Core.buildPrompt(wf, a, job({ image: "mine.png" }));
  assert.deepEqual(withPicture["3"].inputs.model, ["31", 0]);
  assert.equal(withPicture["30"].inputs.image, "mine.png");
});

test("image-to-image is not mistaken for an adapter", () => {
  const wf = example();
  wf["30"] = node("LoadImage", { image: "start.png" });
  wf["31"] = node("VAEEncode", { pixels: ["30", 0], vae: ["4", 2] });
  wf["3"].inputs.latent_image = ["31", 0];
  assert.equal(Core.analyzeWorkflow(wf).adapter, null);
});

test("node mapping overrides the automatic choice", () => {
  const a = Core.analyzeWorkflow(example(), { positive: "7|text", negative: "none" });
  assert.deepEqual(names(a.roles.positive), ["7.text"]);
  assert.deepEqual(names(a.roles.negative), []);
});

test("matches a model across folder styles, and only when unambiguous", () => {
  assert.equal(Core.matchModel("flux\\dev.safetensors", ["flux/dev.safetensors"]), "flux/dev.safetensors");
  assert.equal(Core.matchModel("dev.safetensors", ["a/dev.safetensors"]), "a/dev.safetensors");
  assert.equal(Core.matchModel("dev.safetensors", ["a/dev.safetensors", "b/dev.safetensors"]), null);
  assert.equal(Core.matchModel("missing.safetensors", ["other.safetensors"]), null);
});

test("reads a CSV and names the files", () => {
  const { columns, rows } = Core.csvToRows('\uFEFFName,Prompt\r\ncat,"sits, ""quietly"""\r\n\r\n,dog\r\n');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].prompt, 'sits, "quietly"');
  assert.equal(Core.defaultTemplate(columns), "{name}");
  assert.equal(Core.fileLabel("{name}", rows[0], 0, 2), "cat");
  assert.equal(Core.fileLabel("{name}", rows[1], 1, 2), "002");
  assert.equal(Core.fileLabel("../{name}", { name: "a/b" }, 0, 1), "-a-b");
  assert.deepEqual(Core.uniqueNames(["x", "X", "y"]), ["x", "X_2", "y"]);
  assert.throws(() => Core.csvToRows("title\nx"), /prompt/);
});

test("reads ComfyUI's results and errors", () => {
  const files = Core.collectOutputs({ outputs: { "9": { images: [{ filename: "p.png", type: "temp" }, { filename: "s.png", type: "output" }] } } });
  assert.deepEqual(files.map(f => f.filename), ["s.png"]);
  assert.equal(Core.executionError({ status: { status_str: "error", messages: [["execution_error", { exception_message: "out of memory" }]] } }), "out of memory");
  assert.equal(Core.executionError({ status: { status_str: "success" } }), null);
  assert.match(Core.rejectionText({ error: { message: "bad" }, node_errors: { "4": { class_type: "Loader", errors: [{ message: "not in list" }] } } }, 400), /bad Loader: not in list/);
});

test("accepts a server address typed without http", () => {
  assert.equal(Core.normalizeServerUrl("192.168.1.20:8188/"), "http://192.168.1.20:8188");
  assert.equal(Core.normalizeServerUrl("https://gpu.example.com/comfy/"), "https://gpu.example.com/comfy");
  assert.equal(Core.normalizeServerUrl("  "), Core.DEFAULT_SERVER);
});
