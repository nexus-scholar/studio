"use strict";
(() => {
  // src/player/globals.ts
  var scope = globalThis;

  // src/player/api.ts
  function createPlayerApi(host) {
    const api = {
      play: host.play,
      pause: host.pause,
      seek: host.seek,
      reset: host.reset,
      destroy: host.destroy,
      time: 0,
      playing: false
    };
    const bridge = host.guided();
    if (bridge) {
      api.replay = () => bridge.replay();
      api.retry = () => bridge.retry();
      api.setPacing = (value) => bridge.setPacing(value);
      api.submit = (index) => bridge.submit(index);
      api.reveal = () => bridge.reveal();
      api.complete = () => bridge.complete();
      api.continue = () => bridge.continue();
    }
    const properties = {
      time: {
        enumerable: true,
        get: () => host.time()
      },
      playing: {
        enumerable: true,
        get: () => host.playing()
      }
    };
    if (bridge) {
      properties.pacing = {
        enumerable: true,
        get: () => host.guided()?.engine.pacing ?? null
      };
      properties.active = {
        enumerable: true,
        get: () => host.guided()?.activeIndex() ?? null
      };
      properties.checkpoints = {
        enumerable: true,
        get: () => host.guided()?.engine.checkpoints ?? []
      };
      properties.canContinue = {
        enumerable: true,
        get: () => Boolean(host.guided()?.engine.canContinue)
      };
    }
    Object.defineProperties(api, properties);
    return api;
  }

  // src/player/clock.ts
  function createClock(env) {
    let handle = null;
    let usingTimeout = false;
    let pending = null;
    function cancel() {
      if (handle === null) return;
      if (usingTimeout) env.clearTimeout(handle);
      else if (typeof env.cancelAnimationFrame === "function") env.cancelAnimationFrame(handle);
      handle = null;
      usingTimeout = false;
      pending = null;
    }
    function schedule(callback) {
      cancel();
      pending = callback;
      if (typeof env.requestAnimationFrame === "function") {
        usingTimeout = false;
        handle = env.requestAnimationFrame((timestamp) => {
          handle = null;
          const next = pending;
          pending = null;
          if (next) next(timestamp);
        });
      } else {
        usingTimeout = true;
        handle = env.setTimeout(() => {
          handle = null;
          usingTimeout = false;
          const next = pending;
          pending = null;
          if (!next) return;
          const now = env.performance && typeof env.performance.now === "function" ? env.performance.now() : Date.now();
          next(now);
        }, 16);
      }
    }
    return { schedule, cancel };
  }

  // src/player/dom.ts
  function closestSafe(target, selector) {
    const candidate = target;
    if (!candidate || typeof candidate.closest !== "function") return null;
    try {
      return candidate.closest(selector);
    } catch {
      return null;
    }
  }
  function containsNode(parent, child) {
    if (!child) return false;
    try {
      return parent.contains(child);
    } catch {
      return false;
    }
  }
  function addListener(target, type, handler, options) {
    try {
      target.addEventListener(type, handler, options);
    } catch {
      try {
        target.addEventListener(type, handler);
      } catch {
      }
    }
  }
  function removeListener(target, type, handler) {
    try {
      target.removeEventListener(type, handler);
    } catch {
    }
  }
  function swallowRejection(result) {
    if (!result || typeof result !== "object") return;
    const candidate = result;
    if (typeof candidate.catch === "function") candidate.catch(() => {
    });
  }
  function isFullscreen(doc) {
    const legacy = doc;
    return Boolean(doc.fullscreenElement || legacy.webkitFullscreenElement);
  }
  function toggleFullscreen(doc, element) {
    const legacyDoc = doc;
    const legacyElement = element;
    try {
      if (isFullscreen(doc)) {
        if (typeof doc.exitFullscreen === "function") swallowRejection(doc.exitFullscreen());
        else if (typeof legacyDoc.webkitExitFullscreen === "function") {
          swallowRejection(legacyDoc.webkitExitFullscreen());
        }
      } else if (typeof element.requestFullscreen === "function") {
        swallowRejection(element.requestFullscreen());
      } else if (typeof legacyElement.webkitRequestFullscreen === "function") {
        swallowRejection(legacyElement.webkitRequestFullscreen());
      }
    } catch {
    }
  }
  function focusElement(element) {
    if (!element || typeof element.focus !== "function") return;
    try {
      element.focus({ preventScroll: true });
    } catch {
      try {
        element.focus();
      } catch {
      }
    }
  }

  // src/player/util.ts
  function clamp(value, min, max) {
    if (value < min) return min;
    if (value > max) return max;
    return value;
  }
  function formatTime(seconds) {
    const total = Math.max(0, Math.floor(Number(seconds) || 0));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor(total % 3600 / 60);
    const secs = total % 60;
    const paddedSecs = secs < 10 ? "0" + secs : String(secs);
    if (hours > 0) {
      const paddedMinutes = minutes < 10 ? "0" + minutes : String(minutes);
      return hours + ":" + paddedMinutes + ":" + paddedSecs;
    }
    return minutes + ":" + paddedSecs;
  }
  function sceneDuration(scene) {
    const duration = Number(scene?.duration);
    return Number.isFinite(duration) && duration > 0 ? duration : 0;
  }

  // src/player/controls.ts
  var HIDE_DELAY_MS = 2e3;
  function createControls(env) {
    const { doc, root, labels, mode, actions } = env;
    let destroyed = false;
    let hideTimer = null;
    function createButton(action, label, icon) {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "studio-button";
      button.setAttribute("data-action", action);
      button.setAttribute("aria-label", label);
      button.title = label;
      const iconEl = doc.createElement("span");
      iconEl.className = "studio-icon";
      iconEl.setAttribute("aria-hidden", "true");
      iconEl.textContent = icon;
      const textEl = doc.createElement("span");
      textEl.className = "studio-sr-only";
      textEl.textContent = label;
      button.appendChild(iconEl);
      button.appendChild(textEl);
      return { button, icon: iconEl, text: textEl };
    }
    function setButtonLabel(parts, label) {
      parts.button.setAttribute("aria-label", label);
      parts.button.title = label;
      parts.text.textContent = label;
    }
    function motionModeLabel(motionMode) {
      if (motionMode === "smooth") return labels.motionSmooth;
      if (motionMode === "reduced") return labels.motionReduced;
      return labels.motionAuto;
    }
    const nav = doc.createElement("nav");
    nav.className = "studio-controls";
    nav.setAttribute("data-hidden", "false");
    nav.setAttribute("aria-label", labels.controls);
    nav.setAttribute("data-mode", mode);
    nav.setAttribute("data-motion", "auto");
    let playParts = null;
    let seekInput = null;
    let timeEl = null;
    let motionParts = null;
    const resetParts = createButton("reset", labels.reset, "↺");
    const fullscreenParts = createButton("fullscreen", labels.fullscreen, "⤢");
    if (mode === "animation") {
      playParts = createButton("play", labels.play, "▶");
      playParts.button.setAttribute("aria-pressed", "false");
      seekInput = doc.createElement("input");
      seekInput.type = "range";
      seekInput.className = "studio-seek";
      seekInput.setAttribute("data-action", "seek");
      seekInput.min = "0";
      seekInput.max = "0";
      seekInput.step = "0.01";
      seekInput.value = "0";
      seekInput.setAttribute("aria-label", labels.seek);
      timeEl = doc.createElement("span");
      timeEl.className = "studio-time";
      timeEl.textContent = formatTime(0) + " / " + formatTime(0);
      motionParts = createButton("motion", labels.motion + ": " + motionModeLabel("auto"), "◐");
      motionParts.button.setAttribute("data-motion", "auto");
    }
    if (playParts) nav.appendChild(playParts.button);
    if (seekInput) nav.appendChild(seekInput);
    if (timeEl) nav.appendChild(timeEl);
    if (motionParts) nav.appendChild(motionParts.button);
    nav.appendChild(resetParts.button);
    nav.appendChild(fullscreenParts.button);
    function update(view) {
      if (destroyed) return;
      if (playParts) {
        const playLabel = view.playing ? labels.pause : labels.play;
        setButtonLabel(playParts, playLabel);
        playParts.icon.textContent = view.playing ? "❚❚" : "▶";
        playParts.button.setAttribute("aria-pressed", view.playing ? "true" : "false");
      }
      if (seekInput) {
        seekInput.max = String(view.duration);
        seekInput.value = String(view.time);
        seekInput.setAttribute(
          "aria-valuetext",
          formatTime(view.time) + " / " + formatTime(view.duration)
        );
      }
      if (timeEl) timeEl.textContent = formatTime(view.time) + " / " + formatTime(view.duration);
      if (motionParts) {
        setButtonLabel(motionParts, labels.motion + ": " + motionModeLabel(view.motionMode));
        motionParts.button.setAttribute("aria-pressed", view.reducedMotion ? "true" : "false");
        motionParts.button.setAttribute("data-motion", view.motionMode);
      }
      nav.setAttribute("data-motion", view.motionMode);
      const fullscreen = isFullscreen(doc);
      setButtonLabel(fullscreenParts, fullscreen ? labels.exitFullscreen : labels.fullscreen);
      fullscreenParts.button.setAttribute("aria-pressed", fullscreen ? "true" : "false");
    }
    function clearHideTimer() {
      if (hideTimer !== null) {
        scope.clearTimeout(hideTimer);
        hideTimer = null;
      }
    }
    function controlsHaveFocus() {
      return Boolean(nav.querySelector(":focus-visible"));
    }
    function restartHideTimer() {
      clearHideTimer();
      if (destroyed || !env.canAutoHide()) return;
      if (controlsHaveFocus()) return;
      hideTimer = scope.setTimeout(() => {
        hideTimer = null;
        if (!destroyed && env.canAutoHide() && !controlsHaveFocus()) {
          if (nav.contains(doc.activeElement)) root.focus({ preventScroll: true });
          nav.setAttribute("data-hidden", "true");
          nav.setAttribute("aria-hidden", "true");
        }
      }, HIDE_DELAY_MS);
    }
    function show() {
      if (destroyed) return;
      nav.setAttribute("data-hidden", "false");
      nav.setAttribute("aria-hidden", "false");
      restartHideTimer();
    }
    function onNavClick(event) {
      if (destroyed) return;
      const button = closestSafe(event.target, "[data-action]");
      if (!button || !containsNode(nav, button)) return;
      const action = button.getAttribute("data-action");
      if (action === "play") actions.togglePlay();
      else if (action === "reset") actions.reset();
      else if (action === "fullscreen") actions.toggleFullscreen();
      else if (action === "motion") actions.cycleMotion();
    }
    function onSeek() {
      if (destroyed || !seekInput) return;
      actions.seek(parseFloat(seekInput.value));
    }
    function onFocusIn() {
      show();
    }
    function onFocusOut(event) {
      if (destroyed) return;
      const view = doc.defaultView;
      const FocusEventCtor = view?.FocusEvent;
      const next = typeof FocusEventCtor === "function" ? event instanceof FocusEventCtor ? event.relatedTarget : null : "relatedTarget" in event ? event.relatedTarget : null;
      if (!next || !containsNode(nav, next)) restartHideTimer();
    }
    function revealOnPointer() {
      show();
    }
    addListener(nav, "click", onNavClick);
    if (seekInput) {
      addListener(seekInput, "input", onSeek);
      addListener(seekInput, "change", onSeek);
    }
    addListener(root, "focusin", onFocusIn);
    addListener(root, "focusout", onFocusOut);
    if (mode === "animation") {
      addListener(root, "pointermove", revealOnPointer, { passive: true });
      addListener(root, "pointerdown", revealOnPointer, { passive: true });
      addListener(root, "touchstart", revealOnPointer, { passive: true });
    }
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      clearHideTimer();
      removeListener(nav, "click", onNavClick);
      if (seekInput) {
        removeListener(seekInput, "input", onSeek);
        removeListener(seekInput, "change", onSeek);
      }
      removeListener(root, "focusin", onFocusIn);
      removeListener(root, "focusout", onFocusOut);
      if (mode === "animation") {
        removeListener(root, "pointermove", revealOnPointer);
        removeListener(root, "pointerdown", revealOnPointer);
        removeListener(root, "touchstart", revealOnPointer);
      }
      if (nav.parentNode === root) {
        try {
          root.removeChild(nav);
        } catch {
        }
      } else if (typeof nav.remove === "function") {
        try {
          nav.remove();
        } catch {
        }
      }
    }
    return { nav, seekInput, update, show, destroy };
  }

  // src/player/environment.ts
  function resolveDocument(root) {
    const doc = root.ownerDocument || scope.document;
    if (!doc || typeof doc.createElement !== "function") {
      throw new TypeError("Studio.mount: root must belong to a document");
    }
    return doc;
  }
  function createStageEnvironment(root, doc, handlers) {
    let media = null;
    try {
      if (typeof scope.matchMedia === "function") {
        media = scope.matchMedia("(prefers-reduced-motion: reduce)");
      }
    } catch {
      media = null;
    }
    function onFullscreenChange() {
      handlers.fullscreenChange();
    }
    function onMediaChange() {
      handlers.motionPreferenceChange();
    }
    function measure() {
      let rect = null;
      try {
        rect = typeof root.getBoundingClientRect === "function" ? root.getBoundingClientRect() : null;
      } catch {
        rect = null;
      }
      handlers.resize(root.clientWidth || rect && rect.width || 0, root.clientHeight || rect && rect.height || 0);
    }
    function onWindowResize() {
      measure();
    }
    addListener(doc, "fullscreenchange", onFullscreenChange);
    addListener(doc, "webkitfullscreenchange", onFullscreenChange);
    if (media) {
      try {
        if (typeof media.addEventListener === "function") media.addEventListener("change", onMediaChange);
        else if (typeof media.addListener === "function") media.addListener(onMediaChange);
      } catch {
      }
    }
    let resizeObserver = null;
    const Observer = scope.ResizeObserver;
    if (typeof Observer === "function") {
      try {
        resizeObserver = new Observer((entries) => {
          const entry = entries[0];
          if (entry && entry.contentRect) handlers.resize(entry.contentRect.width, entry.contentRect.height);
          else measure();
        });
        resizeObserver.observe(root);
      } catch {
        resizeObserver = null;
      }
    }
    if (!resizeObserver && typeof scope.addEventListener === "function") {
      scope.addEventListener("resize", onWindowResize);
    }
    let destroyed = false;
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      removeListener(doc, "fullscreenchange", onFullscreenChange);
      removeListener(doc, "webkitfullscreenchange", onFullscreenChange);
      if (media) {
        try {
          if (typeof media.removeEventListener === "function") media.removeEventListener("change", onMediaChange);
          else if (typeof media.removeListener === "function") media.removeListener(onMediaChange);
        } catch {
        }
      }
      if (resizeObserver) {
        try {
          resizeObserver.disconnect();
        } catch {
        }
        resizeObserver = null;
      }
      if (typeof scope.removeEventListener === "function") {
        scope.removeEventListener("resize", onWindowResize);
      }
    }
    return {
      get reducedMotion() {
        return Boolean(media && media.matches);
      },
      measure,
      toggleFullscreen() {
        toggleFullscreen(doc, root);
      },
      destroy
    };
  }

  // src/player/guided.ts
  function createGuidedBridge(engine, host) {
    const state = { engine, panel: null, interaction: null };
    function activeIndex() {
      const active = engine.active;
      return active === void 0 || active === null ? null : active;
    }
    function hasInteraction() {
      return state.interaction !== null;
    }
    function closeInteraction() {
      const record = state.interaction;
      if (!record) return;
      state.interaction = null;
      if (record.cleaned) return;
      record.cleaned = true;
      if (record.cleanup) {
        try {
          record.cleanup();
        } catch {
        }
      }
    }
    function syncInteraction() {
      const active = activeIndex();
      let record = state.interaction;
      if (record && record.index !== active) {
        closeInteraction();
        record = null;
      }
      if (record || active === null) return;
      const checkpoints = engine.checkpoints || [];
      const checkpoint = checkpoints[active];
      if (!checkpoint || checkpoint.kind !== "interaction") return;
      if (typeof host.scene.beginInteraction !== "function") {
        engine.complete();
        return;
      }
      if (checkpoint.resetsSimulation === true && typeof host.scene.reset === "function") {
        host.scene.reset();
      }
      host.drawCurrent();
      const current = { index: active, cleanup: null, cleaned: false };
      state.interaction = current;
      const done = () => {
        if (host.isDestroyed() || state.interaction !== current) return;
        engine.complete();
        sync();
      };
      const cleanup = host.scene.beginInteraction(checkpoint, done);
      if (typeof cleanup === "function") {
        if (state.interaction === current) {
          current.cleanup = cleanup;
        } else if (!current.cleaned) {
          current.cleaned = true;
          try {
            cleanup();
          } catch {
          }
        }
      }
    }
    function renderPanel(focusHeading) {
      const panel = state.panel;
      if (!panel) return;
      panel.render(engine, focusHeading);
    }
    function sync(focusHeading = false) {
      const duration = host.duration();
      const value = Number(engine.time);
      if (Number.isFinite(value)) host.setTime(clamp(value, 0, duration));
      const playing = Boolean(engine.playing);
      host.setPlaying(playing);
      if (!playing) host.clearTimestamp();
      syncInteraction();
      host.drawCurrent();
      host.updateUI();
      host.showControls();
      renderPanel(focusHeading);
    }
    function settle(focusHeading = false) {
      sync(focusHeading);
      if (host.isDestroyed()) return;
      if (engine.playing) {
        host.clearTimestamp();
        host.scheduleFrame();
      } else {
        host.cancelFrame();
      }
    }
    function dispatch(action, value) {
      if (host.isDestroyed()) return;
      if (action === "submit") {
        if (value !== void 0) engine.submit(value);
      } else if (action === "reveal") {
        engine.reveal();
      } else if (action === "retry") {
        engine.retry();
        settle(true);
        return;
      } else if (action === "continue") {
        engine.continue();
      } else {
        return;
      }
      settle();
    }
    function run(action, focusHeading = false) {
      if (host.isDestroyed()) return;
      action();
      settle(focusHeading);
    }
    function replay() {
      run(() => engine.replay());
    }
    function retry() {
      run(() => engine.retry(), true);
    }
    function setPacing(value) {
      const focusHeading = host.panelHasFocus();
      run(() => engine.setPacing(value), focusHeading);
    }
    function submit(index) {
      run(() => engine.submit(index));
    }
    function reveal() {
      run(() => engine.reveal());
    }
    function complete() {
      run(() => engine.complete());
    }
    function continuePlayback() {
      run(() => engine.continue());
    }
    function mountPanel(root, nav, labels, namespace) {
      if (!namespace || typeof namespace.mount !== "function") return;
      state.panel = namespace.mount(root, nav, labels, dispatch);
    }
    function destroy() {
      closeInteraction();
      const panel = state.panel;
      state.panel = null;
      if (panel) {
        try {
          panel.destroy();
        } catch {
        }
      }
    }
    return {
      engine,
      activeIndex,
      hasInteraction,
      sync,
      settle,
      dispatch,
      replay,
      retry,
      setPacing,
      submit,
      reveal,
      complete,
      continue: continuePlayback,
      releaseInteraction: closeInteraction,
      mountPanel,
      destroy
    };
  }

  // src/player/keyboard.ts
  var SEEK_STEP_SECONDS = 5;
  function isKeyboardEvent(event, root) {
    const view = root.ownerDocument?.defaultView;
    const KeyboardEventCtor = view?.KeyboardEvent;
    if (typeof KeyboardEventCtor === "function") return event instanceof KeyboardEventCtor;
    return typeof event.key === "string";
  }
  function isInteractiveSceneTarget(target, root) {
    if (!target || target === root) return false;
    const element = target;
    const tag = element && element.tagName ? String(element.tagName).toUpperCase() : "";
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
    if (element && element.isContentEditable) return true;
    return Boolean(closestSafe(
      target,
      'button, a, [role="slider"], [role="button"], [role="textbox"], [tabindex]'
    ));
  }
  function bindKeyboard(root, nav, seekInput, mode, handlers) {
    function onKeyDown(event) {
      if (!isKeyboardEvent(event, root)) return;
      if (event.defaultPrevented || event.isComposing) return;
      const target = event.target;
      const insideControls = containsNode(nav, target);
      if (closestSafe(target, "[data-guided-panel]")) return;
      if (target === seekInput) {
        handlers.showControls();
        return;
      }
      if (!insideControls && isInteractiveSceneTarget(target, root)) return;
      if (handlers.isInteractionActive() && !insideControls) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;
      const keyValue = event.key || "";
      const lower = keyValue.length === 1 ? keyValue.toLowerCase() : keyValue;
      if (mode === "animation") {
        if (keyValue === " " || keyValue === "Spacebar" || event.code === "Space") {
          if (insideControls) return;
          event.preventDefault();
          handlers.togglePlay();
          return;
        }
        if (keyValue === "ArrowRight") {
          event.preventDefault();
          handlers.seekRelative(SEEK_STEP_SECONDS);
          return;
        }
        if (keyValue === "ArrowLeft") {
          event.preventDefault();
          handlers.seekRelative(-SEEK_STEP_SECONDS);
          return;
        }
        if (keyValue === "Home") {
          event.preventDefault();
          handlers.seek(0);
          return;
        }
        if (keyValue === "End") {
          event.preventDefault();
          handlers.seek(handlers.duration());
          return;
        }
        if (lower === "r") {
          handlers.reset();
          return;
        }
        if (lower === "f") {
          handlers.toggleFullscreen();
          return;
        }
        if (lower === "m") {
          handlers.cycleMotion();
          return;
        }
      } else {
        if (lower === "r") {
          handlers.reset();
          return;
        }
        if (lower === "f") {
          handlers.toggleFullscreen();
          return;
        }
      }
      if (mode === "animation") handlers.showControls();
    }
    addListener(root, "keydown", onKeyDown);
    return () => removeListener(root, "keydown", onKeyDown);
  }

  // src/player/lifecycle.ts
  var instances = /* @__PURE__ */ new WeakMap();
  var autoTabIndex = /* @__PURE__ */ new WeakMap();
  function destroyPreviousInstance(root) {
    const previous2 = instances.get(root);
    if (previous2 && typeof previous2.destroy === "function") previous2.destroy();
  }
  function registerInstance(root, player) {
    instances.set(root, player);
  }
  function unregisterInstance(root, player) {
    if (instances.get(root) === player) instances.delete(root);
  }
  function acquireStageTabIndex(root) {
    let rootHadTabIndex = false;
    try {
      rootHadTabIndex = root.hasAttribute("tabindex");
    } catch {
      rootHadTabIndex = false;
    }
    let tabIndexRestored = false;
    const leftoverTabIndex = autoTabIndex.get(root);
    autoTabIndex.delete(root);
    if (leftoverTabIndex !== void 0) {
      let currentTabIndex = null;
      try {
        currentTabIndex = root.getAttribute("tabindex");
      } catch {
        currentTabIndex = null;
      }
      if (currentTabIndex === leftoverTabIndex) {
        rootHadTabIndex = false;
        try {
          root.setAttribute("tabindex", "0");
          tabIndexRestored = true;
        } catch {
          try {
            root.removeAttribute("tabindex");
          } catch {
          }
        }
      }
    }
    if (!rootHadTabIndex && !tabIndexRestored) {
      try {
        root.setAttribute("tabindex", "0");
      } catch {
      }
    }
    return rootHadTabIndex;
  }
  function releaseStageTabIndex(root, rootHadTabIndex, keepFocus) {
    if (rootHadTabIndex) return;
    try {
      if (keepFocus) {
        root.setAttribute("tabindex", "-1");
        autoTabIndex.set(root, "-1");
      } else {
        root.removeAttribute("tabindex");
      }
    } catch {
    }
  }

  // src/player/labels.ts
  var DEFAULT_LABELS = {
    play: "Play",
    pause: "Pause",
    reset: "Reset",
    fullscreen: "Fullscreen",
    exitFullscreen: "Exit fullscreen",
    seek: "Seek",
    motion: "Motion",
    motionAuto: "Auto",
    motionSmooth: "Smooth",
    motionReduced: "Reduced",
    controls: "Player controls"
  };
  function resolveLabels(overrides) {
    const labels = {};
    for (const [key, value] of Object.entries(DEFAULT_LABELS)) labels[key] = value;
    if (overrides && typeof overrides === "object") {
      for (const key of Object.keys(overrides)) {
        const value = overrides[key];
        if (value !== void 0) labels[key] = String(value);
      }
    }
    if (!overrides?.exitFullscreen && overrides?.fullscreenExit) {
      labels.exitFullscreen = String(overrides.fullscreenExit);
    }
    if (!overrides?.motionAuto && overrides?.auto) labels.motionAuto = String(overrides.auto);
    if (!overrides?.motionSmooth && overrides?.smooth) labels.motionSmooth = String(overrides.smooth);
    if (!overrides?.motionReduced && overrides?.reduced) labels.motionReduced = String(overrides.reduced);
    return labels;
  }

  // src/player/mount.ts
  function isMotionMode(value) {
    return value === "auto" || value === "smooth" || value === "reduced";
  }
  function mount(root, scene, options) {
    if (!root || typeof root !== "object" || typeof root.appendChild !== "function") {
      throw new TypeError("Studio.mount: root must be a DOM element");
    }
    if (!scene || typeof scene !== "object" && typeof scene !== "function") {
      throw new TypeError("Studio.mount: scene is required");
    }
    let opts;
    if (options === void 0 || options === null) opts = {};
    else if (typeof options !== "object") throw new TypeError("Studio.mount: options must be an object");
    else opts = options;
    const requestedMode = opts.mode;
    let mode;
    if (requestedMode === void 0 || requestedMode === null) {
      mode = typeof scene.draw === "function" && sceneDuration(scene) > 0 ? "animation" : "interactive";
    } else {
      mode = requestedMode;
    }
    if (mode !== "interactive" && mode !== "animation") {
      throw new RangeError('Studio.mount: unsupported mode "' + String(mode) + '"');
    }
    if (mode === "animation") {
      if (typeof scene.draw !== "function") {
        throw new TypeError("Studio.mount: animation scenes must provide draw(seconds, state)");
      }
      if (!(sceneDuration(scene) > 0)) {
        throw new TypeError("Studio.mount: animation scenes must provide a positive finite duration (seconds)");
      }
    }
    const doc = resolveDocument(root);
    const labels = resolveLabels(opts.labels ?? opts.label);
    let guidedEngine = null;
    if (opts.guided !== void 0 && opts.guided !== null) {
      if (mode !== "animation") {
        throw new TypeError("Studio.mount: guided experiences require animation mode");
      }
      const guidedNamespace = scope.StudioGuided;
      if (!guidedNamespace || typeof guidedNamespace.create !== "function") {
        throw new TypeError("Studio.mount: guided experiences require StudioGuided (load guided.js first)");
      }
      guidedEngine = guidedNamespace.create(opts.guided, sceneDuration(scene));
    }
    destroyPreviousInstance(root);
    let motionMode = "auto";
    let requestedMotion = opts.motion ?? opts.motionMode ?? opts.reducedMotionMode;
    if (typeof opts.reducedMotion === "boolean") {
      requestedMotion = opts.reducedMotion ? "reduced" : "smooth";
    }
    if (isMotionMode(requestedMotion)) motionMode = requestedMotion;
    let destroyed = false;
    let playing = false;
    let currentTime = 0;
    let lastTimestamp = null;
    let lastWidth = null;
    let lastHeight = null;
    let guidedBridge = null;
    let controls;
    let stopKeyboard = null;
    const environment = createStageEnvironment(root, doc, {
      fullscreenChange: () => {
        if (destroyed) return;
        updateUI();
        notifyResize();
        showControls();
      },
      motionPreferenceChange: () => {
        if (destroyed) return;
        updateUI();
        if (mode === "animation" && motionMode === "auto") drawCurrent();
      },
      resize: (width, height) => {
        if (destroyed) return;
        notifyResizeWith(width, height);
      }
    });
    const rootHadTabIndex = acquireStageTabIndex(root);
    const clock = createClock(scope);
    function duration() {
      return sceneDuration(scene);
    }
    function effectiveReducedMotion() {
      if (motionMode === "reduced") return true;
      if (motionMode === "smooth") return false;
      return environment.reducedMotion;
    }
    function drawCurrent() {
      if (destroyed || mode !== "animation") return;
      if (guidedBridge && guidedBridge.hasInteraction()) return;
      if (typeof scene.draw !== "function") {
        throw new TypeError("Studio.mount: animation scenes must provide draw(seconds, state)");
      }
      scene.draw(currentTime, { reducedMotion: effectiveReducedMotion() });
    }
    function updateUI() {
      controls.update({
        playing,
        time: currentTime,
        duration: duration(),
        motionMode,
        reducedMotion: effectiveReducedMotion()
      });
    }
    function showControls() {
      controls.show();
    }
    function refreshChrome() {
      updateUI();
      showControls();
    }
    function cancelFrame() {
      clock.cancel();
    }
    function scheduleFrame() {
      clock.schedule(tick);
    }
    function consumeDelta(timestamp) {
      if (lastTimestamp === null) lastTimestamp = timestamp;
      let delta = (Number(timestamp) - lastTimestamp) / 1e3;
      lastTimestamp = Number(timestamp);
      if (!(delta > 0)) delta = 0;
      return Math.min(delta, 1);
    }
    function advanceTimeline(delta) {
      const total = duration();
      currentTime += delta;
      if (total > 0 && currentTime >= total) {
        currentTime = total;
        playing = false;
        lastTimestamp = null;
        drawCurrent();
        refreshChrome();
        return false;
      }
      drawCurrent();
      updateUI();
      return true;
    }
    function tick(timestamp) {
      if (destroyed || !playing) return;
      const delta = consumeDelta(timestamp);
      if (guidedBridge) {
        guidedBridge.engine.tick(Math.min(currentTime + delta, duration()));
        guidedBridge.sync();
      } else if (!advanceTimeline(delta)) {
        return;
      }
      if (playing && !destroyed) scheduleFrame();
    }
    function play() {
      if (destroyed || mode !== "animation" || playing) return;
      if (guidedBridge) {
        guidedBridge.engine.play();
        guidedBridge.settle();
        return;
      }
      const total = duration();
      if (total > 0 && currentTime >= total) currentTime = 0;
      playing = true;
      lastTimestamp = null;
      refreshChrome();
      scheduleFrame();
    }
    function pause() {
      if (destroyed) return;
      if (guidedBridge) {
        guidedBridge.engine.pause();
        guidedBridge.settle();
        return;
      }
      playing = false;
      lastTimestamp = null;
      cancelFrame();
      refreshChrome();
    }
    function seek(seconds) {
      if (destroyed || mode !== "animation") return;
      const value = Number(seconds);
      if (!Number.isFinite(value)) return;
      if (guidedBridge) {
        const before = guidedBridge.activeIndex();
        guidedBridge.engine.seek(clamp(value, 0, duration()));
        const after = guidedBridge.activeIndex();
        guidedBridge.settle(after !== null && after !== before);
        return;
      }
      const total = duration();
      currentTime = clamp(value, 0, total);
      lastTimestamp = null;
      if (playing && total > 0 && currentTime >= total) {
        playing = false;
        cancelFrame();
      }
      drawCurrent();
      refreshChrome();
    }
    function reset() {
      if (destroyed) return;
      if (guidedBridge) {
        cancelFrame();
        lastTimestamp = null;
        guidedBridge.engine.reset();
        guidedBridge.releaseInteraction();
        if (typeof scene.reset === "function") scene.reset();
        guidedBridge.settle();
        return;
      }
      playing = false;
      lastTimestamp = null;
      cancelFrame();
      currentTime = 0;
      if (typeof scene.reset === "function") scene.reset();
      if (mode === "animation") {
        drawCurrent();
      } else if (typeof scene.reset !== "function" && typeof scene.draw === "function") {
        scene.draw(0, { reducedMotion: effectiveReducedMotion() });
      }
      refreshChrome();
    }
    function notifyResizeWith(width, height) {
      if (destroyed || typeof scene.resize !== "function") return;
      const w = Math.round(Number(width) || 0);
      const h = Math.round(Number(height) || 0);
      if (w === lastWidth && h === lastHeight) return;
      lastWidth = w;
      lastHeight = h;
      scene.resize(w, h);
    }
    function notifyResize() {
      environment.measure();
    }
    function toggleFullscreen2() {
      if (destroyed) return;
      environment.toggleFullscreen();
      showControls();
    }
    function cycleMotion() {
      if (destroyed || mode !== "animation") return;
      if (motionMode === "auto") motionMode = "smooth";
      else if (motionMode === "smooth") motionMode = "reduced";
      else motionMode = "auto";
      updateUI();
      drawCurrent();
      showControls();
    }
    function togglePlay() {
      if (playing) pause();
      else play();
    }
    const actions = {
      togglePlay: () => togglePlay(),
      reset: () => reset(),
      toggleFullscreen: () => toggleFullscreen2(),
      cycleMotion: () => cycleMotion(),
      seek: (seconds) => seek(seconds)
    };
    controls = createControls({
      doc,
      root,
      labels,
      mode,
      actions,
      canAutoHide: () => playing && mode === "animation" && (!guidedBridge || guidedBridge.activeIndex() === null)
    });
    if (guidedEngine) {
      guidedBridge = createGuidedBridge(guidedEngine, {
        scene,
        duration,
        setTime: (value) => {
          currentTime = value;
        },
        setPlaying: (value) => {
          playing = value;
        },
        clearTimestamp: () => {
          lastTimestamp = null;
        },
        drawCurrent,
        updateUI,
        showControls,
        scheduleFrame,
        cancelFrame,
        panelHasFocus: () => Boolean(closestSafe(doc.activeElement, "[data-guided-panel]")),
        isDestroyed: () => destroyed
      });
    }
    const api = createPlayerApi({
      play,
      pause,
      seek,
      reset,
      destroy,
      time: () => currentTime,
      playing: () => playing,
      guided: () => guidedBridge
    });
    root.appendChild(controls.nav);
    if (guidedBridge) {
      guidedBridge.mountPanel(root, controls.nav, labels, scope.StudioGuidedPanel);
    }
    registerInstance(root, api);
    stopKeyboard = bindKeyboard(root, controls.nav, controls.seekInput, mode, {
      togglePlay,
      seek,
      seekRelative: (deltaSeconds) => seek(currentTime + deltaSeconds),
      duration,
      reset,
      toggleFullscreen: toggleFullscreen2,
      cycleMotion,
      showControls,
      isInteractionActive: () => Boolean(guidedBridge && guidedBridge.hasInteraction())
    });
    updateUI();
    notifyResize();
    if (guidedBridge) guidedBridge.sync();
    else if (mode === "animation") drawCurrent();
    function destroy() {
      if (destroyed) return;
      let hadFocusInside = false;
      let hadRootFocus = false;
      let guidedPanelElement = null;
      try {
        guidedPanelElement = root.querySelector("[data-guided-panel]");
        hadFocusInside = Boolean(doc.activeElement && (controls.nav.contains(doc.activeElement) || guidedPanelElement && guidedPanelElement.contains(doc.activeElement)));
        hadRootFocus = doc.activeElement === root;
      } catch {
        hadFocusInside = false;
        hadRootFocus = false;
      }
      const keepFocus = hadFocusInside || hadRootFocus;
      destroyed = true;
      playing = false;
      lastTimestamp = null;
      cancelFrame();
      if (guidedBridge) {
        guidedBridge.destroy();
        guidedBridge = null;
      }
      if (stopKeyboard) {
        stopKeyboard();
        stopKeyboard = null;
      }
      environment.destroy();
      controls.destroy();
      unregisterInstance(root, api);
      if (hadFocusInside) focusElement(root);
      releaseStageTabIndex(root, rootHadTabIndex, keepFocus);
    }
    return api;
  }

  // src/player/index.ts
  var previous = scope.Studio && typeof scope.Studio === "object" ? scope.Studio : {};
  var studio = {};
  for (const key of Object.keys(previous)) studio[key] = previous[key];
  studio.mount = mount;
  scope.Studio = studio;
})();
