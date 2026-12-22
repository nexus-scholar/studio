/*
 * Studio guided checkpoint panel - dependency-free, offline, classic script.
 *
 * Usage:
 *   var panel = window.StudioGuidedPanel.mount(root, nav, labels, dispatch);
 *   panel.render(engine);          // call on state changes, never per frame
 *   panel.render(engine, true);    // explicit seek/retry: focus the heading
 *   panel.destroy();
 *
 * The host owns checkpoint rules. This module only renders the active
 * checkpoint snapshot and forwards synchronous participant actions:
 *   dispatch('submit', optionIndex) | dispatch('reveal')
 *   dispatch('retry')               | dispatch('continue')
 *
 * Engine snapshot (read-only):
 *   active       integer checkpoint index or null
 *   checkpoints  original config plus status, response (index|null),
 *                correct (boolean|null), attempts
 *   canContinue  boolean
 *   pacing       'selfPaced' | 'presenterLed'
 *
 * The panel is inserted immediately before the transport nav, so it comes
 * first in DOM and tab order. It stays compact and scrolls internally rather
 * than covering the scene. All visible strings come from `labels`; the panel
 * inherits the document direction, so RTL layouts work without a flag.
 */
(function (global) {
  'use strict';

  if (!global || typeof global !== 'object') return;

  var DEFAULT_LABELS = {
    checkpointOf: 'Checkpoint {current} of {total}',
    options: 'Answer options',
    submit: 'Submit',
    retry: 'Try again',
    reveal: 'Show answer',
    continue: 'Continue',
    correct: 'Correct.',
    incorrect: 'Not quite.',
    answer: 'Answer: {answer}',
    revealed: 'The answer has been revealed.',
    task: 'Complete the task in the scene.',
    optional: 'Optional'
  };

  var instances = typeof WeakMap === 'function' ? new WeakMap() : null;
  var uid = 0;

  function hasOwn(object, key) {
    return Object.prototype.hasOwnProperty.call(object, key);
  }

  function formatLabel(template, values) {
    var text = template == null ? '' : String(template);
    var key;
    for (key in values) {
      if (hasOwn(values, key)) text = text.split('{' + key + '}').join(String(values[key]));
    }
    return text;
  }

  function toIndex(value) {
    if (typeof value === 'string' && value !== '') value = Number(value);
    if (typeof value !== 'number' || !isFinite(value)) return null;
    var index = Math.floor(value);
    return index >= 0 ? index : null;
  }

  function closestSafe(element, selector) {
    try {
      return element && typeof element.closest === 'function' ? element.closest(selector) : null;
    } catch (err) {
      return null;
    }
  }

  function focusElement(element) {
    if (!element || typeof element.focus !== 'function') return;
    try {
      element.focus({ preventScroll: true });
    } catch (err) {
      try { element.focus(); } catch (err2) {}
    }
  }

  function mergeLabels(overrides) {
    var labels = {};
    var key;
    for (key in DEFAULT_LABELS) {
      if (hasOwn(DEFAULT_LABELS, key)) labels[key] = DEFAULT_LABELS[key];
    }
    if (overrides && typeof overrides === 'object') {
      for (key in overrides) {
        if (hasOwn(overrides, key) && overrides[key] !== undefined && overrides[key] !== null) {
          labels[key] = String(overrides[key]);
        }
      }
    }
    return labels;
  }

  function mount(root, nav, labels, dispatch) {
    if (!root || typeof root.appendChild !== 'function') {
      throw new TypeError('StudioGuidedPanel.mount: root must be a DOM element');
    }
    if (!nav || typeof nav.appendChild !== 'function') {
      throw new TypeError('StudioGuidedPanel.mount: nav must be a DOM element');
    }
    if (typeof dispatch !== 'function') {
      throw new TypeError('StudioGuidedPanel.mount: dispatch must be a function');
    }

    var doc = root.ownerDocument || (typeof global.document !== 'undefined' ? global.document : null);
    if (!doc || typeof doc.createElement !== 'function') {
      throw new TypeError('StudioGuidedPanel.mount: root must belong to a document');
    }

    var strings = mergeLabels(labels);

    if (instances) {
      var previous = instances.get(root);
      if (previous && typeof previous.destroy === 'function') previous.destroy();
    }

    var idPrefix = 'studio-guided-' + (++uid);
    var headingId = idPrefix + '-heading';
    var promptId = idPrefix + '-prompt';
    var groupName = idPrefix + '-options';

    function setHidden(element, hidden) {
      if (!element) return;
      if (hidden) element.setAttribute('hidden', '');
      else element.removeAttribute('hidden');
    }

    var panel = doc.createElement('section');
    panel.className = 'guided-panel';
    panel.setAttribute('data-guided-panel', 'true');
    panel.setAttribute('data-open', 'false');
    panel.setAttribute('aria-labelledby', headingId);
    panel.setAttribute('aria-describedby', promptId);
    setHidden(panel, true);

    var header = doc.createElement('div');
    header.className = 'guided-header';

    var heading = doc.createElement('h2');
    heading.className = 'guided-heading';
    heading.id = headingId;
    heading.setAttribute('tabindex', '-1');

    var optionalBadge = doc.createElement('span');
    optionalBadge.className = 'guided-optional';
    optionalBadge.textContent = strings.optional;
    setHidden(optionalBadge, true);

    header.appendChild(heading);
    header.appendChild(optionalBadge);

    var prompt = doc.createElement('p');
    prompt.className = 'guided-prompt';
    prompt.id = promptId;

    var optionsFieldset = doc.createElement('fieldset');
    optionsFieldset.className = 'guided-options';
    setHidden(optionsFieldset, true);

    var legend = doc.createElement('legend');
    legend.className = 'guided-legend guided-sr-only';
    legend.textContent = strings.options;

    var optionsList = doc.createElement('div');
    optionsList.className = 'guided-option-list';

    optionsFieldset.appendChild(legend);
    optionsFieldset.appendChild(optionsList);

    var feedback = doc.createElement('p');
    feedback.className = 'guided-feedback';
    setHidden(feedback, true);

    var task = doc.createElement('p');
    task.className = 'guided-task';
    setHidden(task, true);

    var actions = doc.createElement('div');
    actions.className = 'guided-actions';

    function createAction(action, label) {
      var button = doc.createElement('button');
      button.type = 'button';
      button.className = 'guided-action';
      button.setAttribute('data-guided-action', action);
      button.textContent = label;
      return button;
    }

    var submitButton = createAction('submit', strings.submit);
    var retryButton = createAction('retry', strings.retry);
    var revealButton = createAction('reveal', strings.reveal);
    var continueButton = createAction('continue', strings.continue);

    actions.appendChild(submitButton);
    actions.appendChild(retryButton);
    actions.appendChild(revealButton);
    actions.appendChild(continueButton);

    var live = doc.createElement('p');
    live.className = 'guided-live guided-sr-only';
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('aria-atomic', 'true');

    panel.appendChild(header);
    panel.appendChild(prompt);
    panel.appendChild(optionsFieldset);
    panel.appendChild(feedback);
    panel.appendChild(task);
    panel.appendChild(actions);
    panel.appendChild(live);

    var destroyed = false;
    var isOpen = false;
    var lastCheckpoint = null;
    var lastActive = null;
    var lastPacing = null;
    var lastOptionsKey = null;
    var lastResponse = null;
    var lastCorrect = null;
    var lastFeedbackText = '';
    var lastAnnouncement = '';
    var localRevealFor = null;
    var addedRootTabIndex = false;

    function optionsKey(options) {
      var parts = [];
      for (var i = 0; i < options.length; i++) parts.push(String(options[i]));
      return parts.join('\u0000');
    }

    function clearOptions() {
      while (optionsList.firstChild) optionsList.removeChild(optionsList.firstChild);
    }

    function rebuildOptions(options, selected) {
      clearOptions();
      for (var i = 0; i < options.length; i++) {
        var optionLabel = doc.createElement('label');
        optionLabel.className = 'guided-option';

        var input = doc.createElement('input');
        input.type = 'radio';
        input.name = groupName;
        input.value = String(i);
        input.setAttribute('data-guided-option', String(i));
        if (selected === i) input.checked = true;

        var optionText = doc.createElement('span');
        optionText.className = 'guided-option-text';
        optionText.textContent = String(options[i]);

        optionLabel.appendChild(input);
        optionLabel.appendChild(optionText);
        optionsList.appendChild(optionLabel);
      }
    }

    function optionInputs() {
      try {
        return optionsList.querySelectorAll('input[type="radio"]');
      } catch (err) {
        return [];
      }
    }

    function syncChecked(index) {
      var inputs = optionInputs();
      for (var i = 0; i < inputs.length; i++) {
        inputs[i].checked = index !== null && Number(inputs[i].value) === index;
      }
    }

    function selectedOption() {
      var inputs = optionInputs();
      for (var i = 0; i < inputs.length; i++) {
        if (inputs[i].checked) return Number(inputs[i].value);
      }
      return null;
    }

    function setOptionsDisabled(disabled) {
      var inputs = optionInputs();
      for (var i = 0; i < inputs.length; i++) inputs[i].disabled = !!disabled;
    }

    function refreshSubmitState() {
      submitButton.disabled = selectedOption() === null;
    }

    function isRevealed(checkpoint) {
      if (!checkpoint) return false;
      if (checkpoint.revealed === true) return true;
      var status = typeof checkpoint.status === 'string' ? checkpoint.status.toLowerCase() : '';
      return status === 'revealed' || status === 'answer-shown' || status === 'shown';
    }

    function expectedAnswerText(checkpoint) {
      var options = checkpoint && Array.isArray(checkpoint.options) ? checkpoint.options : [];
      var expected = checkpoint ? toIndex(checkpoint.expectedIndex) : null;
      if (expected !== null && expected < options.length && options[expected] != null) {
        return formatLabel(strings.answer, { answer: String(options[expected]) });
      }
      return strings.revealed;
    }

    function announce(message) {
      var value = message == null ? '' : String(message);
      if (!value || value === lastAnnouncement) return;
      lastAnnouncement = value;
      live.textContent = value;
    }

    function isUsableFocus(element) {
      if (!element || !panel.contains(element)) return false;
      if (element.disabled) return false;
      return !closestSafe(element, '[hidden]');
    }

    function focusStage() {
      if (!root || typeof root.focus !== 'function') return;
      focusElement(root);
      if (doc.activeElement === root) return;
      // Standalone stages may not be focusable yet; the player normally
      // supplies a tabindex. Add one only when this panel had to.
      if (typeof root.setAttribute === 'function' &&
          typeof root.hasAttribute === 'function' &&
          !root.hasAttribute('tabindex')) {
        try {
          root.setAttribute('tabindex', '-1');
          addedRootTabIndex = true;
          focusElement(root);
        } catch (err) {}
      }
    }

    function closePanel(focusedInsideBefore) {
      isOpen = false;
      setHidden(panel, true);
      panel.setAttribute('data-open', 'false');
      panel.removeAttribute('data-active');
      panel.removeAttribute('data-kind');
      panel.removeAttribute('data-pacing');
      panel.removeAttribute('data-attempts');

      lastCheckpoint = null;
      lastActive = null;
      lastPacing = null;
      lastOptionsKey = null;
      lastResponse = null;
      lastCorrect = null;
      lastFeedbackText = '';
      lastAnnouncement = '';
      localRevealFor = null;
      live.textContent = '';
      clearOptions();

      if (focusedInsideBefore) focusStage();
    }

    function render(engine, focusHeading) {
      if (destroyed) return;
      engine = engine && typeof engine === 'object' ? engine : {};

      var checkpoints = Array.isArray(engine.checkpoints) ? engine.checkpoints : [];
      var active = toIndex(engine.active);
      if (active !== null && active >= checkpoints.length) active = null;

      var previouslyFocused = null;
      try { previouslyFocused = doc.activeElement; } catch (err) {}
      var focusedInsideBefore = !!(previouslyFocused && panel.contains(previouslyFocused));

      if (active === null) {
        closePanel(focusedInsideBefore);
        return;
      }

      var checkpoint = checkpoints[active] || {};
      var pacing = engine.pacing === 'presenterLed' ? 'presenterLed' : 'selfPaced';
      if (lastPacing !== null && pacing !== lastPacing) localRevealFor = null;
      lastPacing = pacing;

      var changed = active !== lastActive;
      lastCheckpoint = checkpoint;

      isOpen = true;
      setHidden(panel, false);
      panel.setAttribute('data-open', 'true');
      panel.setAttribute('data-active', String(active));
      panel.setAttribute('data-pacing', pacing);
      panel.setAttribute(
        'data-attempts',
        String(typeof checkpoint.attempts === 'number' ? checkpoint.attempts : 0)
      );

      heading.textContent = formatLabel(strings.checkpointOf, {
        current: active + 1,
        total: checkpoints.length
      });
      prompt.textContent = checkpoint.prompt == null ? '' : String(checkpoint.prompt);
      setHidden(optionalBadge, checkpoint.required !== false);

      var kind = checkpoint.kind === 'response' || checkpoint.kind === 'interaction'
        ? checkpoint.kind
        : 'pause';
      panel.setAttribute('data-kind', kind);

      var options = Array.isArray(checkpoint.options) ? checkpoint.options : [];
      var isResponse = kind === 'response' && options.length > 0;
      var response = toIndex(checkpoint.response);
      var correct = checkpoint.correct === true ? true : checkpoint.correct === false ? false : null;
      var revealed = isRevealed(checkpoint) || localRevealFor === active;

      setHidden(optionsFieldset, !isResponse);
      if (isResponse) {
        var key = optionsKey(options);
        if (changed || key !== lastOptionsKey) {
          rebuildOptions(options, response);
          lastOptionsKey = key;
        } else if (response !== lastResponse) {
          syncChecked(response);
        } else if (correct === null && lastCorrect === false && response !== null) {
          // A retry may keep the last response index while clearing the choice.
          syncChecked(null);
        }
        setOptionsDisabled(correct === true || revealed);
        refreshSubmitState();
      } else {
        lastOptionsKey = null;
        clearOptions();
      }

      var feedbackText = '';
      var tone = '';
      if (isResponse) {
        if (revealed) {
          feedbackText = expectedAnswerText(checkpoint);
          tone = 'answer';
        } else if (correct === true) {
          feedbackText = strings.correct;
          tone = 'correct';
        } else if (correct === false) {
          feedbackText = strings.incorrect;
          tone = 'incorrect';
        }
        if (checkpoint.explain && (correct !== null || revealed)) {
          feedbackText += (feedbackText ? ' ' : '') + String(checkpoint.explain);
        }
      }
      feedback.textContent = feedbackText;
      if (tone) feedback.setAttribute('data-tone', tone);
      else feedback.removeAttribute('data-tone');
      setHidden(feedback, !feedbackText);

      if (kind === 'interaction') {
        task.textContent = strings.task;
        setHidden(task, false);
      } else {
        task.textContent = '';
        setHidden(task, true);
      }

      var selfPaced = pacing === 'selfPaced';
      setHidden(submitButton, !(isResponse && selfPaced && correct === null && !revealed));
      submitButton.disabled = selectedOption() === null;
      setHidden(retryButton, !(isResponse && selfPaced && correct === false && !revealed));
      setHidden(revealButton, !(isResponse && !selfPaced && correct !== true && !revealed));
      setHidden(continueButton, false);
      continueButton.disabled = engine.canContinue !== true;

      var announcement = '';
      if (changed) {
        announcement = prompt.textContent
          ? heading.textContent + '. ' + prompt.textContent
          : heading.textContent;
        lastFeedbackText = feedbackText;
      } else if (feedbackText !== lastFeedbackText) {
        lastFeedbackText = feedbackText;
        if (feedbackText) announcement = feedbackText;
      }
      if (announcement) announce(announcement);

      if (focusHeading) {
        focusElement(heading);
      } else if (focusedInsideBefore && !isUsableFocus(previouslyFocused)) {
        focusElement(heading);
      }

      lastActive = active;
      lastResponse = response;
      lastCorrect = correct;
    }

    function revealLocally() {
      if (lastActive === null || !lastCheckpoint) return;
      localRevealFor = lastActive;
      var answerText = expectedAnswerText(lastCheckpoint);
      feedback.textContent = answerText;
      feedback.setAttribute('data-tone', 'answer');
      setHidden(feedback, false);
      setHidden(revealButton, true);
      setOptionsDisabled(true);
      announce(answerText);
    }

    function onOptionsChange() {
      if (destroyed) return;
      refreshSubmitState();
    }

    function onActionsClick(event) {
      if (destroyed) return;
      var button = closestSafe(event.target, '[data-guided-action]');
      if (!button || !actions.contains(button) || button.disabled) return;
      var action = button.getAttribute('data-guided-action');

      if (action === 'submit') {
        var index = selectedOption();
        if (index === null) return;
        dispatch('submit', index);
      } else if (action === 'retry') {
        dispatch('retry');
        if (isOpen) focusElement(heading);
        else focusStage();
      } else if (action === 'reveal') {
        revealLocally();
        dispatch('reveal');
      } else if (action === 'continue') {
        dispatch('continue');
      }
    }

    var timelineKeys = [' ', 'Spacebar', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];

    function onPanelKeyDown(event) {
      if (destroyed || !event || event.defaultPrevented || event.isComposing) return;
      var key = event.key || '';
      if (timelineKeys.indexOf(key) === -1) return;
      // Keep timeline shortcuts on the root out of the panel, but leave the
      // native behavior of radios and buttons untouched.
      event.stopPropagation();
      var target = event.target;
      var tag = target && target.tagName ? String(target.tagName).toUpperCase() : '';
      var isControl = tag === 'INPUT' || tag === 'BUTTON' || tag === 'SELECT' || tag === 'TEXTAREA';
      if (!isControl) event.preventDefault();
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;

      var hadFocusInside = false;
      try { hadFocusInside = !!(doc.activeElement && panel.contains(doc.activeElement)); } catch (err) {}

      try { optionsList.removeEventListener('change', onOptionsChange); } catch (err) {}
      try { actions.removeEventListener('click', onActionsClick); } catch (err) {}
      try { panel.removeEventListener('keydown', onPanelKeyDown); } catch (err) {}

      if (panel.parentNode) {
        try { panel.parentNode.removeChild(panel); } catch (err) {}
      }

      if (instances && instances.get(root) === api) instances.delete(root);

      if (hadFocusInside) focusStage();
      if (addedRootTabIndex && doc.activeElement !== root && typeof root.removeAttribute === 'function') {
        try { root.removeAttribute('tabindex'); } catch (err) {}
      }
    }

    var api = { render: render, destroy: destroy };

    // Insert before the transport controls so the panel leads tab order.
    if (nav.parentNode && typeof nav.parentNode.insertBefore === 'function') {
      nav.parentNode.insertBefore(panel, nav);
    } else {
      root.appendChild(panel);
    }
    if (instances) instances.set(root, api);

    optionsList.addEventListener('change', onOptionsChange);
    actions.addEventListener('click', onActionsClick);
    panel.addEventListener('keydown', onPanelKeyDown);

    return api;
  }

  var previous = global.StudioGuidedPanel && typeof global.StudioGuidedPanel === 'object'
    ? global.StudioGuidedPanel
    : {};
  var exported = {};
  var key;
  for (key in previous) {
    if (hasOwn(previous, key)) exported[key] = previous[key];
  }
  exported.mount = mount;
  global.StudioGuidedPanel = exported;
})(typeof window !== 'undefined' ? window : typeof globalThis !== 'undefined' ? globalThis : this);
