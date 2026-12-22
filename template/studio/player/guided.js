/*
 * Studio guided experiences engine — dependency-free, classic script.
 *
 *   var engine = window.StudioGuided.create(guidedConfig, sceneDuration);
 *
 * The engine owns checkpoint order, pacing and progress only. It has no DOM
 * and no clock: the player draws engine.time, calls tick(target) from its
 * animation frames and renders the panel described by engine.active.
 *
 * Checkpoint status values in the snapshots returned by `checkpoints`:
 *   pending   not opened yet (a previous response may still be present)
 *   open      panel open, not resolved
 *   resolved  panel open and resolved (expected choice, reveal or complete)
 *   complete  closed after resolution or acknowledgement
 *   skipped   closed unresolved (optional, or presenter-led continue)
 *
 * A presenter-led reveal resolves a response and sets `revealed: true` in its
 * snapshot. It keeps any real response and never invents a participant choice.
 *
 * Methods return nothing; read the getters after each synchronous call.
 */
(function (global) {
  'use strict';

  var PACINGS = ['selfPaced', 'presenterLed'];
  var KINDS = ['pause', 'response', 'interaction'];
  // Documented author fields exposed by the checkpoint snapshots. Unknown or
  // nested metadata is not supported: it would be shared by reference and
  // could be mutated through the snapshot.
  var SNAPSHOT_FIELDS = [
    'at', 'kind', 'prompt', 'required', 'options', 'expectedIndex',
    'explain', 'resetsSimulation'
  ];

  function has(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function isFiniteNumber(value) {
    return typeof value === 'number' && isFinite(value);
  }

  function isInteger(value) {
    return isFiniteNumber(value) && Math.floor(value) === value;
  }

  function clamp(value, min, max) {
    if (value < min) return min;
    if (value > max) return max;
    return value;
  }

  function copyField(value) {
    return Array.isArray(value) ? value.slice() : value;
  }

  function create(config, duration) {
    if (!config || typeof config !== 'object' || Array.isArray(config)) {
      throw new TypeError('StudioGuided.create: config must be an object');
    }
    if (!isFiniteNumber(duration) || duration <= 0) {
      throw new TypeError('StudioGuided.create: duration must be a positive finite number');
    }

    var pacing = config.pacing === undefined || config.pacing === null ? 'selfPaced' : config.pacing;
    if (PACINGS.indexOf(pacing) === -1) {
      throw new TypeError('StudioGuided.create: unsupported pacing "' + String(pacing) + '"');
    }

    var input = config.checkpoints === undefined || config.checkpoints === null ? [] : config.checkpoints;
    if (!Array.isArray(input)) {
      throw new TypeError('StudioGuided.create: checkpoints must be an array');
    }

    var specs = [];
    var states = [];
    var order = [];
    var index;

    for (index = 0; index < input.length; index++) {
      var checkpoint = input[index];
      if (!checkpoint || typeof checkpoint !== 'object' || Array.isArray(checkpoint)) {
        throw new TypeError('StudioGuided.create: checkpoint ' + index + ' must be an object');
      }
      if (!isFiniteNumber(checkpoint.at) || checkpoint.at < 0 || checkpoint.at > duration) {
        throw new TypeError('StudioGuided.create: checkpoint ' + index + ' needs a finite at between 0 and duration');
      }
      if (KINDS.indexOf(checkpoint.kind) === -1) {
        throw new TypeError('StudioGuided.create: checkpoint ' + index + ' has an unsupported kind');
      }
      if (typeof checkpoint.prompt !== 'string') {
        throw new TypeError('StudioGuided.create: checkpoint ' + index + ' needs a plain-text prompt');
      }
      if (checkpoint.required !== undefined && typeof checkpoint.required !== 'boolean') {
        throw new TypeError('StudioGuided.create: checkpoint ' + index + ' required must be a boolean');
      }

      var options = null;
      if (checkpoint.kind === 'response') {
        if (!Array.isArray(checkpoint.options) || checkpoint.options.length < 2) {
          throw new TypeError('StudioGuided.create: response ' + index + ' needs at least two options');
        }
        options = checkpoint.options.slice();
        for (var option = 0; option < options.length; option++) {
          if (typeof options[option] !== 'string') {
            throw new TypeError('StudioGuided.create: response ' + index + ' options must be text');
          }
        }
        if (!isInteger(checkpoint.expectedIndex) ||
            checkpoint.expectedIndex < 0 || checkpoint.expectedIndex >= options.length) {
          throw new TypeError('StudioGuided.create: response ' + index + ' needs a valid expectedIndex');
        }
      }

      // Snapshot the supported author fields now; later edits to the config
      // must not leak into the engine or into the defensive checkpoint getter.
      var fields = {};
      for (var field = 0; field < SNAPSHOT_FIELDS.length; field++) {
        var name = SNAPSHOT_FIELDS[field];
        if (has(checkpoint, name)) fields[name] = copyField(checkpoint[name]);
      }
      fields.required = checkpoint.required !== false;
      if (options) fields.options = options.slice();

      specs.push({
        at: checkpoint.at,
        kind: checkpoint.kind,
        required: checkpoint.required !== false,
        options: options,
        expectedIndex: checkpoint.expectedIndex,
        fields: fields
      });
      states.push({ status: 'pending', response: null, correct: null, attempts: 0, revealed: false });
      order.push(index);
    }

    // Chronological order, preserving author order for tied timestamps.
    order.sort(function (a, b) {
      if (specs[a].at !== specs[b].at) return specs[a].at - specs[b].at;
      return a - b;
    });

    var time = 0;
    var active = null;
    var playing = false;
    // How the open panel was reached: playback resumes on Continue, a seek or
    // retry leaves the player paused.
    var openedByPlayback = false;

    function isDone(i) {
      var status = states[i].status;
      return status === 'resolved' || status === 'complete' || status === 'skipped';
    }

    function firstPendingAt(at) {
      for (var i = 0; i < order.length; i++) {
        var candidate = order[i];
        if (states[candidate].status === 'pending' && specs[candidate].at === at) {
          return candidate;
        }
      }
      return null;
    }

    function firstPendingBetween(from, to) {
      for (var i = 0; i < order.length; i++) {
        var candidate = order[i];
        var at = specs[candidate].at;
        if (states[candidate].status === 'pending' && at > from && at <= to) {
          return candidate;
        }
      }
      return null;
    }

    function firstBlockingBetween(from, to) {
      for (var i = 0; i < order.length; i++) {
        var candidate = order[i];
        var at = specs[candidate].at;
        if (specs[candidate].required && !isDone(candidate) &&
            at >= from && at <= to) {
          return candidate;
        }
      }
      return null;
    }

    function openCheckpoint(i, fromPlayback) {
      active = i;
      states[i].status = 'open';
      time = specs[i].at;
      playing = false;
      openedByPlayback = !!fromPlayback;
    }

    // Closing for navigation keeps progress: an unresolved panel can open
    // again, a resolved one stays closed.
    function closeForSeek() {
      if (active !== null) {
        var status = states[active].status;
        if (status === 'open') states[active].status = 'pending';
        else if (status === 'resolved') states[active].status = 'complete';
        active = null;
      }
      openedByPlayback = false;
    }

    function play() {
      if (active !== null) {
        if (canContinue()) continuePlayback();
        return;
      }
      if (playing) return;
      if (time >= duration) time = 0;
      playing = true;
      var atCurrent = firstPendingAt(time);
      if (atCurrent !== null) openCheckpoint(atCurrent, true);
    }

    function pause() {
      playing = false;
    }

    function tick(targetTime) {
      if (!playing) return;
      var target = Number(targetTime);
      if (!isFinite(target)) return;
      target = clamp(target, 0, duration);
      if (target <= time) return;

      // A long frame still stops exactly at the earliest crossing.
      var crossing = firstPendingBetween(time, target);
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
      var value = Number(seconds);
      if (!isFinite(value)) return;
      value = clamp(value, 0, duration);

      playing = false;
      // Any seek is navigation: Continue must not resume playback afterwards,
      // even when the seek is blocked or stays at the current position.
      openedByPlayback = false;

      if (value < time) {
        closeForSeek();
        time = value;
        return;
      }

      if (value === time) {
        // The interval includes the current position: an unresolved required
        // checkpoint here is opened by a same-position forward seek too.
        if (active === null && pacing === 'selfPaced') {
          var atCurrent = firstBlockingBetween(time, time);
          if (atCurrent !== null) openCheckpoint(atCurrent, false);
        }
        return;
      }

      if (pacing === 'selfPaced') {
        var blocker = firstBlockingBetween(time, value);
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
      time = value;
    }

    function reset() {
      playing = false;
      openedByPlayback = false;
      active = null;
      time = 0;
      for (var i = 0; i < states.length; i++) {
        states[i].status = 'pending';
        states[i].response = null;
        states[i].correct = null;
        states[i].attempts = 0;
        states[i].revealed = false;
      }
    }

    function replay() {
      closeForSeek();
      time = 0;
      playing = false;
      play();
    }

    function canContinue() {
      if (active === null) return false;
      if (pacing === 'presenterLed') return true;
      var spec = specs[active];
      if (spec.kind === 'pause') return true;
      if (!spec.required) return true;
      return states[active].status === 'resolved';
    }

    function continuePlayback() {
      if (active === null || !canContinue()) return;

      var closed = active;
      var closedAt = specs[closed].at;
      var resume = openedByPlayback;
      var state = states[closed];

      if (state.status === 'resolved') state.status = 'complete';
      else if (specs[closed].kind === 'pause') state.status = 'complete';
      else state.status = 'skipped';

      active = null;

      // Tied checkpoints at the same timestamp open one at a time first.
      var next = firstPendingAt(closedAt);
      if (next !== null) {
        openCheckpoint(next, resume);
        return;
      }

      openedByPlayback = false;
      if (resume && time < duration) playing = true;
    }

    function submit(choiceIndex) {
      if (active === null) return;
      var spec = specs[active];
      var state = states[active];
      if (spec.kind !== 'response' || state.status !== 'open') return;
      if (!isInteger(choiceIndex) || choiceIndex < 0 || choiceIndex >= spec.options.length) return;

      state.response = choiceIndex;
      state.attempts += 1;
      state.correct = choiceIndex === spec.expectedIndex;
      if (state.correct) state.status = 'resolved';
    }

    function reveal() {
      if (active === null || pacing !== 'presenterLed') return;
      var spec = specs[active];
      var state = states[active];
      if (spec.kind !== 'response') return;
      if (state.status !== 'open') return;
      // Resolve without inventing a participant choice. `revealed` is the
      // single engine-owned signal the panel renders; any real response and
      // attempt count stay untouched.
      state.revealed = true;
      state.status = 'resolved';
    }

    function complete() {
      if (active === null) return;
      if (states[active].status === 'open') states[active].status = 'resolved';
    }

    function retry() {
      if (active === null) return;
      var spec = specs[active];
      var state = states[active];
      if (spec.kind !== 'response' || state.status !== 'open') return;
      if (state.response === null) return;

      state.response = null;
      state.correct = null;
      time = spec.at;
      playing = false;
      openedByPlayback = false;
    }

    function setPacing(value) {
      if (PACINGS.indexOf(value) === -1) return;
      // Pacing is a host setting: keep progress and the open panel in place.
      pacing = value;
      playing = false;
    }

    function checkpointSnapshots() {
      var list = [];
      for (var i = 0; i < specs.length; i++) {
        var snapshot = {};
        for (var field in specs[i].fields) {
          if (has(specs[i].fields, field)) snapshot[field] = copyField(specs[i].fields[field]);
        }
        snapshot.status = states[i].status;
        snapshot.response = states[i].response;
        snapshot.correct = states[i].correct;
        snapshot.attempts = states[i].attempts;
        snapshot.revealed = states[i].revealed;
        list.push(snapshot);
      }
      return list;
    }

    var api = {
      play: play,
      pause: pause,
      tick: tick,
      seek: seek,
      reset: reset,
      replay: replay,
      retry: retry,
      setPacing: setPacing,
      submit: submit,
      reveal: reveal,
      complete: complete
    };
    api['continue'] = continuePlayback;

    Object.defineProperties(api, {
      time: { enumerable: true, get: function () { return time; } },
      active: { enumerable: true, get: function () { return active; } },
      pacing: { enumerable: true, get: function () { return pacing; } },
      checkpoints: { enumerable: true, get: checkpointSnapshots },
      canContinue: { enumerable: true, get: canContinue },
      playing: { enumerable: true, get: function () { return playing; } }
    });

    return api;
  }

  var api = { create: create };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (global && typeof global.document === 'object') global.StudioGuided = api;
})(typeof window !== 'undefined' ? window : null);
