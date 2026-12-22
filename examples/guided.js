"use strict";
(() => {
  // src/examples/dom.ts
  function queryRequired(root, selector) {
    const element = root.querySelector(selector);
    if (!element) throw new Error(`Expected an element matching "${selector}"`);
    return element;
  }

  // src/examples/guided-checkpoints.ts
  var GUIDED_CHECKPOINTS = [
    {
      at: 2,
      kind: "pause",
      prompt: "The base stays 4. Area = ½ × base × height."
    },
    {
      at: 4,
      kind: "response",
      prompt: "The height doubles from 2 to 4. What happens to the area?",
      options: ["It stays 4", "It doubles to 8", "It quadruples to 16"],
      expectedIndex: 1,
      explain: "With a fixed base of 4, the area is twice the height."
    },
    {
      at: 6,
      kind: "interaction",
      prompt: "Drag the apex or use the arrow keys until the area is 6."
    }
  ];

  // src/examples/guided-triangle.ts
  var DURATION = 8;
  var BASE = 4;
  var UNIT = 64;
  var CENTER_X = 240;
  var BASE_Y = 400;
  var BASE_LEFT = CENTER_X - BASE * UNIT / 2;
  var BASE_RIGHT = CENTER_X + BASE * UNIT / 2;
  var MIN_HEIGHT = 1;
  var MAX_HEIGHT = 3.5;
  var STEP = 0.1;
  var BIG_STEP = 0.5;
  var TARGET_AREA = 6;
  var TOLERANCE = 0.05;
  var SNAP_STEPS_PER_UNIT = 20;
  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }
  function snap(value) {
    return Math.round(value * SNAP_STEPS_PER_UNIT) / SNAP_STEPS_PER_UNIT;
  }
  function areaOf(height) {
    return 2 * height;
  }
  function heightAt(seconds) {
    return 1 + seconds / 4;
  }
  function apexY(height) {
    return BASE_Y - height * UNIT;
  }
  function createTriangleScene({ elements, pausePlayer }) {
    const {
      svg,
      apex,
      triangle,
      heightLine,
      heightLabel,
      heightValue,
      areaValue,
      targetValue,
      targetGroup,
      status
    } = elements;
    const state = {
      time: 0,
      reducedMotion: false,
      simHeight: null,
      interaction: null,
      interactionToken: 0
    };
    let pointerId = null;
    function currentHeight() {
      return state.simHeight ?? heightAt(state.time);
    }
    function render(height, showTarget) {
      const y = apexY(height);
      const area = areaOf(height);
      const matched = Math.abs(area - TARGET_AREA) <= TOLERANCE;
      const interaction = state.interaction;
      triangle.setAttribute(
        "points",
        `${BASE_LEFT},${BASE_Y} ${BASE_RIGHT},${BASE_Y} ${CENTER_X},${y.toFixed(2)}`
      );
      heightLine.setAttribute("y2", y.toFixed(2));
      heightLabel.textContent = `h = ${height.toFixed(2)}`;
      apex.setAttribute("transform", `translate(${CENTER_X} ${y.toFixed(2)})`);
      heightValue.textContent = height.toFixed(2);
      areaValue.textContent = area.toFixed(2);
      targetGroup.setAttribute("data-visible", showTarget ? "true" : "false");
      apex.setAttribute("data-active", showTarget ? "true" : "false");
      let valueText = `Height ${height.toFixed(2)} units, area ${area.toFixed(2)} square units`;
      if (showTarget) {
        valueText += matched ? ", target reached" : ", target area 6";
        if (matched) targetValue.textContent = "target reached ✓";
        else if (interaction?.completed) targetValue.textContent = "continue available";
        else targetValue.textContent = "target 6.00";
      } else {
        targetValue.textContent = "";
      }
      targetValue.classList.toggle("is-reached", matched || !!interaction?.completed);
      apex.setAttribute("aria-valuenow", height.toFixed(2));
      apex.setAttribute("aria-valuetext", valueText);
    }
    function renderAuthored(seconds, reducedMotion) {
      const shown = reducedMotion ? Math.floor(seconds / 2) * 2 : seconds;
      render(heightAt(clamp(shown, 0, DURATION)), false);
    }
    function checkTarget(token) {
      const interaction = state.interaction;
      if (!interaction || interaction.token !== token || interaction.completed) return;
      if (Math.abs(areaOf(currentHeight()) - TARGET_AREA) > TOLERANCE) return;
      interaction.completed = true;
      status.textContent = "Target reached. Area 6.00. Continue is available.";
      render(currentHeight(), true);
      interaction.done();
    }
    function setHeight(next) {
      if (state.simHeight === null) state.simHeight = heightAt(state.time);
      state.simHeight = snap(clamp(next, MIN_HEIGHT, MAX_HEIGHT));
      render(state.simHeight, state.interaction !== null);
      if (state.interaction) checkTarget(state.interaction.token);
    }
    function toSvgPoint(clientX, clientY) {
      const matrix = svg.getScreenCTM();
      if (!matrix || typeof svg.createSVGPoint !== "function") return null;
      const point = svg.createSVGPoint();
      point.x = clientX;
      point.y = clientY;
      return point.matrixTransform(matrix.inverse());
    }
    function moveFromPointer(event) {
      const point = toSvgPoint(event.clientX, event.clientY);
      if (!point) return;
      setHeight((BASE_Y - point.y) / UNIT);
    }
    function endPointer() {
      if (pointerId === null) return;
      try {
        if (apex.hasPointerCapture(pointerId)) apex.releasePointerCapture(pointerId);
      } catch {
      }
      pointerId = null;
    }
    apex.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      apex.focus({ preventScroll: true });
      pausePlayer();
      pointerId = event.pointerId;
      try {
        apex.setPointerCapture(event.pointerId);
      } catch {
      }
      moveFromPointer(event);
    });
    apex.addEventListener("pointermove", (event) => {
      if (pointerId === null || event.pointerId !== pointerId) return;
      event.preventDefault();
      moveFromPointer(event);
    });
    apex.addEventListener("pointerup", (event) => {
      if (event.pointerId === pointerId) endPointer();
    });
    apex.addEventListener("pointercancel", endPointer);
    apex.addEventListener("lostpointercapture", endPointer);
    apex.addEventListener("keydown", (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey) return;
      const current = currentHeight();
      let next = null;
      if (event.key === "ArrowUp" || event.key === "ArrowRight") next = current + STEP;
      else if (event.key === "ArrowDown" || event.key === "ArrowLeft") next = current - STEP;
      else if (event.key === "PageUp") next = current + BIG_STEP;
      else if (event.key === "PageDown") next = current - BIG_STEP;
      else if (event.key === "Home") next = MIN_HEIGHT;
      else if (event.key === "End") next = MAX_HEIGHT;
      if (next === null) return;
      event.preventDefault();
      event.stopPropagation();
      pausePlayer();
      setHeight(next);
    });
    return {
      duration: DURATION,
      draw(seconds, settings) {
        state.time = clamp(seconds || 0, 0, DURATION);
        state.reducedMotion = settings.reducedMotion;
        if (state.interaction) return;
        renderAuthored(state.time, state.reducedMotion);
      },
      reset() {
        state.interaction = null;
        state.interactionToken += 1;
        state.simHeight = null;
        state.time = 0;
        endPointer();
        status.textContent = "";
        renderAuthored(0, state.reducedMotion);
      },
      beginInteraction(checkpoint, done) {
        if (checkpoint.kind !== "interaction") return void 0;
        const height = state.simHeight ?? heightAt(state.time);
        state.simHeight = height;
        const token = ++state.interactionToken;
        state.interaction = { token, done, completed: false };
        render(height, true);
        const timer = window.setTimeout(() => {
          if (state.interaction?.token === token) checkTarget(token);
        }, 0);
        return () => {
          window.clearTimeout(timer);
          if (!state.interaction || state.interaction.token !== token) return;
          state.interaction = null;
          state.interactionToken += 1;
          endPointer();
          renderAuthored(state.time, state.reducedMotion);
        };
      }
    };
  }

  // src/examples/studio.ts
  function studioMount() {
    const mount = Studio?.mount;
    if (typeof mount !== "function") {
      throw new Error("The Studio player script must load before this example");
    }
    return mount;
  }
  function mountPlayer(root, scene, options) {
    return studioMount()(root, scene, options);
  }
  function isGuidedPlayer(player) {
    return typeof player.replay === "function" && typeof player.retry === "function" && typeof player.setPacing === "function" && typeof player.submit === "function" && typeof player.reveal === "function" && typeof player.complete === "function" && typeof player.continue === "function" && typeof player.pacing === "string";
  }
  function mountGuided(root, scene, options) {
    const player = mountPlayer(root, scene, options);
    if (!isGuidedPlayer(player)) {
      throw new Error("The guided player extension must load before this example");
    }
    return player;
  }
  function publishPlayer(player) {
    Object.assign(globalThis, { player });
  }

  // src/examples/guided.ts
  function isPacing(value) {
    return value === "selfPaced" || value === "presenterLed";
  }
  function readTriangleElements() {
    return {
      svg: queryRequired(document, "#scene"),
      apex: queryRequired(document, "#apex"),
      triangle: queryRequired(document, "#triangle"),
      heightLine: queryRequired(document, "#height-line"),
      heightLabel: queryRequired(document, "#height-label"),
      heightValue: queryRequired(document, "#height-value"),
      areaValue: queryRequired(document, "#area-value"),
      targetValue: queryRequired(document, "#target-value"),
      targetGroup: queryRequired(document, "#target-group"),
      status: queryRequired(document, "#status")
    };
  }
  function startGuidedExample() {
    const stage = queryRequired(document, "#stage");
    const pacing = queryRequired(document, "#pacing");
    const elements = readTriangleElements();
    let player = null;
    const scene = createTriangleScene({
      elements,
      pausePlayer: () => {
        player?.pause();
      }
    });
    player = mountGuided(stage, scene, {
      mode: "animation",
      motion: "auto",
      guided: {
        pacing: "selfPaced",
        checkpoints: GUIDED_CHECKPOINTS
      }
    });
    publishPlayer(player);
    pacing.value = player.pacing;
    pacing.addEventListener("change", () => {
      if (isPacing(pacing.value)) player?.setPacing(pacing.value);
      if (player) pacing.value = player.pacing;
      elements.status.textContent = `Pacing: ${pacing.value === "presenterLed" ? "Presenter-led" : "Self-paced"}.`;
    });
    return player;
  }
  startGuidedExample();
})();
