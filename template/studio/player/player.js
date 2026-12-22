/*
 * Studio player — dependency-free, offline, classic script.
 *
 * Usage:
 *   var player = window.Studio.mount(root, scene, {
 *     mode: 'animation',           // or 'interactive'
 *     motion: 'auto',              // 'auto' | 'smooth' | 'reduced' (animation only)
 *     labels: { play: 'Play' },    // optional English-default overrides
 *     guided: {                    // optional 0.3 guided experience
 *       pacing: 'selfPaced',       // or 'presenterLed'
 *       checkpoints: [{ at: 2, kind: 'pause', prompt: 'Look here.' }]
 *     }
 *   });
 *
 * Guided experiences need guided.js (window.StudioGuided) and optionally
 * guided-panel.js (window.StudioGuidedPanel), loaded before mount. The engine
 * owns checkpoint progress; this player owns the clock, drawing and focus.
 *
 * Animation scene contract:
 *   scene.duration          seconds (positive, finite)
 *   scene.draw(seconds, { reducedMotion })   deterministic render at a time
 *   scene.reset()           optional
 *   scene.resize(w, h)      optional
 *   scene.beginInteraction(checkpoint, done)  optional (guided; return cleanup)
 *
 * Interactive scene contract:
 *   scene.reset()           optional — the only lifecycle hook used for reset
 *   scene.resize(w, h)      optional
 *   The player adds reset/fullscreen controls only and never intercepts
 *   scene gestures (no pointer handlers are attached in this mode).
 *
 * The overlay is appended to `root` (which the caller positions); it uses
 * absolute positioning and never reserves layout space in the root.
 */
(function (global) {
  'use strict';

  if (!global || typeof global !== 'object') return;

  var HIDE_DELAY_MS = 2000;
  var SEEK_STEP_SECONDS = 5;
  var MOTION_MODES = ['auto', 'smooth', 'reduced'];

  var DEFAULT_LABELS = {
    play: 'Play',
    pause: 'Pause',
    reset: 'Reset',
    fullscreen: 'Fullscreen',
    exitFullscreen: 'Exit fullscreen',
    seek: 'Seek',
    motion: 'Motion',
    motionAuto: 'Auto',
    motionSmooth: 'Smooth',
    motionReduced: 'Reduced',
    controls: 'Player controls'
  };

  var instances = typeof WeakMap === 'function' ? new WeakMap() : null;
  // A tabindex the player added and kept (as -1) to hold focus after destroy,
  // so the next mount can restore the stage's original tab position.
  var autoTabIndex = typeof WeakMap === 'function' ? new WeakMap() : null;

  function clamp(value, min, max) {
    if (value < min) return min;
    if (value > max) return max;
    return value;
  }

  function formatTime(seconds) {
    var total = Math.max(0, Math.floor(Number(seconds) || 0));
    var hours = Math.floor(total / 3600);
    var minutes = Math.floor((total % 3600) / 60);
    var secs = total % 60;
    var paddedSecs = secs < 10 ? '0' + secs : String(secs);
    if (hours > 0) {
      var paddedMinutes = minutes < 10 ? '0' + minutes : String(minutes);
      return hours + ':' + paddedMinutes + ':' + paddedSecs;
    }
    return minutes + ':' + paddedSecs;
  }

  function sceneDuration(scene) {
    var duration = Number(scene && scene.duration);
    return isFinite(duration) && duration > 0 ? duration : 0;
  }

  function closestSafe(el, selector) {
    try {
      return el && typeof el.closest === 'function' ? el.closest(selector) : null;
    } catch (err) {
      return null;
    }
  }

  function mount(root, scene, options) {
    if (!root || typeof root !== 'object' || typeof root.appendChild !== 'function') {
      throw new TypeError('Studio.mount: root must be a DOM element');
    }
    if (!scene || (typeof scene !== 'object' && typeof scene !== 'function')) {
      throw new TypeError('Studio.mount: scene is required');
    }
    if (options === undefined || options === null) options = {};
    if (typeof options !== 'object') {
      throw new TypeError('Studio.mount: options must be an object');
    }

    var mode = options.mode;
    if (mode === undefined || mode === null) {
      mode = typeof scene.draw === 'function' && sceneDuration(scene) > 0 ? 'animation' : 'interactive';
    }
    if (mode !== 'interactive' && mode !== 'animation') {
      throw new RangeError('Studio.mount: unsupported mode "' + String(mode) + '"');
    }
    if (mode === 'animation') {
      if (typeof scene.draw !== 'function') {
        throw new TypeError('Studio.mount: animation scenes must provide draw(seconds, state)');
      }
      if (!(sceneDuration(scene) > 0)) {
        throw new TypeError('Studio.mount: animation scenes must provide a positive finite duration (seconds)');
      }
    }

    var doc = root.ownerDocument || global.document;
    if (!doc || typeof doc.createElement !== 'function') {
      throw new TypeError('Studio.mount: root must belong to a document');
    }

    var labels = {};
    var key;
    for (key in DEFAULT_LABELS) labels[key] = DEFAULT_LABELS[key];
    var labelOverrides = options.labels || options.label || {};
    if (labelOverrides && typeof labelOverrides === 'object') {
      for (key in labelOverrides) {
        if (Object.prototype.hasOwnProperty.call(labelOverrides, key) && labelOverrides[key] !== undefined) {
          labels[key] = String(labelOverrides[key]);
        }
      }
    }
    // Shorter aliases for the exit-fullscreen and motion-mode strings.
    if (!labelOverrides.exitFullscreen && labelOverrides.fullscreenExit) labels.exitFullscreen = String(labelOverrides.fullscreenExit);
    if (!labelOverrides.motionAuto && labelOverrides.auto) labels.motionAuto = String(labelOverrides.auto);
    if (!labelOverrides.motionSmooth && labelOverrides.smooth) labels.motionSmooth = String(labelOverrides.smooth);
    if (!labelOverrides.motionReduced && labelOverrides.reduced) labels.motionReduced = String(labelOverrides.reduced);

    // Re-mounting the same root replaces its previous player cleanly.
    if (instances) {
      var previous = instances.get(root);
      if (previous && typeof previous.destroy === 'function') previous.destroy();
    }

    var motionMode = 'auto';
    var requestedMotion = options.motion || options.motionMode || options.reducedMotionMode;
    if (typeof options.reducedMotion === 'boolean') {
      requestedMotion = options.reducedMotion ? 'reduced' : 'smooth';
    }
    if (MOTION_MODES.indexOf(requestedMotion) !== -1) motionMode = requestedMotion;

    var media = null;
    try {
      if (typeof global.matchMedia === 'function') {
        media = global.matchMedia('(prefers-reduced-motion: reduce)');
      }
    } catch (err) {
      media = null;
    }

    // Guided experiences are an animation-only extension. Without the
    // `guided` option every line below behaves exactly like the 0.2 player.
    var guided = null;
    if (options.guided !== undefined && options.guided !== null) {
      if (mode !== 'animation') {
        throw new TypeError('Studio.mount: guided experiences require animation mode');
      }
      if (!global.StudioGuided || typeof global.StudioGuided.create !== 'function') {
        throw new TypeError('Studio.mount: guided experiences require StudioGuided (load guided.js first)');
      }
      var guidedEngine = global.StudioGuided.create(options.guided, sceneDuration(scene));
      guided = {
        engine: guidedEngine,
        panel: null,
        lastSignature: null,
        lastActive: undefined,
        interaction: null
      };
    }

    var destroyed = false;
    var playing = false;
    var currentTime = 0;
    var lastTimestamp = null;
    var frameId = null;
    var frameIsTimeout = false;
    var hideTimer = null;
    var lastWidth = null;
    var lastHeight = null;
    var resizeObserver = null;

    var rootHadTabIndex = false;
    try { rootHadTabIndex = typeof root.hasAttribute === 'function' && root.hasAttribute('tabindex'); } catch (err) {}
    var tabIndexRestored = false;
    if (autoTabIndex) {
      var leftoverTabIndex = autoTabIndex.get(root);
      autoTabIndex.delete(root);
      if (leftoverTabIndex !== undefined) {
        var currentTabIndex = null;
        try { currentTabIndex = typeof root.getAttribute === 'function' ? root.getAttribute('tabindex') : null; } catch (err) {}
        // Only reclaim the attribute if it is still the one destroy left behind.
        if (currentTabIndex === leftoverTabIndex) {
          rootHadTabIndex = false;
          // Set 0 in place: removing the attribute would blur the kept focus.
          try {
            root.setAttribute('tabindex', '0');
            tabIndexRestored = true;
          } catch (err) {
            try { root.removeAttribute('tabindex'); } catch (err2) {}
          }
        }
      }
    }
    if (!rootHadTabIndex && !tabIndexRestored && typeof root.setAttribute === 'function') {
      try { root.setAttribute('tabindex', '0'); } catch (err) {}
    }

    function effectiveReducedMotion() {
      if (motionMode === 'reduced') return true;
      if (motionMode === 'smooth') return false;
      return !!(media && media.matches);
    }

    function motionModeLabel() {
      if (motionMode === 'smooth') return labels.motionSmooth;
      if (motionMode === 'reduced') return labels.motionReduced;
      return labels.motionAuto;
    }

    function createButton(action, label, icon) {
      var button = doc.createElement('button');
      button.type = 'button';
      button.className = 'studio-button';
      button.setAttribute('data-action', action);
      button.setAttribute('aria-label', label);
      button.title = label;

      var iconEl = doc.createElement('span');
      iconEl.className = 'studio-icon';
      iconEl.setAttribute('aria-hidden', 'true');
      iconEl.textContent = icon;

      var textEl = doc.createElement('span');
      textEl.className = 'studio-sr-only';
      textEl.textContent = label;

      button.appendChild(iconEl);
      button.appendChild(textEl);
      return { button: button, icon: iconEl, text: textEl };
    }

    function setButtonLabel(parts, label) {
      parts.button.setAttribute('aria-label', label);
      parts.button.title = label;
      parts.text.textContent = label;
    }

    var nav = doc.createElement('nav');
    nav.className = 'studio-controls';
    nav.setAttribute('data-hidden', 'false');
    nav.setAttribute('aria-label', labels.controls);
    nav.setAttribute('data-mode', mode);
    nav.setAttribute('data-motion', motionMode);

    var playParts = null;
    var seekInput = null;
    var timeEl = null;
    var motionParts = null;
    var resetParts = createButton('reset', labels.reset, '↺');
    var fullscreenParts = createButton('fullscreen', labels.fullscreen, '⤢');

    if (mode === 'animation') {
      playParts = createButton('play', labels.play, '▶');
      playParts.button.setAttribute('aria-pressed', 'false');

      seekInput = doc.createElement('input');
      seekInput.type = 'range';
      seekInput.className = 'studio-seek';
      seekInput.setAttribute('data-action', 'seek');
      seekInput.min = '0';
      seekInput.max = String(sceneDuration(scene));
      seekInput.step = '0.01';
      seekInput.value = '0';
      seekInput.setAttribute('aria-label', labels.seek);

      timeEl = doc.createElement('span');
      timeEl.className = 'studio-time';
      timeEl.textContent = formatTime(0) + ' / ' + formatTime(sceneDuration(scene));

      motionParts = createButton('motion', labels.motion + ': ' + motionModeLabel(), '◐');
      motionParts.button.setAttribute('data-motion', motionMode);
    }

    if (playParts) nav.appendChild(playParts.button);
    if (seekInput) nav.appendChild(seekInput);
    if (timeEl) nav.appendChild(timeEl);
    if (motionParts) nav.appendChild(motionParts.button);
    nav.appendChild(resetParts.button);
    nav.appendChild(fullscreenParts.button);

    function isFullscreen() {
      return !!(doc.fullscreenElement || doc.webkitFullscreenElement);
    }

    function updateUI() {
      var duration = sceneDuration(scene);
      if (playParts) {
        var playLabel = playing ? labels.pause : labels.play;
        setButtonLabel(playParts, playLabel);
        playParts.icon.textContent = playing ? '❚❚' : '▶';
        playParts.button.setAttribute('aria-pressed', playing ? 'true' : 'false');
      }
      if (seekInput) {
        seekInput.max = String(duration);
        seekInput.value = String(currentTime);
        seekInput.setAttribute(
          'aria-valuetext',
          formatTime(currentTime) + ' / ' + formatTime(duration)
        );
      }
      if (timeEl) timeEl.textContent = formatTime(currentTime) + ' / ' + formatTime(duration);
      if (motionParts) {
        setButtonLabel(motionParts, labels.motion + ': ' + motionModeLabel());
        motionParts.button.setAttribute('aria-pressed', effectiveReducedMotion() ? 'true' : 'false');
        motionParts.button.setAttribute('data-motion', motionMode);
      }
      nav.setAttribute('data-motion', motionMode);
      var fullscreenLabel = isFullscreen() ? labels.exitFullscreen : labels.fullscreen;
      setButtonLabel(fullscreenParts, fullscreenLabel);
      fullscreenParts.button.setAttribute('aria-pressed', isFullscreen() ? 'true' : 'false');
    }

    function drawCurrent() {
      if (destroyed || mode !== 'animation') return;
      // An open interaction owns the picture; the authored frame returns
      // once it closes (syncGuided draws after cleanup).
      if (guided && guided.interaction) return;
      scene.draw(currentTime, { reducedMotion: effectiveReducedMotion() });
    }

    function guidedActiveIndex() {
      if (!guided) return null;
      var active = guided.engine.active;
      return active === undefined ? null : active;
    }

    function guidedSignature(engine) {
      var parts = [
        String(engine.active),
        String(engine.pacing),
        String(engine.playing),
        String(engine.canContinue),
        String(engine.time)
      ];
      var checkpoints = engine.checkpoints || [];
      for (var i = 0; i < checkpoints.length; i++) {
        var checkpoint = checkpoints[i] || {};
        parts.push([
          checkpoint.at,
          checkpoint.kind,
          checkpoint.status,
          checkpoint.response,
          checkpoint.correct,
          checkpoint.attempts
        ].join(':'));
      }
      return parts.join('|');
    }

    function renderGuidedPanel(focusHeading) {
      if (!guided || !guided.panel) return;
      var engine = guided.engine;
      var active = guidedActiveIndex();
      var signature = guidedSignature(engine);
      if (!focusHeading && signature === guided.lastSignature) return;
      // Nothing is open: the panel has no content to update, so timeline-only
      // changes (scrubbing, motion) do not redraw it.
      if (!focusHeading && active === null && guided.lastActive === null) {
        guided.lastSignature = signature;
        return;
      }
      var panelHadFocus = !!closestSafe(doc.activeElement, '[data-guided-panel]');
      guided.lastSignature = signature;
      guided.lastActive = active;
      guided.panel.render(engine, !!focusHeading);
      // Closing the panel must not strand focus on a removed control.
      if (active === null && panelHadFocus && typeof root.focus === 'function') {
        try { root.focus({ preventScroll: true }); } catch (err) {
          try { root.focus(); } catch (err2) {}
        }
      }
    }

    function closeGuidedInteraction() {
      if (!guided || !guided.interaction) return;
      var record = guided.interaction;
      guided.interaction = null;
      if (record.cleaned) return;
      record.cleaned = true;
      if (typeof record.cleanup === 'function') {
        try { record.cleanup(); } catch (err) {}
      }
    }

    function syncGuidedInteraction() {
      if (!guided) return;
      var engine = guided.engine;
      var active = guidedActiveIndex();
      var record = guided.interaction;
      // Each opening has its own lifetime: a different checkpoint closes it.
      if (record && record.index !== active) {
        closeGuidedInteraction();
        record = null;
      }
      if (record || active === null) return;
      var checkpoints = engine.checkpoints || [];
      var checkpoint = checkpoints[active];
      if (!checkpoint || checkpoint.kind !== 'interaction') return;
      if (typeof scene.beginInteraction !== 'function') {
        // Without the hook the prompt is an informational pause.
        engine.complete();
        return;
      }
      if (checkpoint.resetsSimulation === true && typeof scene.reset === 'function') {
        scene.reset();
      }
      // Draw the authored frame before handing the picture to the scene.
      drawCurrent();
      record = { index: active, cleanup: null, cleaned: false };
      guided.interaction = record;
      var done = function () {
        // done() from an earlier opening must never resolve a later one.
        if (destroyed || !guided || guided.interaction !== record) return;
        guided.engine.complete();
        syncGuided();
      };
      var cleanup = scene.beginInteraction(checkpoint, done);
      if (typeof cleanup === 'function') {
        if (guided && guided.interaction === record) {
          record.cleanup = cleanup;
        } else if (!record.cleaned) {
          // The interaction closed synchronously; still clean up exactly once.
          record.cleaned = true;
          try { cleanup(); } catch (err) {}
        }
      }
    }

    function syncGuided(focusHeading) {
      if (!guided) return;
      var engine = guided.engine;
      var duration = sceneDuration(scene);
      var value = Number(engine.time);
      if (isFinite(value)) currentTime = clamp(value, 0, duration);
      playing = !!engine.playing;
      if (!playing) lastTimestamp = null;
      syncGuidedInteraction();
      drawCurrent();
      updateUI();
      showControls();
      renderGuidedPanel(focusHeading);
    }

    function settleGuided(focusHeading) {
      syncGuided(focusHeading);
      if (destroyed) return;
      if (playing) {
        lastTimestamp = null;
        scheduleFrame();
      } else {
        cancelFrame();
      }
    }

    function dispatchGuided(action, value) {
      if (destroyed || !guided) return;
      var engine = guided.engine;
      if (action === 'submit') engine.submit(value);
      else if (action === 'reveal') engine.reveal();
      else if (action === 'retry') {
        engine.retry();
        settleGuided(true);
        return;
      } else if (action === 'continue') engine.continue();
      else return;
      settleGuided();
    }

    function guidedAction(name, focusHeading) {
      return function (value) {
        if (destroyed || !guided) return;
        guided.engine[name](value);
        settleGuided(focusHeading);
      };
    }

    function clearHideTimer() {
      if (hideTimer !== null) {
        global.clearTimeout(hideTimer);
        hideTimer = null;
      }
    }

    function controlsHaveFocus() {
      return !!nav.querySelector(':focus-visible');
    }

    function restartHideTimer() {
      clearHideTimer();
      if (destroyed || !playing || mode !== 'animation') return;
      // Controls stay available while a guided checkpoint is open.
      if (guided && guidedActiveIndex() !== null) return;
      if (controlsHaveFocus()) return;
      hideTimer = global.setTimeout(function () {
        hideTimer = null;
        if (!destroyed && playing && mode === 'animation' && !controlsHaveFocus()) {
          // Pointer activation can leave focus on Play. Keep keyboard focus visible.
          if (nav.contains(doc.activeElement)) root.focus({preventScroll:true});
          nav.setAttribute('data-hidden', 'true');
          nav.setAttribute('aria-hidden', 'true');
        }
      }, HIDE_DELAY_MS);
    }

    function showControls() {
      if (destroyed) return;
      nav.setAttribute('data-hidden', 'false');
      nav.setAttribute('aria-hidden', 'false');
      restartHideTimer();
    }

    function cancelFrame() {
      if (frameId === null) return;
      if (frameIsTimeout) {
        global.clearTimeout(frameId);
      } else if (typeof global.cancelAnimationFrame === 'function') {
        global.cancelAnimationFrame(frameId);
      }
      frameId = null;
      frameIsTimeout = false;
    }

    function scheduleFrame() {
      cancelFrame();
      if (typeof global.requestAnimationFrame === 'function') {
        frameIsTimeout = false;
        frameId = global.requestAnimationFrame(tick);
      } else {
        frameIsTimeout = true;
        frameId = global.setTimeout(function () {
          frameId = null;
          tick(typeof global.performance !== 'undefined' && global.performance && typeof global.performance.now === 'function'
            ? global.performance.now()
            : Date.now());
        }, 16);
      }
    }

    function tick(timestamp) {
      frameId = null;
      frameIsTimeout = false;
      if (destroyed || !playing) return;
      if (lastTimestamp === null) lastTimestamp = timestamp;
      var delta = (Number(timestamp) - lastTimestamp) / 1000;
      lastTimestamp = Number(timestamp);
      if (!(delta > 0)) delta = 0;
      // A long stall (hidden tab) must not make playback jump.
      if (delta > 1) delta = 1;

      if (guided) {
        // The guided engine owns crossings, ties and gating; it receives an
        // absolute target and may stop short of it at a checkpoint.
        var target = Math.min(currentTime + delta, sceneDuration(scene));
        guided.engine.tick(target);
        syncGuided();
        if (playing && !destroyed) scheduleFrame();
        return;
      }

      var duration = sceneDuration(scene);
      currentTime += delta;

      if (duration > 0 && currentTime >= duration) {
        currentTime = duration;
        playing = false;
        lastTimestamp = null;
        drawCurrent();
        updateUI();
        showControls();
        return;
      }
      drawCurrent();
      updateUI();
      if (playing && !destroyed) scheduleFrame();
    }

    function play() {
      if (destroyed || mode !== 'animation' || playing) return;
      if (guided) {
        guided.engine.play();
        settleGuided();
        return;
      }
      var duration = sceneDuration(scene);
      if (duration > 0 && currentTime >= duration) currentTime = 0;
      playing = true;
      lastTimestamp = null;
      updateUI();
      showControls();
      scheduleFrame();
    }

    function pause() {
      if (destroyed) return;
      if (guided) {
        guided.engine.pause();
        settleGuided();
        return;
      }
      playing = false;
      lastTimestamp = null;
      cancelFrame();
      updateUI();
      showControls();
    }

    function seek(seconds) {
      if (destroyed || mode !== 'animation') return;
      var value = Number(seconds);
      if (!isFinite(value)) return;
      if (guided) {
        var before = guidedActiveIndex();
        guided.engine.seek(clamp(value, 0, sceneDuration(scene)));
        var after = guidedActiveIndex();
        // An explicit seek that opens a checkpoint moves focus to its heading.
        settleGuided(after !== null && after !== before);
        return;
      }
      var duration = sceneDuration(scene);
      currentTime = clamp(value, 0, duration);
      lastTimestamp = null;
      if (playing && duration > 0 && currentTime >= duration) {
        playing = false;
        cancelFrame();
      }
      drawCurrent();
      updateUI();
      showControls();
    }

    function reset() {
      if (destroyed) return;
      if (guided) {
        cancelFrame();
        lastTimestamp = null;
        guided.engine.reset();
        // Release the scene's interaction before resetting its simulation.
        closeGuidedInteraction();
        if (typeof scene.reset === 'function') scene.reset();
        settleGuided();
        return;
      }
      playing = false;
      lastTimestamp = null;
      cancelFrame();
      currentTime = 0;
      if (typeof scene.reset === 'function') scene.reset();
      if (mode === 'animation') {
        drawCurrent();
      } else if (typeof scene.reset !== 'function' && typeof scene.draw === 'function') {
        scene.draw(0, { reducedMotion: effectiveReducedMotion() });
      }
      updateUI();
      showControls();
    }

    function notifyResizeWith(width, height) {
      if (destroyed || typeof scene.resize !== 'function') return;
      var w = Math.round(Number(width) || 0);
      var h = Math.round(Number(height) || 0);
      if (w === lastWidth && h === lastHeight) return;
      lastWidth = w;
      lastHeight = h;
      scene.resize(w, h);
    }

    function notifyResize() {
      var rect = null;
      try { rect = typeof root.getBoundingClientRect === 'function' ? root.getBoundingClientRect() : null; } catch (err) {}
      var width = root.clientWidth || (rect && rect.width) || 0;
      var height = root.clientHeight || (rect && rect.height) || 0;
      notifyResizeWith(width, height);
    }

    function swallowRejection(result) {
      if (result && typeof result.catch === 'function') {
        result.catch(function () {});
      }
    }

    function toggleFullscreen() {
      if (destroyed) return;
      try {
        if (isFullscreen()) {
          if (typeof doc.exitFullscreen === 'function') swallowRejection(doc.exitFullscreen());
          else if (typeof doc.webkitExitFullscreen === 'function') swallowRejection(doc.webkitExitFullscreen());
        } else if (typeof root.requestFullscreen === 'function') {
          swallowRejection(root.requestFullscreen());
        } else if (typeof root.webkitRequestFullscreen === 'function') {
          swallowRejection(root.webkitRequestFullscreen());
        }
      } catch (err) {
        // Fullscreen can be denied (permissions/iframe); controls stay usable.
      }
      showControls();
    }

    function cycleMotion() {
      if (destroyed || mode !== 'animation') return;
      var index = MOTION_MODES.indexOf(motionMode);
      motionMode = MOTION_MODES[(index + 1) % MOTION_MODES.length];
      updateUI();
      drawCurrent();
      showControls();
    }

    function togglePlay() {
      if (playing) pause();
      else play();
    }

    function onNavClick(event) {
      if (destroyed) return;
      var button = closestSafe(event.target, '[data-action]');
      if (!button || !nav.contains(button)) return;
      var action = button.getAttribute('data-action');
      if (action === 'play') togglePlay();
      else if (action === 'reset') reset();
      else if (action === 'fullscreen') toggleFullscreen();
      else if (action === 'motion') cycleMotion();
      // 'seek' is handled by the range input's own input/change events.
    }

    function onSeek() {
      if (destroyed || !seekInput) return;
      seek(parseFloat(seekInput.value));
    }

    function onFullscreenChange() {
      if (destroyed) return;
      updateUI();
      notifyResize();
      showControls();
    }

    function onMediaChange() {
      if (destroyed) return;
      updateUI();
      if (mode === 'animation' && motionMode === 'auto') drawCurrent();
    }

    function onWindowResize() {
      notifyResize();
    }

    function revealOnPointer() {
      // Reveal only — never pause, never preventDefault.
      showControls();
    }

    function onFocusIn() {
      showControls();
    }

    function onFocusOut(event) {
      if (destroyed) return;
      var next = event && event.relatedTarget;
      if (!next || !nav.contains(next)) restartHideTimer();
    }

    function isInteractiveSceneTarget(target) {
      if (!target || target === root) return false;
      var tag = target.tagName ? String(target.tagName).toUpperCase() : '';
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return true;
      return !!closestSafe(target, 'button, a, [role="slider"], [role="button"], [role="textbox"], [tabindex]');
    }

    function onKeyDown(event) {
      if (destroyed || !event) return;
      // The scene handled this key already (or an IME is composing): keep out.
      if (event.defaultPrevented || event.isComposing) return;
      var target = event.target;
      var insideControls = !!(target && nav.contains(target));

      // The guided panel owns every key inside it (options, buttons, fields).
      // Space and arrows there never operate the timeline.
      if (closestSafe(target, '[data-guided-panel]')) return;

      // The seek slider keeps its native keyboard behaviour.
      if (target === seekInput) {
        showControls();
        return;
      }
      // Never hijack keys from scene form controls or interactive scene elements.
      if (!insideControls && isInteractiveSceneTarget(target)) return;
      // While a scene interaction owns stage input, timeline shortcuts wait.
      if (guided && guided.interaction && !insideControls) return;
      if (event.ctrlKey || event.metaKey || event.altKey) return;

      var keyValue = event.key || '';
      var lower = keyValue.length === 1 ? keyValue.toLowerCase() : keyValue;

      if (mode === 'animation') {
        if (keyValue === ' ' || keyValue === 'Spacebar' || event.code === 'Space') {
          // A focused button activates natively on Space — do not double-toggle.
          if (insideControls) return;
          event.preventDefault();
          togglePlay();
          return;
        }
        if (keyValue === 'ArrowRight') { event.preventDefault(); seek(currentTime + SEEK_STEP_SECONDS); return; }
        if (keyValue === 'ArrowLeft') { event.preventDefault(); seek(currentTime - SEEK_STEP_SECONDS); return; }
        if (keyValue === 'Home') { event.preventDefault(); seek(0); return; }
        if (keyValue === 'End') { event.preventDefault(); seek(sceneDuration(scene)); return; }
        if (lower === 'r') { reset(); return; }
        if (lower === 'f') { toggleFullscreen(); return; }
        if (lower === 'm') { cycleMotion(); return; }
      } else {
        if (lower === 'r') { reset(); return; }
        if (lower === 'f') { toggleFullscreen(); return; }
      }
      if (mode === 'animation') showControls();
    }

    function addRootListener(type, handler, options) {
      try { root.addEventListener(type, handler, options); } catch (err) { root.addEventListener(type, handler); }
    }

    function removeRootListener(type, handler) {
      try { root.removeEventListener(type, handler); } catch (err) {}
    }

    var api = {
      play: play,
      pause: pause,
      seek: seek,
      reset: reset,
      destroy: destroy
    };
    if (guided) {
      // Mirror the engine API so hosts can drive a guided experience through
      // the player and still get synchronization and panel updates.
      api.replay = guidedAction('replay');
      api.retry = function () {
        if (destroyed || !guided) return;
        guided.engine.retry();
        settleGuided(true);
      };
      api.setPacing = function (value) {
        if (destroyed || !guided) return;
        var panelHadFocus = !!closestSafe(doc.activeElement, '[data-guided-panel]');
        guided.engine.setPacing(value);
        settleGuided(panelHadFocus);
      };
      api.submit = guidedAction('submit');
      api.reveal = guidedAction('reveal');
      api.complete = guidedAction('complete');
      api.continue = guidedAction('continue');
    }
    var apiProperties = {
      time: {
        enumerable: true,
        get: function () { return currentTime; }
      },
      playing: {
        enumerable: true,
        get: function () { return playing; }
      }
    };
    if (guided) {
      apiProperties.pacing = {
        enumerable: true,
        get: function () { return guided ? guided.engine.pacing : null; }
      };
      apiProperties.active = {
        enumerable: true,
        get: function () { return guidedActiveIndex(); }
      };
      apiProperties.checkpoints = {
        enumerable: true,
        get: function () { return guided ? guided.engine.checkpoints : []; }
      };
      apiProperties.canContinue = {
        enumerable: true,
        get: function () { return guided ? !!guided.engine.canContinue : false; }
      };
    }
    Object.defineProperties(api, apiProperties);

    function destroy() {
      if (destroyed) return;
      var hadFocusInside = false;
      var hadRootFocus = false;
      var guidedPanelElement = null;
      try {
        guidedPanelElement = root.querySelector ? root.querySelector('[data-guided-panel]') : null;
        hadFocusInside = !!(doc.activeElement && (nav.contains(doc.activeElement) ||
          (guidedPanelElement && guidedPanelElement.contains(doc.activeElement))));
        hadRootFocus = doc.activeElement === root;
      } catch (err) {}
      var keepFocus = hadFocusInside || hadRootFocus;

      destroyed = true;
      playing = false;
      lastTimestamp = null;
      cancelFrame();
      clearHideTimer();

      if (guided) {
        // A live interaction gets its single cleanup before the panel goes.
        closeGuidedInteraction();
        if (guided.panel) {
          try { guided.panel.destroy(); } catch (err) {}
          guided.panel = null;
        }
        guided = null;
      }

      try { nav.removeEventListener('click', onNavClick); } catch (err) {}
      if (seekInput) {
        try { seekInput.removeEventListener('input', onSeek); } catch (err) {}
        try { seekInput.removeEventListener('change', onSeek); } catch (err) {}
      }
      removeRootListener('keydown', onKeyDown);
      removeRootListener('focusin', onFocusIn);
      removeRootListener('focusout', onFocusOut);
      removeRootListener('pointermove', revealOnPointer);
      removeRootListener('pointerdown', revealOnPointer);
      removeRootListener('touchstart', revealOnPointer);
      try { doc.removeEventListener('fullscreenchange', onFullscreenChange); } catch (err) {}
      try { doc.removeEventListener('webkitfullscreenchange', onFullscreenChange); } catch (err) {}
      if (media) {
        try {
          if (typeof media.removeEventListener === 'function') media.removeEventListener('change', onMediaChange);
          else if (typeof media.removeListener === 'function') media.removeListener(onMediaChange);
        } catch (err) {}
      }
      if (resizeObserver) {
        try { resizeObserver.disconnect(); } catch (err) {}
        resizeObserver = null;
      }
      if (typeof global.removeEventListener === 'function') {
        global.removeEventListener('resize', onWindowResize);
      }

      if (nav.parentNode === root && typeof root.removeChild === 'function') {
        try { root.removeChild(nav); } catch (err) {}
      } else if (typeof nav.remove === 'function') {
        try { nav.remove(); } catch (err) {}
      }

      if (instances && instances.get(root) === api) instances.delete(root);

      // Restore focus before removing the tabindex we added: once it is gone
      // the root is no longer focusable and focus would fall back to <body>.
      if (hadFocusInside && typeof root.focus === 'function') {
        try { root.focus({ preventScroll: true }); } catch (err) {
          try { root.focus(); } catch (err2) {}
        }
      }

      if (!rootHadTabIndex && typeof root.removeAttribute === 'function') {
        try {
          // Keep a focused root focusable (but out of the tab order); removing
          // tabindex outright would blur it back to <body>. The marker lets the
          // next mount restore the stage's original tab position.
          if (keepFocus && typeof root.setAttribute === 'function') {
            root.setAttribute('tabindex', '-1');
            if (autoTabIndex) autoTabIndex.set(root, '-1');
          } else {
            root.removeAttribute('tabindex');
          }
        } catch (err) {}
      }
    }

    // --- Wire up -------------------------------------------------------
    root.appendChild(nav);
    // The panel mounts after the transport exists so it can place itself
    // before it in DOM order. It is optional: the engine still works
    // without the UI, and 0.2 projects never load either script.
    if (guided && global.StudioGuidedPanel && typeof global.StudioGuidedPanel.mount === 'function') {
      guided.panel = global.StudioGuidedPanel.mount(root, nav, labels, dispatchGuided);
    }
    if (instances) instances.set(root, api);

    nav.addEventListener('click', onNavClick);
    if (seekInput) {
      seekInput.addEventListener('input', onSeek);
      seekInput.addEventListener('change', onSeek);
    }
    addRootListener('keydown', onKeyDown);
    addRootListener('focusin', onFocusIn);
    addRootListener('focusout', onFocusOut);
    if (mode === 'animation') {
      // Passive reveal listeners only: scene gestures are never blocked,
      // and a touch/pointer press reveals controls without pausing.
      addRootListener('pointermove', revealOnPointer, { passive: true });
      addRootListener('pointerdown', revealOnPointer, { passive: true });
      addRootListener('touchstart', revealOnPointer, { passive: true });
    }
    try { doc.addEventListener('fullscreenchange', onFullscreenChange); } catch (err) {}
    try { doc.addEventListener('webkitfullscreenchange', onFullscreenChange); } catch (err) {}
    if (media) {
      try {
        if (typeof media.addEventListener === 'function') media.addEventListener('change', onMediaChange);
        else if (typeof media.addListener === 'function') media.addListener(onMediaChange);
      } catch (err) {}
    }

    if (typeof global.ResizeObserver === 'function') {
      try {
        resizeObserver = new global.ResizeObserver(function (entries) {
          if (destroyed) return;
          var entry = entries && entries[0];
          if (entry && entry.contentRect) notifyResizeWith(entry.contentRect.width, entry.contentRect.height);
          else notifyResize();
        });
        resizeObserver.observe(root);
      } catch (err) {
        resizeObserver = null;
      }
    }
    if (!resizeObserver && typeof global.addEventListener === 'function') {
      global.addEventListener('resize', onWindowResize);
    }

    updateUI();
    notifyResize();
    if (guided) syncGuided();
    else if (mode === 'animation') drawCurrent();

    return api;
  }

  var previousStudio = global.Studio && typeof global.Studio === 'object' ? global.Studio : {};
  var studio = {};
  var existingKey;
  for (existingKey in previousStudio) {
    if (Object.prototype.hasOwnProperty.call(previousStudio, existingKey)) studio[existingKey] = previousStudio[existingKey];
  }
  studio.mount = mount;
  global.Studio = studio;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
