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
    if (!element || element.nodeType !== 1) return false;
    if (typeof element.focus !== "function") return false;
    const view = element.ownerDocument?.defaultView;
    const html = view?.HTMLElement ?? (typeof HTMLElement !== "undefined" ? HTMLElement : void 0);
    const svg = view?.SVGElement ?? (typeof SVGElement !== "undefined" ? SVGElement : void 0);
    if (typeof html === "function" && element instanceof html) return true;
    if (typeof svg === "function" && element instanceof svg) return true;
    return true;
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

  // src/guided/panel-focus.ts
  function createPanelFocus(root, panel, doc) {
    let addedRootTabIndex = false;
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
    function isUsable(element) {
      if (!element || !panel.contains(element)) return false;
      if (element.hasAttribute("disabled")) return false;
      return !closestSafe(element, "[hidden]");
    }
    function release() {
      if (!addedRootTabIndex) return;
      if (doc.activeElement === root) return;
      if (typeof root.removeAttribute !== "function") return;
      try {
        root.removeAttribute("tabindex");
        addedRootTabIndex = false;
      } catch {
      }
    }
    return { isUsable, focusStage, release };
  }

  // src/guided/panel-view.ts
  function createPanelView(doc, strings, idPrefix) {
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
    let lastAnnouncement = "";
    function optionInputs() {
      try {
        return optionsList.querySelectorAll('input[type="radio"]');
      } catch {
        return [];
      }
    }
    function clearOptions() {
      while (optionsList.firstChild) optionsList.removeChild(optionsList.firstChild);
    }
    function renderOptions(options, selected) {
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
    function announce(message) {
      const value = message == null ? "" : String(message);
      if (!value || value === lastAnnouncement) return;
      lastAnnouncement = value;
      live.textContent = value;
    }
    return {
      panel,
      heading,
      prompt,
      optionalBadge,
      optionsFieldset,
      optionsList,
      feedback,
      task,
      actions,
      submitButton,
      retryButton,
      revealButton,
      continueButton,
      live,
      open(active, pacing, attempts) {
        setHidden(panel, false);
        panel.setAttribute("data-open", "true");
        panel.setAttribute("data-active", String(active));
        panel.setAttribute("data-pacing", pacing);
        panel.setAttribute("data-attempts", String(attempts));
      },
      close() {
        setHidden(panel, true);
        panel.setAttribute("data-open", "false");
        panel.removeAttribute("data-active");
        panel.removeAttribute("data-kind");
        panel.removeAttribute("data-pacing");
        panel.removeAttribute("data-attempts");
        lastAnnouncement = "";
        live.textContent = "";
        clearOptions();
      },
      renderOptions,
      syncChecked,
      selectedOption,
      setOptionsDisabled,
      refreshSubmitState,
      clearOptions,
      announce
    };
  }

  // src/guided/panel.ts
  var instances = typeof WeakMap === "function" ? /* @__PURE__ */ new WeakMap() : null;
  var uid = 0;
  function isElement(value, doc) {
    if (!value || typeof value !== "object") return false;
    const view = doc.defaultView;
    const ElementCtor = view?.Element ?? (typeof Element !== "undefined" ? Element : void 0);
    if (typeof ElementCtor === "function") return value instanceof ElementCtor;
    return value.nodeType === 1 && typeof value.getAttribute === "function";
  }
  function isHTMLButtonElement(value, doc) {
    if (!isElement(value, doc)) return false;
    const view = doc.defaultView;
    const ButtonCtor = view?.HTMLButtonElement ?? (typeof HTMLButtonElement !== "undefined" ? HTMLButtonElement : void 0);
    if (typeof ButtonCtor === "function") return value instanceof ButtonCtor;
    return value.tagName?.toUpperCase() === "BUTTON";
  }
  function isKeyboardEvent(event, doc) {
    const view = doc.defaultView;
    const KeyboardEventCtor = view?.KeyboardEvent;
    if (typeof KeyboardEventCtor === "function") return event instanceof KeyboardEventCtor;
    return typeof event.key === "string";
  }
  function toIndex(value) {
    let candidate = value;
    if (typeof candidate === "string" && candidate !== "") candidate = Number(candidate);
    if (typeof candidate !== "number" || !Number.isFinite(candidate)) return null;
    const index = Math.floor(candidate);
    return index >= 0 ? index : null;
  }
  function optionsKey(options) {
    const parts = [];
    for (const option of options) parts.push(String(option));
    return parts.join("\0");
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
    const view = createPanelView(doc, strings, `studio-guided-${++uid}`);
    const focus = createPanelFocus(root, view.panel, doc);
    let destroyed = false;
    let isOpen = false;
    let lastActive = null;
    let lastOptionsKey = null;
    let lastResponse = null;
    let lastFeedbackText = "";
    function expectedAnswerText(checkpoint) {
      const options = Array.isArray(checkpoint.options) ? checkpoint.options : [];
      const expected = toIndex(checkpoint.expectedIndex);
      if (expected !== null && expected < options.length && options[expected] != null) {
        return formatLabel(strings.answer, { answer: String(options[expected]) });
      }
      return strings.revealed;
    }
    function closePanel(focusedInsideBefore) {
      isOpen = false;
      view.close();
      lastActive = null;
      lastOptionsKey = null;
      lastResponse = null;
      lastFeedbackText = "";
      if (focusedInsideBefore) focus.focusStage();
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
      const focusedInsideBefore = !!(previouslyFocused && view.panel.contains(previouslyFocused));
      if (active === null) {
        if (isOpen) closePanel(focusedInsideBefore);
        return;
      }
      const checkpoint = checkpoints[active] ?? {};
      const pacing = source.pacing === "presenterLed" ? "presenterLed" : "selfPaced";
      const changed = active !== lastActive;
      isOpen = true;
      view.open(
        active,
        pacing,
        typeof checkpoint.attempts === "number" ? checkpoint.attempts : 0
      );
      view.heading.textContent = formatLabel(strings.checkpointOf, {
        current: active + 1,
        total: checkpoints.length
      });
      view.prompt.textContent = checkpoint.prompt == null ? "" : String(checkpoint.prompt);
      setHidden(view.optionalBadge, checkpoint.required !== false);
      const kind = checkpoint.kind === "response" || checkpoint.kind === "interaction" ? checkpoint.kind : "pause";
      view.panel.setAttribute("data-kind", kind);
      const options = Array.isArray(checkpoint.options) ? checkpoint.options : [];
      const isResponse = kind === "response" && options.length > 0;
      const response = toIndex(checkpoint.response);
      const correct = checkpoint.correct === true ? true : checkpoint.correct === false ? false : null;
      const revealed = checkpoint.revealed === true;
      setHidden(view.optionsFieldset, !isResponse);
      if (isResponse) {
        const key = optionsKey(options);
        if (changed || key !== lastOptionsKey) {
          view.renderOptions(options, response);
          lastOptionsKey = key;
        } else if (response !== lastResponse) {
          view.syncChecked(response);
        }
        view.setOptionsDisabled(correct === true || revealed);
        view.refreshSubmitState();
      } else {
        lastOptionsKey = null;
        view.clearOptions();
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
      view.feedback.textContent = feedbackText;
      if (tone) view.feedback.setAttribute("data-tone", tone);
      else view.feedback.removeAttribute("data-tone");
      setHidden(view.feedback, !feedbackText);
      if (kind === "interaction") {
        view.task.textContent = strings.task;
        setHidden(view.task, false);
      } else {
        view.task.textContent = "";
        setHidden(view.task, true);
      }
      const selfPaced = pacing === "selfPaced";
      setHidden(view.submitButton, !(isResponse && selfPaced && correct === null && !revealed));
      view.submitButton.disabled = view.selectedOption() === null;
      setHidden(view.retryButton, !(isResponse && selfPaced && correct === false && !revealed));
      setHidden(view.revealButton, !(isResponse && !selfPaced && correct !== true && !revealed));
      setHidden(view.continueButton, false);
      view.continueButton.disabled = source.canContinue !== true;
      let announcement = "";
      if (changed) {
        const headingText = view.heading.textContent ?? "";
        const promptText = view.prompt.textContent ?? "";
        announcement = promptText ? `${headingText}. ${promptText}` : headingText;
        lastFeedbackText = feedbackText;
      } else if (feedbackText !== lastFeedbackText) {
        lastFeedbackText = feedbackText;
        if (feedbackText) announcement = feedbackText;
      }
      if (announcement) view.announce(announcement);
      if (focusHeading) {
        focusElement(view.heading);
      } else if (focusedInsideBefore && !focus.isUsable(previouslyFocused)) {
        focusElement(view.heading);
      }
      lastActive = active;
      lastResponse = response;
    }
    function onOptionsChange() {
      if (destroyed) return;
      view.refreshSubmitState();
    }
    function onActionsClick(event) {
      if (destroyed) return;
      const target = event.target;
      if (!isElement(target, doc)) return;
      const button = closestSafe(target, "[data-guided-action]");
      if (!isHTMLButtonElement(button, doc) || !view.actions.contains(button) || button.disabled) {
        return;
      }
      const action = button.getAttribute("data-guided-action");
      if (action === "submit") {
        const index = view.selectedOption();
        if (index === null) return;
        dispatch("submit", index);
      } else if (action === "retry") {
        dispatch("retry");
        if (isOpen) focusElement(view.heading);
        else focus.focusStage();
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
      if (!isKeyboardEvent(event, doc)) return;
      const key = event.key || "";
      if (!timelineKeys.includes(key)) return;
      event.stopPropagation();
      const target = event.target;
      const tag = isElement(target, doc) && target.tagName ? String(target.tagName).toUpperCase() : "";
      const isControl = tag === "INPUT" || tag === "BUTTON" || tag === "SELECT" || tag === "TEXTAREA";
      if (!isControl) event.preventDefault();
    }
    function destroy() {
      if (destroyed) return;
      destroyed = true;
      let hadFocusInside = false;
      try {
        hadFocusInside = !!(doc.activeElement && view.panel.contains(doc.activeElement));
      } catch {
        hadFocusInside = false;
      }
      try {
        view.optionsList.removeEventListener("change", onOptionsChange);
      } catch {
      }
      try {
        view.actions.removeEventListener("click", onActionsClick);
      } catch {
      }
      try {
        view.panel.removeEventListener("keydown", onPanelKeyDown);
      } catch {
      }
      if (view.panel.parentNode) {
        try {
          view.panel.parentNode.removeChild(view.panel);
        } catch {
        }
      }
      if (instances && instances.get(root) === api) instances.delete(root);
      if (hadFocusInside) focus.focusStage();
      focus.release();
    }
    const api = { render, destroy };
    if (nav.parentNode && typeof nav.parentNode.insertBefore === "function") {
      nav.parentNode.insertBefore(view.panel, nav);
    } else {
      root.appendChild(view.panel);
    }
    if (instances) instances.set(root, api);
    view.optionsList.addEventListener("change", onOptionsChange);
    view.actions.addEventListener("click", onActionsClick);
    view.panel.addEventListener("keydown", onPanelKeyDown);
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
