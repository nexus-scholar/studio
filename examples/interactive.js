"use strict";
(() => {
  // src/examples/dom.ts
  function queryRequired(root, selector) {
    const element = root.querySelector(selector);
    if (!element) throw new Error(`Expected an element matching "${selector}"`);
    return element;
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
  function publishPlayer(player) {
    Object.assign(globalThis, { player });
  }

  // src/examples/interactive.ts
  var HOME = { x: 50, y: 50 };
  var ARROW_STEP = 2;
  var LARGE_STEP = 10;
  var PERCENT_MAX = 100;
  function clampPercent(value) {
    return Math.min(PERCENT_MAX, Math.max(0, value));
  }
  function directionFor(key, step) {
    switch (key) {
      case "ArrowRight":
        return [step, 0];
      case "ArrowLeft":
        return [-step, 0];
      case "ArrowUp":
        return [0, -step];
      case "ArrowDown":
        return [0, step];
      default:
        return null;
    }
  }
  function createInteractiveScene({ stage, point, coords }) {
    let position = { x: HOME.x, y: HOME.y };
    let dragId = null;
    function render() {
      point.style.left = `${position.x}%`;
      point.style.top = `${position.y}%`;
      coords.textContent = `(${Math.round(position.x - 50)}, ${Math.round(50 - position.y)})`;
    }
    function moveTo(clientX, clientY) {
      const rect = stage.getBoundingClientRect();
      position = {
        x: clampPercent((clientX - rect.left) / rect.width * 100),
        y: clampPercent((clientY - rect.top) / rect.height * 100)
      };
      render();
    }
    point.addEventListener("keydown", (event) => {
      const direction = directionFor(event.key, event.shiftKey ? LARGE_STEP : ARROW_STEP);
      if (!direction) return;
      event.preventDefault();
      position = {
        x: clampPercent(position.x + direction[0]),
        y: clampPercent(position.y + direction[1])
      };
      render();
    });
    point.addEventListener("pointerdown", (event) => {
      dragId = event.pointerId;
      try {
        point.setPointerCapture(event.pointerId);
      } catch {
      }
      point.focus({ preventScroll: true });
      moveTo(event.clientX, event.clientY);
      event.preventDefault();
    });
    point.addEventListener("pointermove", (event) => {
      if (event.pointerId === dragId) moveTo(event.clientX, event.clientY);
    });
    function endDrag(event) {
      if (event.pointerId !== dragId) return;
      dragId = null;
      try {
        if (point.hasPointerCapture(event.pointerId)) point.releasePointerCapture(event.pointerId);
      } catch {
      }
    }
    point.addEventListener("pointerup", endDrag);
    point.addEventListener("pointercancel", endDrag);
    render();
    return {
      reset() {
        position = { x: HOME.x, y: HOME.y };
        dragId = null;
        render();
      }
    };
  }
  function startInteractiveExample() {
    const stage = queryRequired(document, "#stage");
    const point = queryRequired(document, "#point");
    const coords = queryRequired(document, "#coords");
    const player = mountPlayer(stage, createInteractiveScene({ stage, point, coords }), {
      mode: "interactive",
      labels: {
        reset: "إِعَادَةُ الضَّبْطِ",
        fullscreen: "مِلْءُ الشَّاشَةِ",
        exitFullscreen: "الْخُرُوجُ مِنْ مِلْءِ الشَّاشَةِ"
      }
    });
    publishPlayer(player);
    return player;
  }
  startInteractiveExample();
})();
