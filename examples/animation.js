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

  // src/examples/animation.ts
  var DURATION_SECONDS = 12;
  var PHASE_SECONDS = 3;
  var SPOKE_COUNT = 12;
  var PHASES = ["Origin", "Rotation", "Expansion", "Return"];
  function context2d(canvas) {
    const context = canvas.getContext("2d");
    if (!context) throw new Error("animation: a 2D canvas context is required");
    return context;
  }
  function phaseLabel(seconds, motion) {
    const index = motion.clamp(Math.floor(seconds / PHASE_SECONDS), 0, PHASES.length - 1);
    return PHASES[index] ?? PHASES[0];
  }
  function sizeCanvas(canvas, context, width, height) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    context.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { width, height };
  }
  function tracePolygon(context, centerX, centerY, radius, sides, rotation) {
    context.beginPath();
    for (let i = 0; i < sides; i++) {
      const angle = rotation + i * Math.PI * 2 / sides;
      const x = centerX + Math.cos(angle) * radius;
      const y = centerY + Math.sin(angle) * radius;
      if (i) context.lineTo(x, y);
      else context.moveTo(x, y);
    }
    context.closePath();
  }
  function frameGeometry(viewport, seconds, motion) {
    const progress = motion.progress(seconds, 0, DURATION_SECONDS);
    return {
      centerX: viewport.width / 2,
      centerY: viewport.height / 2,
      unit: Math.min(viewport.width, viewport.height),
      expand: motion.lerp(0.78, 1.12, (1 - Math.cos(progress * Math.PI * 2)) / 2),
      angle: seconds * 0.55,
      progress
    };
  }
  function drawBackground(context, viewport, progress) {
    context.fillStyle = `hsl(${228 + 14 * Math.sin(progress * Math.PI * 2)}, 48%, 10%)`;
    context.fillRect(0, 0, viewport.width, viewport.height);
    context.fillStyle = "rgba(255,255,255,.09)";
    for (let x = 24; x < viewport.width; x += 44) {
      for (let y = 24; y < viewport.height; y += 44) context.fillRect(x, y, 2, 2);
    }
  }
  function drawSpokes(context, geometry, seconds) {
    context.strokeStyle = "rgba(226,232,240,.45)";
    context.lineWidth = 2;
    for (let i = 0; i < SPOKE_COUNT; i++) {
      const angle = i * Math.PI / 6;
      const inner = geometry.unit * 0.4 * geometry.expand;
      const outer = inner + (i === Math.floor(seconds) % SPOKE_COUNT ? 14 : 7);
      context.beginPath();
      context.moveTo(
        geometry.centerX + Math.cos(angle) * inner,
        geometry.centerY + Math.sin(angle) * inner
      );
      context.lineTo(
        geometry.centerX + Math.cos(angle) * outer,
        geometry.centerY + Math.sin(angle) * outer
      );
      context.stroke();
    }
  }
  function drawOrbit(context, geometry) {
    context.strokeStyle = "#93c5fd";
    context.lineWidth = Math.max(2, geometry.unit * 0.012);
    context.beginPath();
    context.arc(
      geometry.centerX,
      geometry.centerY,
      geometry.unit * 0.34 * geometry.expand,
      geometry.angle,
      geometry.angle + Math.PI * 1.35
    );
    context.stroke();
  }
  function drawShapes(context, geometry) {
    tracePolygon(
      context,
      geometry.centerX,
      geometry.centerY,
      geometry.unit * 0.27 * geometry.expand,
      6,
      -geometry.angle * 0.7 - Math.PI / 2
    );
    context.fillStyle = "rgba(244,114,182,.20)";
    context.fill();
    context.strokeStyle = "#f472b6";
    context.lineWidth = Math.max(2, geometry.unit * 9e-3);
    context.stroke();
    tracePolygon(
      context,
      geometry.centerX,
      geometry.centerY,
      geometry.unit * 0.17 * geometry.expand,
      3,
      geometry.angle * 1.3
    );
    context.fillStyle = "rgba(45,212,191,.28)";
    context.fill();
    context.strokeStyle = "#2dd4bf";
    context.stroke();
    context.beginPath();
    context.arc(
      geometry.centerX,
      geometry.centerY,
      geometry.unit * (0.035 + 0.03 * geometry.expand),
      0,
      Math.PI * 2
    );
    context.fillStyle = "#fbbf24";
    context.fill();
    context.strokeStyle = "#fff";
    context.stroke();
  }
  function drawOrbitDots(context, geometry) {
    for (let i = 0; i < 6; i++) {
      const angle = geometry.angle * 1.8 + i * Math.PI / 3;
      const radius = geometry.unit * 0.34 * geometry.expand;
      context.beginPath();
      context.arc(
        geometry.centerX + Math.cos(angle) * radius,
        geometry.centerY + Math.sin(angle) * radius,
        geometry.unit * 0.012 + i % 2 * geometry.unit * 8e-3,
        0,
        Math.PI * 2
      );
      context.fillStyle = i % 2 ? "#ffffff" : "#93c5fd";
      context.fill();
    }
  }
  function drawCaption(context, unit, seconds, phase) {
    context.textAlign = "left";
    context.fillStyle = "#e5e7eb";
    context.font = `600 ${Math.max(14, unit * 0.028)}px system-ui, sans-serif`;
    context.fillText("GEOMETRY IN MOTION", 24, 38);
    context.fillStyle = "rgba(229,231,235,.72)";
    context.font = `${Math.max(12, unit * 0.02)}px system-ui, sans-serif`;
    context.fillText(`${phase} · ${seconds.toFixed(1)}s / ${DURATION_SECONDS}s`, 24, 62);
  }
  function drawAnimationFrame(context, viewport, seconds, motion) {
    const geometry = frameGeometry(viewport, seconds, motion);
    drawBackground(context, viewport, geometry.progress);
    drawSpokes(context, geometry, seconds);
    drawOrbit(context, geometry);
    drawShapes(context, geometry);
    drawOrbitDots(context, geometry);
    drawCaption(context, geometry.unit, seconds, phaseLabel(seconds, motion));
  }
  function createAnimationScene(stage, canvas) {
    const context = context2d(canvas);
    const motion = window.StudioMotion;
    let viewport = { width: 0, height: 0 };
    function applySize(width, height) {
      viewport = sizeCanvas(canvas, context, width, height);
    }
    function ensureSize() {
      if (viewport.width && viewport.height) return;
      applySize(stage.clientWidth || window.innerWidth, stage.clientHeight || window.innerHeight);
    }
    return {
      duration: DURATION_SECONDS,
      resize(width, height) {
        applySize(width, height);
      },
      draw(seconds, { reducedMotion }) {
        ensureSize();
        const t = reducedMotion ? motion.clamp(Math.floor(seconds / PHASE_SECONDS) * PHASE_SECONDS, 0, DURATION_SECONDS) : seconds;
        drawAnimationFrame(context, viewport, t, motion);
      }
    };
  }
  function startAnimationExample() {
    const stage = queryRequired(document, "#stage");
    const canvas = queryRequired(stage, "canvas");
    const player = mountPlayer(stage, createAnimationScene(stage, canvas), { mode: "animation" });
    publishPlayer(player);
    return player;
  }
  startAnimationExample();
})();
