// Ported from 0.X's composerHarnessState.test.mjs: the rules agents rely on.
import assert from "node:assert/strict";
import { test } from "vitest";
import {
  applyPreset,
  composerPayload,
  composerTag,
  effectiveValue,
  followAttachments,
  IMAGES_KEY,
  initialPanelState,
  optionsFor,
  pickValue,
  resolvePanel,
  sendBlockReason,
  setMode,
  setRepo,
  stateFromSidecar,
  toSavedState,
  VIDEOS_KEY,
} from "./state";

const spec = {
  modes: [
    { id: "generate", label: "Generate" },
    { id: "edit", label: "Edit", requiresImage: true, autoOnImage: true },
  ],
  controls: [
    {
      id: "model",
      kind: "list",
      label: "Model",
      default: "mango-v4",
      sidecarKey: "model_id",
      options: [
        { value: "mango-v4", label: "Mango 4" },
        { value: "mango-v2", label: "Mango 2" },
      ],
    },
    {
      id: "aspect",
      kind: "shapes",
      label: "Aspect ratio",
      default: "portrait",
      sidecarKey: "aspect_ratio",
      defaultByMode: { edit: "auto" },
      options: [
        { value: "auto", label: "Auto", modes: ["edit"] },
        { value: "portrait", label: "Portrait", size: [896, 1152] },
        { value: "square", label: "Square", size: [1024, 1024] },
      ],
    },
    {
      id: "res",
      kind: "segmented",
      label: "Resolution",
      default: "1K",
      sidecarKey: "resolution",
      defaultByMode: { edit: "auto" },
      options: [
        { value: "auto", label: "Auto", modes: ["edit"] },
        { value: "1K", label: "1K", scale: 1 },
        { value: "2K", label: "2K", scale: 2 },
      ],
    },
    {
      id: "preset",
      kind: "preset",
      label: "Preset",
      options: [
        { value: "logo", label: "logo", sets: { aspect: "square", res: "1K" } },
      ],
    },
    { id: "repo", kind: "repoFolder", label: "Save to repo", options: [] },
  ],
};

const byModel = {
  modes: spec.modes,
  controls: [
    {
      id: "model",
      kind: "list",
      label: "Model",
      default: "mango-v4",
      options: [
        { value: "mango-v4", label: "Mango 4", hint: "Slow" },
        {
          value: "flux2-dev",
          label: "FLUX 2 Dev",
          defaults: { aspect: "square", res: "1K" },
        },
      ],
    },
    {
      id: "aspect",
      kind: "shapes",
      label: "Aspect ratio",
      default: "portrait",
      options: [
        {
          value: "portrait",
          label: "Portrait",
          size: [896, 1152],
          sizes: [
            { when: { res: ["1K"] }, size: [896, 1152] },
            { when: { model: ["mango-v4"], res: ["2K"] }, size: [1792, 2304] },
            { when: { model: ["flux2-dev"], res: ["2K"] }, size: [1280, 1616] },
          ],
        },
        { value: "square", label: "Square", size: [1024, 1024] },
        {
          value: "cinema",
          label: "Cinema",
          size: [1344, 768],
          when: { model: ["mango-v4"] },
        },
      ],
    },
    {
      id: "res",
      kind: "segmented",
      label: "Resolution",
      default: "1K",
      sidecarKey: "resolution",
      options: [
        { value: "1K", label: "1K" },
        { value: "2K", label: "2K" },
        { value: "4K", label: "4K", when: { model: ["mango-v4"] } },
      ],
    },
  ],
};
const at = (id) => byModel.controls.find((c) => c.id === id);
const values = (state) => {
  const {
    [IMAGES_KEY]: _images,
    [VIDEOS_KEY]: _videos,
    ...controls
  } = resolvePanel(state, byModel).values;
  return controls;
};

const videoSpec = {
  modes: [
    { id: "image", label: "Image" },
    { id: "video", label: "Video" },
  ],
  controls: [
    {
      id: "model",
      kind: "list",
      label: "Model",
      options: [
        { value: "img", label: "Image model", modes: ["image"] },
        {
          value: "v15",
          label: "Video 1.5",
          modes: ["video"],
          when: { [VIDEOS_KEY]: ["none"] },
        },
        { value: "v10", label: "Video 1.0", modes: ["video"] },
      ],
    },
    {
      id: "action",
      kind: "segmented",
      label: "Action",
      modes: ["video"],
      when: { [VIDEOS_KEY]: ["attached"] },
      options: [
        { value: "extend", label: "Extend" },
        { value: "edit", label: "Edit" },
      ],
    },
    {
      id: "frame",
      kind: "imagePick",
      label: "Frame",
      modes: ["video"],
      default: "1",
      options: [],
    },
    {
      id: "res",
      kind: "segmented",
      label: "Resolution",
      options: [
        { value: "720p", label: "720p" },
        {
          value: "1080p",
          label: "1080p",
          when: { [IMAGES_KEY]: ["none", "one"], frame: ["1"] },
        },
      ],
    },
    {
      id: "count",
      kind: "number",
      label: "Images",
      modes: ["image"],
      min: 1,
      max: 10,
      default: "1",
      options: [],
    },
    {
      id: "duration",
      kind: "number",
      label: "Duration",
      modes: ["video"],
      min: 1,
      max: 15,
      default: "8",
      unit: "s",
      options: [],
    },
  ],
};

test("attachments drive the mode", () => {
  let state = initialPanelState(spec);
  state = followAttachments(state, spec, 1);
  assert.equal(state.mode, "edit");
  assert.equal(state.images, 1);
  state = followAttachments(state, spec, 2);
  assert.equal(state.mode, "edit");
  state = followAttachments(state, spec, 0);
  assert.equal(state.mode, "generate");
  assert.equal(state.images, 0);
});

test("the payload carries every value control and leaves unset preset and repo out", () => {
  const state = initialPanelState(spec);
  assert.deepEqual(composerPayload(state, spec), {
    v: 1,
    mode: "generate",
    controls: { model: "mango-v4", aspect: "portrait", res: "1K" },
  });
  const full = setRepo(applyPreset(state, spec, "logo"), "bee-garden:assets/");
  assert.deepEqual(composerPayload(full, spec).controls, {
    model: "mango-v4",
    aspect: "square",
    res: "1K",
    preset: "logo",
    repo: "bee-garden:assets/",
  });
  const [name, harness, json] = composerTag(
    "mage",
    composerPayload(full, spec),
  );
  assert.equal(name, "buzz-composer");
  assert.equal(harness, "mage");
  assert.equal(JSON.parse(json).controls.repo, "bee-garden:assets/");
});

test("restoring drops stale values; a mode that follows images starts at the default", () => {
  const saved = toSavedState(
    setRepo(
      pickValue(setMode(initialPanelState(spec), "edit"), spec, "res", "4K"),
      "x:y/",
    ),
    "a fox",
  );
  saved.picks.model = "mango-v2";
  saved.preset = "gone";
  const restored = initialPanelState(spec, saved);
  assert.equal(restored.mode, "generate");
  assert.deepEqual(restored.picks, { model: "mango-v2" });
  assert.equal(restored.preset, null);
  assert.equal(restored.repo, "x:y/");
  assert.equal(saved.prompt, "a fox");
});

test("a model switch keeps what the new model offers", () => {
  const untouched = pickValue(
    initialPanelState(byModel),
    byModel,
    "model",
    "flux2-dev",
  );
  assert.deepEqual(values(untouched), {
    model: "flux2-dev",
    aspect: "portrait",
    res: "1K",
  });
  const picked = pickValue(
    pickValue(initialPanelState(byModel), byModel, "res", "2K"),
    byModel,
    "model",
    "flux2-dev",
  );
  assert.equal(values(picked).res, "2K");
});

test("what the new model lacks becomes its default, and stays on switching back", () => {
  let state = pickValue(initialPanelState(byModel), byModel, "res", "4K");
  state = pickValue(state, byModel, "aspect", "cinema");
  assert.deepEqual(
    optionsFor(at("res"), "generate", values(state)).map((o) => o.value),
    ["1K", "2K", "4K"],
  );
  state = pickValue(state, byModel, "model", "flux2-dev");
  assert.deepEqual(values(state), {
    model: "flux2-dev",
    aspect: "square",
    res: "1K",
  });
  state = pickValue(state, byModel, "model", "mango-v4");
  assert.deepEqual(values(state), {
    model: "mango-v4",
    aspect: "square",
    res: "1K",
  });
});

test("a sidecar with an image attached starts the image mode from its settings", () => {
  const state = stateFromSidecar(
    spec,
    { model_id: "mango-v2", aspect_ratio: "Square", resolution: "4K" },
    "site:img/",
    1,
  );
  assert.equal(state.mode, "edit");
  assert.deepEqual(state.picks, { model: "mango-v2", aspect: "square" });
  assert.equal(state.preset, null);
  assert.equal(state.repo, "site:img/");
  const res = spec.controls.find((control) => control.id === "res");
  assert.equal(effectiveValue(state, res, spec), "auto");
});

test("a pick of images follows the attachments and gates other options", () => {
  let state = setMode(initialPanelState(videoSpec), "video");
  const offered = (s) =>
    optionsFor(
      videoSpec.controls.find((c) => c.id === "res"),
      s.mode,
      resolvePanel(s, videoSpec).values,
      s.images,
    ).map((o) => o.value);
  assert.equal("frame" in composerPayload(state, videoSpec).controls, false);
  assert.deepEqual(offered(state), ["720p", "1080p"]);
  state = followAttachments(state, videoSpec, 1);
  assert.equal(composerPayload(state, videoSpec).controls.frame, "1");
  assert.deepEqual(offered(state), ["720p", "1080p"]);
  assert.deepEqual(offered(pickValue(state, videoSpec, "frame", "none")), [
    "720p",
  ]);
  state = followAttachments(state, videoSpec, 3);
  assert.deepEqual(offered(state), ["720p"]);
  assert.deepEqual(
    optionsFor(videoSpec.controls[2], "video", {}, 2).map((o) => o.label),
    ["None", "Image 1", "Image 2"],
  );
});

test("a video attached shows its own controls; images with it block send", () => {
  let state = followAttachments(
    setMode(initialPanelState(videoSpec), "video"),
    videoSpec,
    0,
    1,
  );
  assert.deepEqual(composerPayload(state, videoSpec).controls, {
    model: "v10",
    action: "extend",
    res: "720p",
    duration: "8",
  });
  assert.equal(sendBlockReason(state, videoSpec), null);
  state = followAttachments(state, videoSpec, 2, 1);
  assert.equal(
    sendBlockReason(state, videoSpec),
    "Attach images or a video, not both",
  );
});

test("Extend is blocked on a video shorter than its minimum", () => {
  const spec = structuredClone(videoSpec);
  spec.controls.find((c) => c.id === "action").options[0].minVideoSeconds = 2;
  const attached = followAttachments(
    setMode(initialPanelState(spec), "video"),
    spec,
    0,
    1,
  );
  assert.equal(
    sendBlockReason(attached, spec, 1.04),
    "Input video must be at least 2s long, the attached video length is 1s",
  );
  assert.equal(sendBlockReason(attached, spec, 2), null);
  assert.equal(sendBlockReason(attached, spec, null), null);
  assert.equal(
    sendBlockReason(pickValue(attached, spec, "action", "edit"), spec, 1),
    null,
  );
});
