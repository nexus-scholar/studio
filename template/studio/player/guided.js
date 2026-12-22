"use strict";
var StudioGuided = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/guided/index.ts
  var index_exports = {};
  __export(index_exports, {
    create: () => create
  });

  // src/guided/progress.ts
  function chronologicalOrder(specs) {
    const order = specs.map((_, index) => index);
    order.sort((a, b) => specs[a].at !== specs[b].at ? specs[a].at - specs[b].at : a - b);
    return order;
  }
  function isDone(status) {
    return status === "resolved" || status === "complete" || status === "skipped";
  }
  function firstPendingAt(specs, states, order, at) {
    for (const candidate of order) {
      if (states[candidate].status === "pending" && specs[candidate].at === at) return candidate;
    }
    return null;
  }
  function firstPendingBetween(specs, states, order, from, to) {
    for (const candidate of order) {
      const at = specs[candidate].at;
      if (states[candidate].status === "pending" && at > from && at <= to) return candidate;
    }
    return null;
  }
  function firstBlockingBetween(specs, states, order, from, to) {
    for (const candidate of order) {
      const at = specs[candidate].at;
      if (specs[candidate].required && !isDone(states[candidate].status) && at >= from && at <= to) {
        return candidate;
      }
    }
    return null;
  }

  // src/guided/snapshots.ts
  function initialProgress() {
    return { status: "pending", response: null, correct: null, attempts: 0, revealed: false };
  }
  function assertNever(value) {
    throw new Error(`Unhandled checkpoint kind: ${String(value)}`);
  }
  function snapshotCheckpoint(spec, progress) {
    const base = {
      at: spec.at,
      prompt: spec.prompt,
      required: spec.required,
      status: progress.status,
      response: progress.response,
      correct: progress.correct,
      attempts: progress.attempts,
      revealed: progress.revealed
    };
    if (spec.explain !== void 0) base.explain = spec.explain;
    if (spec.resetsSimulation !== void 0) base.resetsSimulation = spec.resetsSimulation;
    switch (spec.kind) {
      case "pause":
        return { ...base, kind: "pause" };
      case "response":
        return {
          ...base,
          kind: "response",
          options: spec.options.slice(),
          expectedIndex: spec.expectedIndex
        };
      case "interaction":
        return { ...base, kind: "interaction" };
      default:
        return assertNever(spec);
    }
  }
  function snapshotCheckpoints(specs, states) {
    return specs.map((spec, index) => snapshotCheckpoint(spec, states[index]));
  }

  // src/guided/validation.ts
  function isObject(value) {
    return typeof value === "object" && value !== null && !Array.isArray(value);
  }
  function isFiniteNumber(value) {
    return typeof value === "number" && Number.isFinite(value);
  }
  function isInteger(value) {
    return isFiniteNumber(value) && Math.floor(value) === value;
  }
  function isPacing(value) {
    return value === "selfPaced" || value === "presenterLed";
  }
  function isCheckpointKind(value) {
    return value === "pause" || value === "response" || value === "interaction";
  }
  function validateCheckpoint(value, index, duration) {
    if (!isObject(value)) {
      throw new TypeError(`StudioGuided.create: checkpoint ${index} must be an object`);
    }
    const at = value.at;
    if (!isFiniteNumber(at) || at < 0 || at > duration) {
      throw new TypeError(`StudioGuided.create: checkpoint ${index} needs a finite at between 0 and duration`);
    }
    const kind = value.kind;
    if (!isCheckpointKind(kind)) {
      throw new TypeError(`StudioGuided.create: checkpoint ${index} has an unsupported kind`);
    }
    const prompt = value.prompt;
    if (typeof prompt !== "string") {
      throw new TypeError(`StudioGuided.create: checkpoint ${index} needs a plain-text prompt`);
    }
    const required = value.required;
    if (required !== void 0 && typeof required !== "boolean") {
      throw new TypeError(`StudioGuided.create: checkpoint ${index} required must be a boolean`);
    }
    const explain = typeof value.explain === "string" ? value.explain : void 0;
    const resetsSimulation = typeof value.resetsSimulation === "boolean" ? value.resetsSimulation : void 0;
    const shared = {
      at,
      prompt,
      required: required !== false,
      ...explain === void 0 ? {} : { explain },
      ...resetsSimulation === void 0 ? {} : { resetsSimulation }
    };
    if (kind === "response") {
      const rawOptions = value.options;
      if (!Array.isArray(rawOptions) || rawOptions.length < 2) {
        throw new TypeError(`StudioGuided.create: response ${index} needs at least two options`);
      }
      const entries = rawOptions;
      const options = [];
      for (const option of entries) {
        if (typeof option !== "string") {
          throw new TypeError(`StudioGuided.create: response ${index} options must be text`);
        }
        options.push(option);
      }
      const expectedIndex = value.expectedIndex;
      if (!isInteger(expectedIndex) || expectedIndex < 0 || expectedIndex >= options.length) {
        throw new TypeError(`StudioGuided.create: response ${index} needs a valid expectedIndex`);
      }
      return { ...shared, kind: "response", options, expectedIndex };
    }
    if (kind === "interaction") return { ...shared, kind: "interaction" };
    return { ...shared, kind: "pause" };
  }
  function validateExperience(config, duration) {
    if (!isObject(config)) {
      throw new TypeError("StudioGuided.create: config must be an object");
    }
    if (!isFiniteNumber(duration) || duration <= 0) {
      throw new TypeError("StudioGuided.create: duration must be a positive finite number");
    }
    const rawPacing = config.pacing;
    const pacing = rawPacing === void 0 || rawPacing === null ? "selfPaced" : rawPacing;
    if (!isPacing(pacing)) {
      throw new TypeError(`StudioGuided.create: unsupported pacing "${String(pacing)}"`);
    }
    const rawCheckpoints = config.checkpoints;
    const input = rawCheckpoints === void 0 || rawCheckpoints === null ? [] : rawCheckpoints;
    if (!Array.isArray(input)) {
      throw new TypeError("StudioGuided.create: checkpoints must be an array");
    }
    const entries = input;
    return {
      pacing,
      checkpoints: entries.map((checkpoint, index) => validateCheckpoint(checkpoint, index, duration))
    };
  }

  // src/guided/engine.ts
  function clamp(value, min, max) {
    if (value < min) return min;
    if (value > max) return max;
    return value;
  }
  function createExperience(config, duration) {
    const validated = validateExperience(config, duration);
    const specs = validated.checkpoints;
    const states = specs.map(() => initialProgress());
    const order = chronologicalOrder(specs);
    let pacing = validated.pacing;
    let time = 0;
    let active = null;
    let playing = false;
    let openedByPlayback = false;
    function openCheckpoint(index, fromPlayback) {
      active = index;
      states[index].status = "open";
      time = specs[index].at;
      playing = false;
      openedByPlayback = fromPlayback;
    }
    function closeForSeek() {
      if (active !== null) {
        const status = states[active].status;
        if (status === "open") states[active].status = "pending";
        else if (status === "resolved") states[active].status = "complete";
        active = null;
      }
      openedByPlayback = false;
    }
    function canContinue() {
      if (active === null) return false;
      if (pacing === "presenterLed") return true;
      const spec = specs[active];
      if (spec.kind === "pause") return true;
      if (!spec.required) return true;
      return states[active].status === "resolved";
    }
    function continuePlayback() {
      if (active === null || !canContinue()) return;
      const closed = active;
      const closedAt = specs[closed].at;
      const resume = openedByPlayback;
      const state = states[closed];
      if (state.status === "resolved") state.status = "complete";
      else if (specs[closed].kind === "pause") state.status = "complete";
      else state.status = "skipped";
      active = null;
      const next = firstPendingAt(specs, states, order, closedAt);
      if (next !== null) {
        openCheckpoint(next, resume);
        return;
      }
      openedByPlayback = false;
      if (resume && time < duration) playing = true;
    }
    function play() {
      if (active !== null) {
        if (canContinue()) continuePlayback();
        return;
      }
      if (playing) return;
      if (time >= duration) time = 0;
      playing = true;
      const atCurrent = firstPendingAt(specs, states, order, time);
      if (atCurrent !== null) openCheckpoint(atCurrent, true);
    }
    function pause() {
      playing = false;
    }
    function tick(targetTime) {
      if (!playing) return;
      const value = Number(targetTime);
      if (!Number.isFinite(value)) return;
      const target = clamp(value, 0, duration);
      if (target <= time) return;
      const crossing = firstPendingBetween(specs, states, order, time, target);
      if (crossing !== null) {
        openCheckpoint(crossing, true);
        return;
      }
      time = target;
      if (time >= duration) {
        time = duration;
        playing = false;
      }
    }
    function seek(seconds) {
      const value = Number(seconds);
      if (!Number.isFinite(value)) return;
      const target = clamp(value, 0, duration);
      playing = false;
      openedByPlayback = false;
      if (target < time) {
        closeForSeek();
        time = target;
        return;
      }
      if (target === time) {
        if (active === null && pacing === "selfPaced") {
          const atCurrent = firstBlockingBetween(specs, states, order, time, time);
          if (atCurrent !== null) openCheckpoint(atCurrent, false);
        }
        return;
      }
      if (pacing === "selfPaced") {
        const blocker = firstBlockingBetween(specs, states, order, time, target);
        if (blocker !== null) {
          if (active !== null && active !== blocker) closeForSeek();
          if (active === null) {
            openCheckpoint(blocker, false);
          } else {
            time = specs[blocker].at;
            playing = false;
          }
          return;
        }
      }
      closeForSeek();
      time = target;
    }
    function reset() {
      playing = false;
      openedByPlayback = false;
      active = null;
      time = 0;
      for (const state of states) {
        state.status = "pending";
        state.response = null;
        state.correct = null;
        state.attempts = 0;
        state.revealed = false;
      }
    }
    function replay() {
      closeForSeek();
      time = 0;
      playing = false;
      play();
    }
    function submit(choiceIndex) {
      if (active === null) return;
      const spec = specs[active];
      const state = states[active];
      if (spec.kind !== "response" || state.status !== "open") return;
      if (!isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= spec.options.length) return;
      state.response = choiceIndex;
      state.attempts += 1;
      state.correct = choiceIndex === spec.expectedIndex;
      if (state.correct) state.status = "resolved";
    }
    function reveal() {
      if (active === null || pacing !== "presenterLed") return;
      const spec = specs[active];
      const state = states[active];
      if (spec.kind !== "response") return;
      if (state.status !== "open") return;
      state.revealed = true;
      state.status = "resolved";
    }
    function complete() {
      if (active === null) return;
      if (states[active].status === "open") states[active].status = "resolved";
    }
    function retry() {
      if (active === null) return;
      const spec = specs[active];
      const state = states[active];
      if (spec.kind !== "response" || state.status !== "open") return;
      if (state.response === null) return;
      state.response = null;
      state.correct = null;
      time = spec.at;
      playing = false;
      openedByPlayback = false;
    }
    function setPacing(value) {
      if (!isPacing(value)) return;
      pacing = value;
      playing = false;
    }
    return {
      play,
      pause,
      tick,
      seek,
      reset,
      replay,
      retry,
      setPacing,
      submit,
      reveal,
      complete,
      continue: continuePlayback,
      get time() {
        return time;
      },
      get active() {
        return active;
      },
      get pacing() {
        return pacing;
      },
      get checkpoints() {
        return snapshotCheckpoints(specs, states);
      },
      get canContinue() {
        return canContinue();
      },
      get playing() {
        return playing;
      }
    };
  }

  // src/guided/index.ts
  function create(config, duration) {
    return createExperience(config, duration);
  }
  var namespace = { create };
  if (typeof window !== "undefined" && typeof window.document === "object") {
    window.StudioGuided = namespace;
  }
  return __toCommonJS(index_exports);
})();
if (typeof module === "object" && module && module.exports) module.exports = StudioGuided;
