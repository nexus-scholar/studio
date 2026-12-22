"use strict";
(() => {
  // src/guided/dom.ts
  function setHidden(element, hidden) {
    if (!element) return;
    if (hidden) element.setAttribute("hidden", "");
    else element.removeAttribute("hidden");
  }
  function closestSafe(element, selector) {
    if (!element || typeof element.closest !== "function") return null;
    try {
      return element.closest(selector);
    } catch {
      return null;
    }
  }
  function isFocusable(element) {
    return element instanceof HTMLElement || element instanceof SVGElement;
  }
  function focusElement(element) {
    if (!isFocusable(element)) return;
    try {
      element.focus({ preventScroll: true });
    } catch {
      try {
        element.focus();
      } catch {
      }
    }
  }

  // src/guided/labels.ts
  var DEFAULT_LABELS = {
    checkpointOf: "Checkpoint {current} of {total}",
    options: "Answer options",
    submit: "Submit",
    retry: "Try again",
    reveal: "Show answer",
    continue: "Continue",
    correct: "Correct.",
    incorrect: "Not quite.",
    answer: "Answer: {answer}",
    revealed: "The answer has been revealed.",
    task: "Complete the task in the scene.",
    optional: "Optional"
  };
  function mergeLabels(overrides) {
    const labels = { ...DEFAULT_LABELS };
    if (overrides && typeof overrides === "object") {
      for (const key of Object.keys(DEFAULT_LABELS)) {
        const value = overrides[key];
        if (value !== void 0 && value !== null) labels[key] = String(value);
      }
    }
    return labels;
  }
  function formatLabel(template, values) {
    let text = template == null ? "" : String(template);
    for (const [key, value] of Object.entries(values)) {
      text = text.split(`{${key}}`).join(String(value));
    }
    return text;
  }

  // src/guided/panel.ts
  var instances = typeof WeakMap === "function" ? /* @__PURE__ */ new WeakMap() : null;
  var uid = 0;
  function toIndex(value) {
    let candidate = value;
    if (typeof candidate === "string" && candidate !== "") candidate = Number(candidate);
    if (typeof candidate !== "number" || !Number.isFinite(candidate)) return null;
    const index = Math.floor(candidate);
    return index >= 0 ? index : null;
  }
  function mount(root, nav, labels, dispatch) {
    if (!root || typeof root.appendChild !== "function") {
      throw new TypeError("StudioGuidedPanel.mount: root must be a DOM element");
    }
    if (!nav || typeof nav.appendChild !== "function") {
      throw new TypeError("StudioGuidedPanel.mount: nav must be a DOM element");
    }
    if (typeof dispatch !== "function") {
      throw new TypeError("StudioGuidedPanel.mount: dispatch must be a function");
    }
    const doc = root.ownerDocument || globalThis.document;
    if (!doc || typeof doc.createElement !== "function") {
      throw new TypeError("StudioGuidedPanel.mount: root must belong to a document");
    }
    const strings = mergeLabels(labels);
    if (instances) {
      const previous = instances.get(root);
      if (previous && typeof previous.destroy === "function") previous.destroy();
    }
    const idPrefix = `studio-guided-${++uid}`;
    const headingId = `${idPrefix}-heading`;
    const promptId = `${idPrefix}-prompt`;
    const groupName = `${idPrefix}-options`;
    const panel = doc.createElement("section");
    panel.className = "guided-panel";
    panel.setAttribute("data-guided-panel", "true");
    panel.setAttribute("data-open", "false");
    panel.setAttribute("aria-labelledby", headingId);
    panel.setAttribute("aria-describedby", promptId);
    setHidden(panel, true);
    const header = doc.createElement("div");
    header.className = "guided-header";
    const heading = doc.createElement("h2");
    heading.className = "guided-heading";
    heading.id = headingId;
    heading.setAttribute("tabindex", "-1");
    const optionalBadge = doc.createElement("span");
    optionalBadge.className = "guided-optional";
    optionalBadge.textContent = strings.optional;
    setHidden(optionalBadge, true);
    header.appendChild(heading);
    header.appendChild(optionalBadge);
    const prompt = doc.createElement("p");
    prompt.className = "guided-prompt";
    prompt.id = promptId;
    const optionsFieldset = doc.createElement("fieldset");
    optionsFieldset.className = "guided-options";
    setHidden(optionsFieldset, true);
    const legend = doc.createElement("legend");
    legend.className = "guided-legend guided-sr-only";
    legend.textContent = strings.options;
    const optionsList = doc.createElement("div");
    optionsList.className = "guided-option-list";
    optionsFieldset.appendChild(legend);
    optionsFieldset.appendChild(optionsList);
    const feedback = doc.createElement("p");
    feedback.className = "guided-feedback";
    setHidden(feedback, true);
    const task = doc.createElement("p");
    task.className = "guided-task";
    setHidden(task, true);
    const actions = doc.createElement("div");
    actions.className = "guided-actions";
    function createAction(action, label) {
      const button = doc.createElement("button");
      button.type = "button";
      button.className = "guided-action";
      button.setAttribute("data-guided-action", action);
      button.textContent = label;
      return button;
    }
    const submitButton = createAction("submit", strings.submit);
    const retryButton = createAction("retry", strings.retry);
    const revealButton = createAction("reveal", strings.reveal);
    const continueButton = createAction("continue", strings.continue);
    actions.appendChild(submitButton);
    actions.appendChild(retryButton);
    actions.appendChild(revealButton);
    actions.appendChild(continueButton);
    const live = doc.createElement("p");
    live.className = "guided-live guided-sr-only";
    live.setAttribute("aria-live", "polite");
    live.setAttribute("aria-atomic", "true");
    panel.appendChild(header);
    panel.appendChild(prompt);
    panel.appendChild(optionsFieldset);
    panel.appendChild(feedback);
    panel.appendChild(task);
    panel.appendChild(actions);
    panel.appendChild(live);
    let destroyed = false;
    let isOpen = false;
    let lastActive = null;
    let lastOptionsKey = null;
    let lastResponse = null;
    let lastFeedbackText = "";
    let lastAnnouncement = "";
    let addedRootTabIndex = false;
    function optionsKey(options) {
      const parts = [];
      for (const option of options) parts.push(String(option));
      return parts.join("\0");
    }
    function clearOptions() {
      while (optionsList.firstChild) optionsList.removeChild(optionsList.firstChild);
    }
    function rebuildOptions(options, selected) {
      clearOptions();
      for (let index = 0; index < options.length; index++) {
        const optionLabel = doc.createElement("label");
        optionLabel.className = "guided-option";
        const input = doc.createElement("input");
        input.type = "radio";
        input.name = groupName;
        input.value = String(index);
        input.setAttribute("data-guided-option", String(index));
        if (selected === index) input.checked = true;
        const optionText = doc.createElement("span");
        optionText.className = "guided-option-text";
        optionText.textContent = String(options[index]);
        optionLabel.appendChild(input);
        optionLabel.appendChild(optionText);
        optionsList.appendChild(optionLabel);
      }
    }
    function optionInputs() {
      try {
        return optionsList.querySelectorAll('input[type="radio"]');
      } catch {
        return [];
      }
    }
    function syncChecked(index) {
      const inputs = optionInputs();
      for (let position = 0; position < inputs.length; position++) {
        inputs[position].checked = index !== null && Number(inputs[position].value) === index;
      }
    }
    function selectedOption() {
      const inputs = optionInputs();
      for (let position = 0; position < inputs.length; position++) {
        if (inputs[position].checked) return Number(inputs[position].value);
      }
      return null;
    }
    function setOptionsDisabled(disabled) {
      const inputs = optionInputs();
      for (let position = 0; position < inputs.length; position++) {
        inputs[position].disabled = disabled;
      }
    }
    function refreshSubmitState() {
      submitButton.disabled = selectedOption() === null;
    }
    function expectedAnswerText(checkpoint) {
      const options = Array.isArray(checkpoint.options) ? checkpoint.options : [];
      const expected = toIndex(checkpoint.expectedIndex);
      if (expected !== null && expected < options.length && options[expected] != null) {
        return formatLabel(strings.answer, { answer: String(options[expected]) });
      }
      return strings.revealed;
    }
    function announce(message) {
      const value = message == null ? "" : String(message);
      if (!value || value === lastAnnouncement) return;
      lastAnnouncement = value;
      live.textContent = value;
    }
    function isUsableFocus(element) {
      if (!element || !panel.contains(element)) return false;
      if (element.hasAttribute("disabled")) return false;
      return !closestSafe(element, "[hidden]");
    }
    function focusStage() {
      if (!root || typeof root.focus !== "function") return;
      focusElement(root);
      if (doc.activeElement === root) return;
      if (typeof root.setAttribute === "function" && typeof root.hasAttribute === "function" && !root.hasAttribute("tabindex")) {
        try {
          root.setAttribute("tabindex", "-1");
          addedRootTabIndex = true;
          focusElement(root);
        } catch {
        }
      }
    }
    function closePanel(focusedInsideBefore) {
      isOpen = false;
      setHidden(panel, true);
      panel.setAttribute("data-open", "false");
      panel.removeAttribute("data-active");
      panel.removeAttribute("data-kind");
      panel.removeAttribute("data-pacing");
      panel.removeAttribute("data-attempts");
      lastActive = null;
      lastOptionsKey = null;
      lastResponse = null;
      lastFeedbackText = "";
      lastAnnouncement = "";
      live.textContent = "";
      clearOptions();
      if (focusedInsideBefore) focusStage();
    }
    function render(engine, focusHeading) {
      if (destroyed) return;
      const source = engine && typeof engine === "object" ? engine : {};
      let active = toIndex(source.active);
      let checkpoints = [];
      if (active !== null) {
        checkpoints = Array.isArray(source.checkpoints) ? source.checkpoints : [];
        if (active >= checkpoints.length) active = null;
      }
      let previouslyFocused = null;
      try {
        previouslyFocused = doc.activeElement;
      } catch {
        previouslyFocused = null;
      }
      const focusedInsideBefore = !!(previouslyFocused && panel.contains(previouslyFocused));
      if (active === null) {
        if (isOpen) closePanel(focusedInsideBefore);
        return;
      }
      const checkpoint = checkpoints[active] ?? {};
      const pacing = source.pacing === "presenterLed" ? "presenterLed" : "selfPaced";
      const changed = active !== lastActive;
      isOpen = true;
      setHidden(panel, false);
      panel.setAttribute("data-open", "true");
      panel.setAttribute("data-active", String(active));
      panel.setAttribute("data-pacing", pacing);
      panel.setAttribute(
        "data-attempts",
        String(typeof checkpoint.attempts === "number" ? checkpoint.attempts : 0)
      );
      heading.textContent = formatLabel(strings.checkpointOf, {
        current: active + 1,
        total: checkpoints.length
      });
      prompt.textContent = checkpoint.prompt == null ? "" : String(checkpoint.prompt);
      setHidden(optionalBadge, checkpoint.required !== false);
      const kind = checkpoint.kind === "response" || checkpoint.kind === "interaction" ? checkpoint.kind : "pause";
      panel.setAttribute("data-kind", kind);
      const options = Array.isArray(checkpoint.options) ? checkpoint.options : [];
      const isResponse = kind === "response" && options.length > 0;
      const response = toIndex(checkpoint.response);
      const correct = checkpoint.correct === true ? true : checkpoint.correct === false ? false : null;
      const revealed = checkpoint.revealed === true;
      setHidden(optionsFieldset, !isResponse);
      if (isResponse) {
        const key = optionsKey(options);
        if (changed || key !== lastOptionsKey) {
          rebuildOptions(options, response);
          lastOptionsKey = key;
        } else if (response !== lastResponse) {
          syncChecked(response);
        }
        setOptionsDisabled(correct === true || revealed);
        refreshSubmitState();
      } else {
        lastOptionsKey = null;
        clearOptions();
      }
      let feedbackText = "";
      let tone = "";
      if (isResponse) {
        if (revealed) {
          feedbackText = expectedAnswerText(checkpoint);
          tone = "answer";
        } else if (correct === true) {
          feedbackText = strings.correct;
          tone = "correct";
        } else if (correct === false) {
          feedbackText = strings.incorrect;
          tone = "incorrect";
        }
        if (checkpoint.explain && (correct !== null || revealed)) {
          feedbackText += `${feedbackText ? " " : ""}${String(checkpoint.explain)}`;
        }
      }
      feedback.textContent = feedbackText;
      if (tone) feedback.setAttribute("data-tone", tone);
      else feedback.removeAttribute("data-tone");
      setHidden(feedback, !feedbackText);
      if (kind === "interaction") {
        task.textContent = strings.task;
        setHidden(task, false);
      } else {
        task.textContent = "";
        setHidden(task, true);
      }
      const selfPaced = pacing === "selfPaced";
      setHidden(submitButton, !(isResponse && selfPaced && correct === null && !revealed));
      submitButton.disabled = selectedOption() === null;
      setHidden(retryButton, !(isResponse && selfPaced && correct === false && !revealed));
      setHidden(revealButton, !(isResponse && !selfPaced && correct !== true && !revealed));
      setHidden(continueButton, false);
      continueButton.disabled = source.canContinue !== true;
      let announcement = "";
      if (changed) {
        const headingText = heading.textContent ?? "";
        const promptText = prompt.textContent ?? "";
        announcement = promptText ? `${headingText}. ${promptText}` : headingText;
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
    }
    function onOptionsChange() {
      if (destroyed) return;
      refreshSubmitState();
    }
    function onActionsClick(event) {
      if (destroyed) return;
      const target = event.target;
      if (!(target instanceof Element)) return;
      const button = closestSafe(target, "[data-guided-action]");
      if (!(button instanceof HTMLButtonElement) || !actions.contains(button) || button.disabled) {
        return;
      }
      const action = button.getAttribute("data-guided-action");
      if (action === "submit") {
        const index = selectedOption();
        if (index === null) return;
        dispatch("submit", index);
      } else if (action === "retry") {
        dispatch("retry");
        if (isOpen) focusElement(heading);
        else focusStage();
      } else if (action === "reveal") {
        dispatch("reveal");
      } else if (action === "continue") {
        dispatch("continue");
      }
    }
    const timelineKeys = [
      " ",
      "Spacebar",
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Home",
      "End"
    ];
    function onPanelKeyDown(event) {
      if (destroyed || !event || event.defaultPrevented || event.isComposing) return;
      const key = event.key || "";
      if (!timelineKeys.includes(key)) return;
      event.stopPropagation();
      const target = event.target;
      const tag = target instanceof Element && target.tagName ? String(target.tagName).toUpperCase() : "";
      const isControl = tag === "INPUT" || tag === "BUTTON" || tag === "SELECT" || tag === "TEXTAREA";
      if (!isControl) event.preventDefault();
    }
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      let hadFocusInside = false;
      try {
        hadFocusInside = !!(doc.activeElement && panel.contains(doc.activeElement));
      } catch {
        hadFocusInside = false;
      }
      try {
        optionsList.removeEventListener("change", onOptionsChange);
      } catch {
      }
      try {
        actions.removeEventListener("click", onActionsClick);
      } catch {
      }
      try {
        panel.removeEventListener("keydown", onPanelKeyDown);
      } catch {
      }
      if (panel.parentNode) {
        try {
          panel.parentNode.removeChild(panel);
        } catch {
        }
      }
      if (instances && instances.get(root) === api) instances.delete(root);
      if (hadFocusInside) focusStage();
      if (addedRootTabIndex && doc.activeElement !== root && typeof root.removeAttribute === "function") {
        try {
          root.removeAttribute("tabindex");
        } catch {
        }
      }
    }
    const api = { render, destroy };
    if (nav.parentNode && typeof nav.parentNode.insertBefore === "function") {
      nav.parentNode.insertBefore(panel, nav);
    } else {
      root.appendChild(panel);
    }
    if (instances) instances.set(root, api);
    optionsList.addEventListener("change", onOptionsChange);
    actions.addEventListener("click", onActionsClick);
    panel.addEventListener("keydown", onPanelKeyDown);
    return api;
  }
  function globalScope() {
    if (typeof window !== "undefined") return window;
    if (typeof globalThis !== "undefined") return globalThis;
    return null;
  }
  var scope = globalScope();
  if (scope) {
    const previous = scope.StudioGuidedPanel;
    scope.StudioGuidedPanel = {
      ...previous && typeof previous === "object" ? previous : {},
      mount
    };
  }
})();
