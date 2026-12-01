import { AudioEngine } from "./audio.js";
import { createMidi, downloadBlob } from "./midi.js";

const STORAGE_KEY = "vocalgrid.session.v1";
const THEME_STORAGE_KEY = "vocalgrid.theme";
const SECTION_NAMES = ["Intro", "Verse", "Pre-Chorus", "Chorus", "Bridge", "Outro"];
const MIN_MIDI_NOTE = 48;
const MAX_MIDI_NOTE = 83;
const LEGACY_PITCH_NOTES = [55, 60, 64];
const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const BUILT_IN_PRESETS = [
  { name: "Syncopated pop · 4/4", signature: "4/4", resolution: 16, hits: [0, 3, 4, 7, 10, 12, 15], pitches: [1, 2, 1, 2, 1, 0, 1] },
  { name: "Waltz ballad · 3/4", signature: "3/4", resolution: 6, hits: [0, 2, 3, 5], pitches: [1, 0, 1, 2] },
  { name: "Sway · 6/8", signature: "6/8", resolution: 12, hits: [0, 3, 4, 6, 9, 10], pitches: [1, 1, 2, 0, 1, 2] },
  { name: "Double-time cadence · 4/4", signature: "4/4", resolution: 16, hits: [0, 2, 4, 6, 8, 10, 12, 14], pitches: [0, 1, 0, 2, 1, 2, 1, 0] },
];

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const makeStep = (step = {}) => ({
  text: typeof step.text === "string" ? step.text.slice(0, 48) : "",
  on: step.on === true,
  midiNote: Number.isInteger(step.midiNote) && step.midiNote >= MIN_MIDI_NOTE && step.midiNote <= MAX_MIDI_NOTE
    ? step.midiNote
    : LEGACY_PITCH_NOTES[Number.isInteger(step.pitch) && step.pitch >= 0 && step.pitch <= 2 ? step.pitch : 1],
  durationSteps: Number.isInteger(step.durationSteps) ? Math.min(64, Math.max(1, step.durationSteps)) : 1,
  tie: step.tie === true,
  breath: step.breath === true,
});

const makeLine = (count = 16) => ({
  id: crypto.randomUUID(),
  lineIndex: 0,
  steps: Array.from({ length: count }, () => makeStep()),
  pickupSteps: [],
  rhymeTag: "",
  barCount: 1,
});

function makeDefaultSection(name = "Verse", count = 16) {
  const firstLine = makeLine(count);
  return { id: crypto.randomUUID(), name, lines: [firstLine] };
}

function normalizeState(candidate) {
  const allowedSignature = ["4/4", "3/4", "6/8", "2/4", "5/4", "7/8", "custom"];
  const signature = allowedSignature.includes(candidate?.signature) ? candidate.signature : "4/4";
  const stepCount = Number.isInteger(candidate?.stepsPerBar) && candidate.stepsPerBar >= 1 && candidate.stepsPerBar <= 64
    ? candidate.stepsPerBar : 16;
  const validSections = Array.isArray(candidate?.sections) && candidate.sections.length
    ? candidate.sections.slice(0, 32).map((source) => {
      const sourceLines = Array.isArray(source.lines) && source.lines.length
        ? source.lines.slice(0, 64)
        : [{ id: crypto.randomUUID(), steps: source.steps, rhymeTag: source.rhyme, pickupSteps: [] }];
      const lines = sourceLines.map((entry, lineIndex) => {
        const barCount = Math.min(16, Math.max(1, Number.isInteger(Number(entry.barCount))
          ? Number(entry.barCount)
          : Math.ceil((Array.isArray(entry.steps) ? entry.steps.length : stepCount) / stepCount)));
        const sourceSteps = Array.isArray(entry.steps) ? entry.steps : [];
        return {
          id: typeof entry.id === "string" ? entry.id : crypto.randomUUID(),
          lineIndex,
          steps: Array.from({ length: stepCount * barCount }, (_, index) => makeStep(sourceSteps[index])),
          pickupSteps: Array.isArray(entry.pickupSteps) ? entry.pickupSteps.slice(-4).map(makeStep) : [],
          rhymeTag: ["", "A", "B", "C", "D"].includes(entry.rhymeTag || source.rhyme) ? (entry.rhymeTag || source.rhyme || "") : "",
          barCount,
        };
      });
      if (!lines.length) lines.push(makeLine(stepCount));
      return {
        id: typeof source.id === "string" ? source.id : crypto.randomUUID(),
        name: typeof source.name === "string" ? source.name.slice(0, 40) : "Verse",
        lines: lines.map((entry, lineIndex) => ({ ...entry, lineIndex })),
      };
    })
    : [makeDefaultSection("Verse", stepCount)];
  const numerator = Number.isInteger(Number(candidate?.numerator))
    ? Math.min(16, Math.max(1, Number(candidate.numerator))) : 4;
  const currentSection = Number.isInteger(Number(candidate?.currentSection))
    ? Math.min(validSections.length - 1, Math.max(0, Number(candidate.currentSection))) : 0;
  const firstLine = validSections[0].lines[0];
  const selectedLineId = validSections.some((entry) => entry.lines.some((item) => item.id === candidate?.selectedLineId))
    ? candidate.selectedLineId : firstLine.id;
  const lineOrder = validSections.flatMap((entry, sectionIndex) => entry.lines.map((line) => ({ line, sectionIndex })));
  const selectedIndex = lineOrder.findIndex((entry) => entry.line.id === selectedLineId);
  const selectedLine = lineOrder[selectedIndex].line;
  return {
    bpm: Number.isFinite(candidate?.bpm) ? Math.min(240, Math.max(40, Math.round(candidate.bpm))) : 96,
    signature,
    numerator,
    denominator: [2, 4, 8, 16].includes(Number(candidate?.denominator)) ? Number(candidate.denominator) : 4,
    stepsPerBar: stepCount,
    swing: Math.min(66, Math.max(50, Math.round(Number(candidate?.swing) || 50))),
    metronome: candidate?.metronome !== false,
    view: ["rhythm", "lyrics", "split"].includes(candidate?.view) ? candidate.view : "split",
    currentSection: selectedIndex >= 0 ? lineOrder[selectedIndex].sectionIndex : currentSection,
    sections: validSections,
    selectedLineId,
    currentLineIndex: selectedIndex >= 0 ? selectedIndex : 0,
    currentStepIndex: Number.isInteger(Number(candidate?.currentStepIndex))
      ? Math.max(-selectedLine.pickupSteps.length, Math.min(selectedLine.steps.length - 1, Number(candidate.currentStepIndex))) : 0,
    playMode: candidate?.playMode === "full" ? "full" : "single",
    autoSplit: candidate?.autoSplit !== false,
    delimiter: typeof candidate?.delimiter === "string" && candidate.delimiter.length === 1 ? candidate.delimiter : ",",
  };
}

function loadStoredState() {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return normalizeState(stored ? JSON.parse(stored) : {});
  } catch (error) {
    console.warn("Could not restore the saved VocalGrid session.", error);
    return normalizeState({});
  }
}

function startPlayheadMotion(event) {
  const grid = $("#step-grid");
  const cursor = $("#playhead-cursor");
  if (!audio.running || !grid || !cursor) return;
  const events = audio.config?.events || [];
  const currentIndex = events.findIndex((entry) => entry.lineId === event.lineId
    && entry.kind === event.kind && entry.stepIndex === event.stepIndex);
  if (currentIndex < 0) return;
  const currentCell = $(`.step-cell[data-kind="${event.kind}"][data-index="${event.stepIndex}"]`);
  if (!currentCell) return;
  let nextEvent = events.slice(currentIndex + 1).find((entry) => entry.lineId === event.lineId);
  let loopDuration = null;
  if (!nextEvent && Number.isInteger(audio.config?.loopStart)) {
    nextEvent = events[audio.config.loopStart];
    const firstEvent = nextEvent;
    loopDuration = audio.config.loopPeriod - (event.offset - firstEvent.offset);
  }
  const nextCell = nextEvent
    ? $(`.step-cell[data-kind="${nextEvent.kind}"][data-index="${nextEvent.stepIndex}"]`)
    : null;
  const from = currentCell.offsetLeft + currentCell.offsetWidth / 2 - 1.5;
  const to = nextCell ? nextCell.offsetLeft + nextCell.offsetWidth / 2 - 1.5 : from;
  const nextOffset = nextEvent?.offset ?? event.offset;
  const duration = Math.max(.001, loopDuration ?? (
    nextOffset > event.offset ? nextOffset - event.offset : audio.config?.secondsPerStep || .1
  ));
  cancelPlayheadMotion();
  playheadMotion = { from, to, when: event.when, duration };
  cursor.style.visibility = "visible";
  const animate = () => {
    if (!audio.running || !playheadMotion) {
      playheadMotionFrame = null;
      return;
    }
    const progress = Math.min(1, Math.max(0, (audio.currentTime - playheadMotion.when) / playheadMotion.duration));
    const eased = 1 - ((1 - progress) ** 3);
    const position = playheadMotion.from + (playheadMotion.to - playheadMotion.from) * eased;
    cursor.style.transform = `translate3d(${position}px, 0, 0)`;
    if (progress < 1) playheadMotionFrame = window.requestAnimationFrame(animate);
    else playheadMotionFrame = null;
  };
  playheadMotionFrame = window.requestAnimationFrame(animate);
}

function cancelPlayheadMotion(hide = false) {
  if (playheadMotionFrame !== null) window.cancelAnimationFrame(playheadMotionFrame);
  playheadMotionFrame = null;
  playheadMotion = null;
  if (hide) {
    const cursor = $("#playhead-cursor");
    if (cursor) cursor.style.visibility = "hidden";
  }
}

function applyTheme(theme, persist = false) {
  const selectedTheme = theme === "light" ? "light" : "dark";
  document.documentElement.dataset.theme = selectedTheme;
  const isLight = selectedTheme === "light";
  const themeButton = $("#theme-toggle");
  themeButton.setAttribute("aria-pressed", String(isLight));
  themeButton.setAttribute("aria-label", `Switch to ${isLight ? "dark" : "light"} theme`);
  $("#theme-toggle-icon").textContent = isLight ? "☾" : "☼";
  $("#theme-toggle-label").textContent = isLight ? "DARK" : "LIGHT";
  $('meta[name="theme-color"]').content = isLight ? "#fff9f2" : "#161418";
  if (!persist) return;
  try {
    localStorage.setItem(THEME_STORAGE_KEY, selectedTheme);
  } catch (error) {
    console.warn("Could not save the VocalGrid theme preference.", error);
    showToast("Theme changed, but the preference could not be saved.", true);
  }
}

const state = loadStoredState();
applyTheme(document.documentElement.dataset.theme);
let playheadFrame = null;
let playheadMotionFrame = null;
let playheadMotion = null;
let pendingPlayheadEvent = null;
let activeLineId = null;
let toastTimer = null;
let tapTimes = [];
let currentUser = null;
const cloudPresets = new Map();
const audio = new AudioEngine((event, when) => {
  pendingPlayheadEvent = { ...event, when };
  if (playheadFrame === null) playheadFrame = window.requestAnimationFrame(syncPlayhead);
}, handlePlaybackEnd);

function handlePlaybackEnd() {
  $("#play-button").classList.remove("is-playing");
  clearPlayhead();
  if (state.playMode === "full") {
    const firstLine = lineOrder()[0].line;
    state.selectedLineId = firstLine.id;
    state.currentSection = 0;
    state.currentLineIndex = 0;
    state.currentStepIndex = 0;
    renderControls();
    persistSoon();
  }
}

const section = () => state.sections[state.currentSection];
const lineOrder = () => state.sections.flatMap((entry, sectionIndex) => entry.lines.map((item) => ({ line: item, sectionIndex })));
const selectedEntry = () => lineOrder().find((entry) => entry.line.id === state.selectedLineId) || lineOrder()[0];
const line = () => selectedEntry().line;
const stepLabel = (index) => String(index + 1).padStart(2, "0");
const normalizedStepIndex = (index, item = line()) => Math.max(0, Math.min(item.steps.length - 1, index));

function selectLine(lineId, shouldRender = true) {
  const entry = lineOrder().find((item) => item.line.id === lineId);
  if (!entry) return;
  state.selectedLineId = entry.line.id;
  state.currentSection = entry.sectionIndex;
  state.currentLineIndex = lineOrder().findIndex((item) => item.line.id === lineId);
  if (!audio.running) state.currentStepIndex = 0;
  if (shouldRender) renderControls();
}

function renderArrangement() {
  const arrangement = $("#song-arrangement");
  arrangement.innerHTML = state.sections.map((entry, sectionIndex) => `
    <article class="arrangement-section" data-section-id="${escapeAttribute(entry.id)}">
      <header class="arrangement-section-heading">
        <span>${String(sectionIndex + 1).padStart(2, "0")}</span><strong>${escapeHtml(entry.name)}</strong>
        <button class="arrangement-add" type="button" data-action="add" data-section-index="${sectionIndex}">+ ADD LINE</button>
      </header>
      <div class="arrangement-lines">${entry.lines.map((item) => {
    const lyrics = [...item.pickupSteps, ...item.steps].map((step) => step.text.trim()).filter(Boolean).join(" ");
    const isActive = item.id === activeLineId;
    const isSelected = item.id === state.selectedLineId;
    return `<article class="arrangement-line ${isSelected ? "selected" : ""} ${isActive ? "is-playing" : ""}" data-line-id="${escapeAttribute(item.id)}">
        <button class="line-summary" type="button" data-action="select-line" data-line-id="${escapeAttribute(item.id)}" aria-pressed="${isSelected}"><span class="line-number">${String(item.lineIndex + 1).padStart(2, "0")}</span><span class="line-lyrics">${escapeHtml(lyrics || "Empty line")}</span><span class="line-meta">${item.barCount} BAR${item.barCount === 1 ? "" : "S"}${item.pickupSteps.length ? ` · PICKUP ${item.pickupSteps.length}` : ""}${item.rhymeTag ? ` · ${escapeHtml(item.rhymeTag)}` : ""}</span></button>
        <div class="line-actions">
          <button type="button" data-action="play-line" data-line-id="${escapeAttribute(item.id)}" aria-label="Play from start of line ${item.lineIndex + 1}" title="Play from line start">▶</button>
          <button type="button" data-action="loop" data-line-id="${escapeAttribute(item.id)}" aria-pressed="${String(isSelected && state.playMode === "single")}" title="Solo / loop this line">SOLO / LOOP</button>
          <button type="button" data-action="duplicate" data-line-id="${escapeAttribute(item.id)}" title="Duplicate line">DUPLICATE</button>
          <button type="button" data-action="up" data-line-id="${escapeAttribute(item.id)}" aria-label="Move line up" ${item.lineIndex === 0 ? "disabled" : ""}>↑</button>
          <button type="button" data-action="down" data-line-id="${escapeAttribute(item.id)}" aria-label="Move line down" ${item.lineIndex === entry.lines.length - 1 ? "disabled" : ""}>↓</button>
          <button type="button" data-action="delete" data-line-id="${escapeAttribute(item.id)}" aria-label="Delete line" ${entry.lines.length === 1 ? "disabled" : ""}>×</button>
        </div>
      </article>`;
  }).join("")}</div>
    </article>`).join("");
}

function renderTimeline() {
  const entries = lineOrder();
  const totalBars = entries.reduce((sum, entry) => sum + entry.line.barCount, 0);
  const totalSeconds = (60 / state.bpm * 4 * meter().numerator / meter().denominator) * totalBars;
  $("#timeline-duration").textContent = `${formatTime(totalSeconds)} · ${totalBars} BAR${totalBars === 1 ? "" : "S"}`;
  const markers = [];
  state.sections.forEach((entry) => {
    const firstLineIndex = entries.findIndex((item) => item.sectionIndex === state.sections.indexOf(entry));
    if (firstLineIndex < 0) return;
    const barPosition = entries.slice(0, firstLineIndex).reduce((sum, item) => sum + item.line.barCount, 0);
    if (barPosition > 0) markers.push(`<span class="timeline-marker" style="left:${barPosition / totalBars * 100}%" title="${escapeAttribute(entry.name)}"></span>`);
  });
  $("#timeline-markers").innerHTML = markers.join("");
  const at = timelinePosition();
  updateTimeline(at.step);
}

function formatTime(seconds) {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

function timelinePosition(event = null) {
  const current = event || {
    lineIndex: state.currentLineIndex,
    stepIndex: state.currentStepIndex,
  };
  const entries = lineOrder();
  const start = entries.slice(0, Math.max(0, current.lineIndex)).reduce((sum, item) => sum + item.line.barCount * state.stepsPerBar, 0);
  return { step: start + current.stepIndex };
}

function updateTimeline(songStep) {
  const totalSteps = lineOrder().reduce((sum, entry) => sum + entry.line.barCount * state.stepsPerBar, 0);
  const clamped = Math.max(0, Math.min(totalSteps, songStep));
  const progress = totalSteps ? clamped / totalSteps : 0;
  $("#timeline-progress").style.transform = `scaleX(${progress})`;
  const timeline = $("#song-timeline");
  timeline.setAttribute("aria-valuenow", String(Math.round(progress * 100)));
  const { numerator } = meter();
  const bar = Math.floor(clamped / state.stepsPerBar) + 1;
  const localStep = clamped % state.stepsPerBar;
  const beat = Math.floor(localStep / (state.stepsPerBar / numerator)) + 1;
  const totalSeconds = (60 / state.bpm * 4 * meter().numerator / meter().denominator) * (clamped / state.stepsPerBar);
  $("#timeline-position").textContent = `BAR ${bar} · BEAT ${beat}  ${formatTime(totalSeconds)}`;
}

function meter() {
  if (state.signature === "custom") return { numerator: state.numerator, denominator: state.denominator };
  const [numerator, denominator] = state.signature.split("/").map(Number);
  return { numerator, denominator };
}

function resolutionOptions() {
  if (state.signature === "4/4") return [4, 8, 16, 32];
  if (state.signature === "3/4") return [3, 6, 9, 12];
  if (state.signature === "6/8") return [6, 12];
  if (state.signature === "2/4") return [2, 4, 8, 16];
  if (state.signature === "5/4") return [5, 10, 15, 20];
  if (state.signature === "7/8") return [7, 14, 21, 28];
  const { numerator } = meter();
  return [...new Set([numerator, numerator * 2, numerator * 3, numerator * 4])].filter((n) => n <= 64);
}

function saveLocal() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    $("#save-status").textContent = "Saved locally";
  } catch (error) {
    $("#save-status").textContent = "Local save unavailable";
    console.error("Could not save the VocalGrid session.", error);
    showToast("Browser storage is unavailable. Export your session to keep a copy.", true);
  }
  if (audio.running) audio.updateConfig(playbackConfig(audioConfig()));
}

let saveTimer;
function persistSoon() {
  $("#save-status").textContent = "Saving…";
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveLocal, 180);
}

function audioConfig() {
  const { numerator, denominator } = meter();
  const secondsPerStep = (60 / state.bpm * 4 * numerator / denominator) / state.stepsPerBar;
  const swing = (state.swing - 50) / 100;
  const positionAtStep = (index) => {
    const bar = Math.floor(index / state.stepsPerBar);
    const localStep = ((index % state.stepsPerBar) + state.stepsPerBar) % state.stepsPerBar;
    const pairStart = Math.floor(localStep / 2) * 2 * secondsPerStep;
    const offset = pairStart + (localStep % 2 ? 2 * secondsPerStep * (0.5 + swing) : 0);
    return bar * secondsPerStep * state.stepsPerBar + offset;
  };
  const entries = lineOrder();
  const starts = [];
  let totalSteps = 0;
  entries.forEach(({ line: item }) => {
    starts.push(totalSteps);
    totalSteps += item.barCount * state.stepsPerBar;
  });
  const events = [];
  entries.forEach(({ line: item, sectionIndex }, lineIndex) => {
    const start = starts[lineIndex];
    item.pickupSteps.forEach((step, pickupIndex) => {
      const stepIndex = pickupIndex - item.pickupSteps.length;
      events.push({
        offset: positionAtStep(start + stepIndex),
        lineStart: start,
        step,
        lineId: item.id,
        lineIndex,
        sectionIndex,
        stepIndex,
        kind: "pickup",
        metronome: false,
      });
    });
    item.steps.forEach((step, stepIndex) => {
      const local = stepIndex % state.stepsPerBar;
      const stepsPerBeat = state.stepsPerBar / numerator;
      const beatStart = Math.abs(local / stepsPerBeat - Math.round(local / stepsPerBeat)) < 0.001;
      events.push({
        offset: positionAtStep(start + stepIndex),
        lineStart: start,
        step,
        lineId: item.id,
        lineIndex,
        sectionIndex,
        stepIndex,
        kind: "main",
        metronome: beatStart && local < state.stepsPerBar,
        accent: local === 0,
      });
    });
  });
  events.sort((a, b) => a.offset - b.offset || a.lineIndex - b.lineIndex || (a.kind === "main" ? -1 : 1));
  const firstOffset = events.length ? Math.min(...events.map((event) => event.offset)) : 0;
  const sustainInfoByLine = new Map(entries.map(({ line: item }) => [item.id, getSustainInfo(item)]));
  const timingForEvent = (event, start) => {
    const info = sustainInfoByLine.get(event.lineId)?.get(`${event.kind}:${event.stepIndex}`);
    const remainingSteps = info?.remainingSteps || 1;
    return {
      durationSteps: info?.spanSteps || 1,
      continuation: info?.continuation || false,
      sustainNote: info?.sustainNote ?? event.step.midiNote,
      duration: Math.max(0, positionAtStep(start + event.stepIndex + remainingSteps) - positionAtStep(start + event.stepIndex)),
    };
  };
  const fullEvents = events.map((event) => ({
    ...event,
    offset: event.offset - firstOffset,
    ...timingForEvent(event, event.lineStart),
  }));
  const selected = selectedEntry();
  const selectedLineIndex = entries.findIndex((entry) => entry.line.id === selected.line.id);
  const selectedLine = selected.line;
  const pickupCount = selectedLine.pickupSteps.length;
  const singleEvents = [
    ...selectedLine.pickupSteps.map((step, index) => ({
      offset: positionAtStep(index - pickupCount) - positionAtStep(-pickupCount),
      lineStart: 0,
      step,
      lineId: selectedLine.id,
      lineIndex: selectedLineIndex,
      sectionIndex: selected.sectionIndex,
      stepIndex: index - pickupCount,
      kind: "pickup",
      metronome: false,
    })),
    ...selectedLine.steps.map((step, stepIndex) => ({
      offset: positionAtStep(stepIndex) - positionAtStep(-pickupCount),
      lineStart: 0,
      step,
      lineId: selectedLine.id,
      lineIndex: selectedLineIndex,
      sectionIndex: selected.sectionIndex,
      stepIndex,
      kind: "main",
      metronome: Math.abs((stepIndex % state.stepsPerBar) / (state.stepsPerBar / numerator) - Math.round((stepIndex % state.stepsPerBar) / (state.stepsPerBar / numerator))) < 0.001,
      accent: stepIndex % state.stepsPerBar === 0,
    })),
  ];
  const timedSingleEvents = singleEvents.map((event) => ({
    ...event,
    ...timingForEvent(event, event.lineStart),
  }));
  const singleStartIndex = pickupCount;
  const singleLoopPeriod = positionAtStep(selectedLine.barCount * state.stepsPerBar) - positionAtStep(0);
  return {
    ...meter(),
    bpm: state.bpm,
    swing: state.swing,
    metronome: state.metronome,
    stepsPerBar: state.stepsPerBar,
    totalSteps,
    totalBars: totalSteps / state.stepsPerBar,
    lineStarts: starts,
    events: fullEvents,
    timelineOrigin: firstOffset,
    singleEvents: timedSingleEvents,
    singleLoopStart: singleStartIndex,
    singleLoopPeriod,
    secondsPerStep,
    positionAtStep,
    mode: state.playMode,
    selectedLineIndex,
  };
}

function renderControls() {
  $("#bpm-input").value = state.bpm;
  $("#bpm-slider").value = state.bpm;
  $("#time-signature").value = state.signature;
  $("#custom-meter").hidden = state.signature !== "custom";
  $("#custom-numerator").value = state.numerator;
  $("#custom-denominator").value = state.denominator;
  $("#swing-slider").value = state.swing;
  $("#swing-value").textContent = `${state.swing}%`;
  $("#metronome-toggle").setAttribute("aria-pressed", String(state.metronome));
  $("#auto-split").checked = state.autoSplit;
  $("#delimiter-input").value = state.delimiter;
  const resolution = resolutionOptions();
  $("#steps-select").innerHTML = resolution.map((count) => `<option value="${count}">${count} steps</option>`).join("");
  if (!resolution.includes(state.stepsPerBar)) resizeGrid(resolution[0]);
  $("#steps-select").value = state.stepsPerBar;
  $("#section-select").innerHTML = state.sections.map((entry, index) => `<option value="${index}">${escapeHtml(entry.name)}</option>`).join("");
  $("#section-select").value = state.currentSection;
  $$("[data-play-mode]").forEach((button) => {
    const selected = button.dataset.playMode === state.playMode;
    button.setAttribute("aria-pressed", String(selected));
  });
  $$(".view-tab").forEach((tab) => {
    const selected = tab.dataset.view === state.view;
    tab.classList.toggle("active", selected);
    tab.setAttribute("aria-selected", String(selected));
  });
  $("#workspace").dataset.view = state.view;
  document.body.dataset.view = state.view;
  $$(".rhyme-chip").forEach((chip) => chip.classList.toggle("selected", chip.dataset.rhyme === line().rhymeTag));
  $("#rhyme-assignment").textContent = line().rhymeTag ? `Line ending · ${line().rhymeTag}` : "No group";
  $("#editor-heading").textContent = `${section().name} · Line ${line().lineIndex + 1}`;
  $("#pickup-toggle").setAttribute("aria-pressed", String(line().pickupSteps.length > 0));
  $("#pickup-toggle").classList.toggle("active", line().pickupSteps.length > 0);
  $("#pickup-length").value = String(Math.max(1, line().pickupSteps.length));
  $("#pickup-length").disabled = line().pickupSteps.length === 0;
  updateNotePicker();
  renderArrangement();
  renderGrid();
  renderTimeline();
}

function renderGrid() {
  const grid = $("#step-grid");
  grid.style.setProperty("--columns", state.stepsPerBar);
  grid.style.setProperty("--pickup-columns", 4);
  const pickupCount = line().pickupSteps.length;
  const pickupSpacer = Array.from({ length: 4 - pickupCount }, () => '<div class="step-cell pickup-spacer" aria-hidden="true"></div>').join("");
  const sustainInfo = getSustainInfo(line());
  const pickupCells = line().pickupSteps.map((step, index) => renderStepCell(step, index - pickupCount, true, false, sustainInfo.get(`pickup:${index - pickupCount}`)?.role)).join("");
  const mainCells = line().steps.map((step, index) => renderStepCell(step, index, false, index % state.stepsPerBar === 0, sustainInfo.get(`main:${index}`)?.role)).join("");
  grid.innerHTML = `${pickupSpacer}${pickupCells}<div class="downbeat-divider" aria-hidden="true"><span>BAR 1 / BEAT 1</span></div>${mainCells}<div class="playhead-cursor" id="playhead-cursor" aria-hidden="true"></div>`;
  updateStepCount();
  syncPlayheadCell();
}

function renderStepCell(step, index, pickup, barStart, sustainRole = "") {
  const { numerator } = meter();
  const localIndex = pickup ? 0 : index % state.stepsPerBar;
  const stepsPerBeat = state.stepsPerBar / numerator;
  const beatStart = pickup || Math.abs(localIndex / stepsPerBeat - Math.round(localIndex / stepsPerBeat)) < 0.001;
  const strong = !pickup && localIndex === 0;
  const beatNumber = beatStart && !pickup ? Math.round(localIndex / stepsPerBeat) + 1 : "";
  const label = pickup ? String(index) : stepLabel(index);
  const accessible = pickup ? `pickup step ${Math.abs(index)}` : `step ${index + 1}`;
  const pitchName = midiNoteName(step.midiNote);
  const durationLabel = step.durationSteps > 1 ? `×${step.durationSteps}` : "↔";
  return `<div class="step-cell ${beatStart ? "beat-start" : ""} ${strong ? "strong-beat" : ""} ${barStart ? "bar-start" : ""} ${pickup ? "pickup-cell" : ""} ${step.breath ? "has-breath" : ""} ${sustainRole}" data-index="${index}" data-kind="${pickup ? "pickup" : "main"}">
      <button class="beat-label step-seek" type="button" aria-label="Play from ${accessible}">${pickup ? index : beatNumber ? `BEAT ${beatNumber}` : ""}</button>
      <div class="step-index"><span>${label}</span><span>${step.on && !step.breath ? "●" : ""}</span></div>
      <button class="step-toggle rhythm-only ${step.on && !step.breath ? "on" : ""}" type="button" aria-label="Toggle hit on ${accessible}" aria-pressed="${step.on && !step.breath}"></button>
      <input class="cell-input lyric-only" type="text" maxlength="48" value="${escapeAttribute(step.text)}" placeholder="—" aria-label="Syllable for ${accessible}" data-index="${index}" data-kind="${pickup ? "pickup" : "main"}" autocomplete="off">
      <button class="note-button rhythm-only" type="button" data-index="${index}" data-kind="${pickup ? "pickup" : "main"}" aria-label="Note ${pitchName} on ${accessible}; use up and down arrows to change">${pitchName}</button>
      <button class="sustain-control rhythm-only" type="button" data-index="${index}" data-kind="${pickup ? "pickup" : "main"}" aria-label="Extend ${accessible} note by one step" title="Sustain / tie · Shift+Right to extend" ${step.on && !step.breath ? "" : "disabled"}>${durationLabel}</button>
      <button class="breath-control" type="button" aria-label="${step.breath ? "Remove" : "Add"} breath on ${accessible}" title="Rest / breath">${step.breath ? "◌" : "·"}</button>
    </div>`;
}

function midiNoteName(note) {
  return `${NOTE_NAMES[note % 12]}${Math.floor(note / 12) - 1}`;
}

function stepSlots(item) {
  const pickupCount = item.pickupSteps.length;
  return [
    ...item.pickupSteps.map((step, index) => ({ step, index: index - pickupCount, kind: "pickup" })),
    ...item.steps.map((step, index) => ({ step, index, kind: "main" })),
  ];
}

function sustainLength(slots, slotIndex) {
  const slot = slots[slotIndex];
  if (!slot?.step.on || slot.step.breath) return 1;
  let length = Math.max(1, Number(slot.step.durationSteps) || 1);
  let cursor = slotIndex;
  while (slots[cursor]?.step.tie && slots[cursor + 1]?.step.on && !slots[cursor + 1]?.step.breath) {
    length = Math.max(length, cursor + 2 - slotIndex);
    cursor += 1;
  }
  const nextActive = slots.slice(cursor + 1, slotIndex + length)
    .findIndex((entry) => entry.step.on && !entry.step.breath);
  if (nextActive >= 0) length = Math.min(length, cursor - slotIndex + 1 + nextActive);
  return Math.min(length, slots.length - slotIndex);
}

function getSustainInfo(item) {
  const slots = stepSlots(item);
  const info = new Map();
  slots.forEach((slot, slotIndex) => {
    const length = sustainLength(slots, slotIndex);
    if (length < 2) return;
    info.set(`${slot.kind}:${slot.index}`, {
      role: "sustain-start",
      spanSteps: length,
      remainingSteps: length,
      continuation: false,
      sustainNote: slot.step.midiNote,
    });
    for (let offset = 1; offset < length; offset += 1) {
      const continuation = slots[slotIndex + offset];
      info.set(`${continuation.kind}:${continuation.index}`, {
        role: `sustain-continuation${offset === length - 1 ? " sustain-tail" : ""}`,
        spanSteps: 1,
        remainingSteps: length - offset,
        continuation: true,
        sustainNote: slot.step.midiNote,
      });
    }
  });
  return info;
}

function getStepForPosition(item, index, kind = index < 0 ? "pickup" : "main") {
  if (kind === "pickup" && index < 0) return item.pickupSteps[index + item.pickupSteps.length];
  return item.steps[index];
}

function updateNotePicker() {
  const picker = $("#active-note-select");
  if (!picker) return;
  if (!picker.options.length) {
    picker.innerHTML = Array.from({ length: MAX_MIDI_NOTE - MIN_MIDI_NOTE + 1 }, (_, index) => {
      const note = MIN_MIDI_NOTE + index;
      return `<option value="${note}">${midiNoteName(note)}</option>`;
    }).join("");
  }
  const active = getStepForPosition(line(), state.currentStepIndex);
  picker.value = String(active?.midiNote ?? 60);
}

function setStepDuration(item, index, kind, requestedLength) {
  const slots = stepSlots(item);
  const slotIndex = slots.findIndex((slot) => slot.index === index && slot.kind === kind);
  const slot = slots[slotIndex];
  if (!slot || !slot.step.on || slot.step.breath) return false;
  let length = Math.max(1, Math.min(slots.length - slotIndex, Math.floor(requestedLength)));
  const nextActive = slots.slice(slotIndex + 1, slotIndex + length)
    .findIndex((entry) => entry.step.on && !entry.step.breath);
  if (nextActive >= 0) length = Math.min(length, nextActive + 1);
  slot.step.durationSteps = length;
  return true;
}

function updateStepCount() {
  const steps = [...line().pickupSteps, ...line().steps];
  const syllables = steps.filter((step) => step.text.trim()).length;
  const remaining = steps.length - syllables;
  const count = $("#cell-count");
  count.classList.toggle("under-run", syllables > 0 && remaining > 0);
  count.classList.toggle("balanced", syllables > 0 && remaining === 0);
  count.textContent = `${syllables} / ${steps.length} SYLLABLES${syllables > 0 && remaining > 0 ? ` · UNDER ${remaining}` : ""}`;
}

function resizeGrid(count) {
  state.stepsPerBar = count;
  state.sections.forEach((entry) => {
    entry.lines.forEach((item) => {
      item.steps = Array.from({ length: count * item.barCount }, (_, index) => makeStep(item.steps[index]));
    });
  });
  persistSoon();
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
const escapeAttribute = escapeHtml;

function showToast(message, isError = false) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.toggle("error", isError);
  toast.classList.add("visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => toast.classList.remove("visible"), 2600);
}

function syncPlayhead() {
  playheadFrame = null;
  const event = pendingPlayheadEvent;
  pendingPlayheadEvent = null;
  if (!event) return;
  const previousLineId = activeLineId;
  activeLineId = event.lineId;
  state.currentLineIndex = event.lineIndex;
  state.currentStepIndex = event.stepIndex;
  if (state.playMode === "full" && state.selectedLineId !== event.lineId) {
    state.selectedLineId = event.lineId;
    state.currentSection = event.sectionIndex;
    $("#section-select").value = String(event.sectionIndex);
    $("#editor-heading").textContent = `${section().name} · Line ${line().lineIndex + 1}`;
    $$(".rhyme-chip").forEach((chip) => chip.classList.toggle("selected", chip.dataset.rhyme === line().rhymeTag));
    $("#rhyme-assignment").textContent = line().rhymeTag ? `Line ending · ${line().rhymeTag}` : "No group";
    renderGrid();
    $$(".arrangement-line").forEach((row) => {
      const selected = row.dataset.lineId === event.lineId;
      row.classList.toggle("selected", selected);
      row.querySelector(".line-summary").setAttribute("aria-pressed", String(selected));
    });
  }
  updateNotePicker();
  if (previousLineId !== activeLineId) {
    $$(".arrangement-line").forEach((row) => row.classList.toggle("is-playing", row.dataset.lineId === activeLineId));
    const activeRow = $(`.arrangement-line[data-line-id="${CSS.escape(activeLineId)}"]`);
    if (activeRow) activeRow.scrollIntoView({ block: "nearest", behavior: "auto" });
  }
  syncPlayheadCell();
  const displayStep = event.kind === "pickup" ? `P${Math.abs(event.stepIndex)}` : stepLabel(event.stepIndex);
  $("#playhead-readout").textContent = displayStep;
  const position = timelinePosition(event);
  updateTimeline(position.step);
  if (state.playMode === "full") {
    const currentEntry = lineOrder()[event.lineIndex];
    if (currentEntry) currentEntry.line.id === activeLineId && $(`.arrangement-line[data-line-id="${CSS.escape(activeLineId)}"]`)?.classList.add("selected");
  }
  startPlayheadMotion(event);
}

function syncPlayheadCell() {
  $$(".step-cell").forEach((cell) => {
    const matches = cell.dataset.kind === (state.currentStepIndex < 0 ? "pickup" : "main")
      && Number(cell.dataset.index) === state.currentStepIndex
      && (activeLineId === state.selectedLineId || !audio.running);
    cell.classList.toggle("playing", Boolean(matches && audio.running));
    cell.classList.toggle("active-step", Boolean(matches));
  });
}

function clearPlayhead() {
  if (playheadFrame !== null) window.cancelAnimationFrame(playheadFrame);
  playheadFrame = null;
  cancelPlayheadMotion(true);
  pendingPlayheadEvent = null;
  $$(".step-cell").forEach((cell) => cell.classList.remove("playing", "active-step"));
  $$(".arrangement-line").forEach((row) => row.classList.remove("is-playing"));
  activeLineId = null;
  $("#playhead-readout").textContent = "—";
}

async function togglePlayback() {
  if (audio.running) {
    await audio.stop();
    $("#play-button").classList.remove("is-playing");
    clearPlayhead();
    return;
  }
  try {
    const config = audioConfig();
    const usingSingleLine = state.playMode === "single";
    let startIndex;
    if (usingSingleLine) {
      startIndex = config.singleEvents.findIndex((event) => event.lineId === state.selectedLineId
        && event.stepIndex === state.currentStepIndex
        && event.kind === (state.currentStepIndex < 0 ? "pickup" : "main"));
      if (startIndex < 0) startIndex = config.singleLoopStart;
      if (!hasExplicitSeek && state.currentStepIndex === 0 && line().pickupSteps.length) {
        startIndex = config.singleEvents.findIndex((event) => event.kind === "pickup");
      }
      await audio.start({ ...config, events: config.singleEvents, loopStart: config.singleLoopStart, loopPeriod: config.singleLoopPeriod }, startIndex);
    } else {
      startIndex = config.events.findIndex((event) => event.lineId === state.selectedLineId
        && event.stepIndex === state.currentStepIndex
        && event.kind === (state.currentStepIndex < 0 ? "pickup" : "main"));
      if (startIndex < 0) startIndex = 0;
      if (!hasExplicitSeek && state.currentStepIndex === 0 && line().pickupSteps.length) {
        const pickupStart = config.events.findIndex((event) => event.lineId === state.selectedLineId && event.kind === "pickup");
        if (pickupStart >= 0) startIndex = pickupStart;
      }
      await audio.start(playbackConfig(config), startIndex);
    }
    hasExplicitSeek = false;
    $("#play-button").classList.add("is-playing");
  } catch (error) {
    showToast(error.message || "Could not start audio playback.", true);
  }
}

async function stopPlayback(reset = true) {
  await audio.stop();
  $("#play-button").classList.remove("is-playing");
  clearPlayhead();
  if (reset) {
    if (state.playMode === "full") {
      const first = lineOrder()[0];
      selectLine(first.line.id, false);
    }
    state.currentStepIndex = 0;
    hasExplicitSeek = false;
    updateTimeline(timelinePosition().step);
    syncPlayheadCell();
    if (state.playMode === "full") renderControls();
  }
}

function changeTempo(value) {
  state.bpm = Math.min(240, Math.max(40, Math.round(Number(value) || 96)));
  $("#bpm-input").value = state.bpm;
  $("#bpm-slider").value = state.bpm;
  persistSoon();
}

let hasExplicitSeek = false;
function focusCell(index, kind = "main") {
  let nextIndex = index;
  let nextKind = kind;
  const pickups = line().pickupSteps.length;
  if (nextKind === "pickup" && nextIndex >= 0) {
    nextKind = "main";
  } else if (nextKind === "main" && nextIndex < 0 && pickups) {
    nextKind = "pickup";
    nextIndex = Math.max(-pickups, nextIndex);
  } else if (nextKind === "pickup") {
    nextIndex = Math.max(-pickups, Math.min(-1, nextIndex));
  } else if (nextKind === "main") {
    nextIndex = normalizedStepIndex(nextIndex);
  }
  const input = $(`.cell-input[data-kind="${nextKind}"][data-index="${nextIndex}"]`);
  state.currentStepIndex = nextIndex;
  updateNotePicker();
  if (input) {
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    hasExplicitSeek = true;
    syncPlayheadCell();
  }
}

function adjustActiveNote(step, amount) {
  if (!step) return;
  step.midiNote = Math.max(MIN_MIDI_NOTE, Math.min(MAX_MIDI_NOTE, step.midiNote + amount));
  const cell = $(`.step-cell[data-kind="${state.currentStepIndex < 0 ? "pickup" : "main"}"][data-index="${state.currentStepIndex}"]`);
  const button = cell?.querySelector(".note-button");
  if (button) {
    button.textContent = midiNoteName(step.midiNote);
    button.setAttribute("aria-label", `Note ${midiNoteName(step.midiNote)} on ${cell.dataset.kind === "pickup" ? `pickup step ${Math.abs(state.currentStepIndex)}` : `step ${state.currentStepIndex + 1}`}; use up and down arrows to change`);
  }
  updateNotePicker();
  persistSoon();
}

function changeActiveDuration(amount, cell) {
  const index = Number(cell.dataset.index);
  const kind = cell.dataset.kind;
  const step = getStepForPosition(line(), index, kind);
  if (!step || !setStepDuration(line(), index, kind, step.durationSteps + amount)) return;
  const focused = document.activeElement;
  const selector = focused?.classList.contains("cell-input")
    ? `.cell-input[data-kind="${kind}"][data-index="${index}"]`
    : focused?.classList.contains("note-button")
      ? `.note-button[data-kind="${kind}"][data-index="${index}"]`
      : focused?.classList.contains("sustain-control")
        ? `.sustain-control[data-kind="${kind}"][data-index="${index}"]`
        : "";
  const caret = focused?.classList.contains("cell-input") ? focused.selectionStart : null;
  renderGrid();
  updateNotePicker();
  if (selector) {
    const replacement = $(selector);
    replacement?.focus();
    if (replacement?.classList.contains("cell-input") && caret !== null) {
      replacement.setSelectionRange(caret, caret);
    }
  }
  persistSoon();
}

function mapLine(line) {
  const trimmed = line.trim();
  if (!trimmed) return;
  const delimiters = [...new Set([state.delimiter, ",", "/", "|"].filter(Boolean))];
  const separatorPattern = new RegExp(delimiters.map((delimiter) => delimiter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"));
  const explicitSeparator = separatorPattern.test(trimmed);
  let syllables;
  if (explicitSeparator) {
    syllables = trimmed.split(new RegExp(`(?:${delimiters.map((delimiter) => delimiter.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})+`)).map((part) => part.trim()).filter(Boolean);
  } else {
    const words = trimmed.split(/[\s-]+/).filter(Boolean);
    syllables = state.autoSplit ? words.flatMap(splitSyllables) : words;
  }
  const targetLine = selectedEntry().line;
  const pickupCount = targetLine.pickupSteps.length;
  if (syllables.length > targetLine.steps.length + pickupCount) {
    showToast(`Line has ${syllables.length} syllables; only the first ${targetLine.steps.length + pickupCount} fit this line.`, true);
    syllables = syllables.slice(0, targetLine.steps.length + pickupCount);
  }
  const mapped = syllables.map((_, index) => index < pickupCount
    ? { ...targetLine.pickupSteps[index], text: syllables[index], on: true, breath: false }
    : { ...targetLine.steps[index - pickupCount], text: syllables[index], on: true, breath: false });
  targetLine.pickupSteps = targetLine.pickupSteps.map((step, index) => mapped[index] || { ...step, text: "" });
  targetLine.steps = targetLine.steps.map((step, index) => mapped[index + pickupCount] || { ...step, text: "" });
  renderGrid();
  persistSoon();
  if (syllables.length < pickupCount) focusCell(syllables.length - pickupCount, "pickup");
  else focusCell(Math.min(syllables.length - pickupCount, targetLine.steps.length - 1));
  if (syllables.length) showToast(`${syllables.length} syllables mapped to the grid.`);
}

function splitSyllables(word) {
  if (word.length < 5 || !/[aeiouy]/i.test(word)) return [word];
  const clean = word.replace(/[^a-z]/gi, "");
  const groups = [...clean.matchAll(/[aeiouy]+/gi)].map((match) => ({ start: match.index, end: match.index + match[0].length }));
  const vowelGroupCount = groups.length;
  let count = vowelGroupCount;
  if (/[aeiou]e$/i.test(clean) && count > 1 && !/(le|ye)$/i.test(clean)) count -= 1;
  if (/(ed|es)$/i.test(clean) && count > 1 && !/(ted|ded|ses|zes|ches|shes|(?:s|x|z|ch|sh)es)$/i.test(clean)) count -= 1;
  count = Math.max(1, count);
  if (count === 1) return [word];
  const chunks = [];
  let start = 0;
  for (let syllable = 0; syllable < count - 1; syllable += 1) {
    const groupIndex = Math.min(vowelGroupCount - 2, Math.floor((syllable + 1) * vowelGroupCount / count) - 1);
    const currentEnd = groups[groupIndex].end;
    const nextStart = groups[groupIndex + 1].start;
    const consonantRun = nextStart - currentEnd;
    const boundary = currentEnd + Math.max(0, consonantRun - 1);
    if (boundary <= start || boundary >= clean.length) return [word];
    chunks.push(clean.slice(start, boundary));
    start = boundary;
  }
  chunks.push(clean.slice(start));
  if (chunks.some((part) => !part)) return [word];
  const cased = chunks.map((part) => part.toLowerCase());
  if (word === word.toUpperCase()) return cased.map((part) => part.toUpperCase());
  if (word[0] === word[0].toUpperCase()) cased[0] = cased[0][0].toUpperCase() + cased[0].slice(1);
  return cased;
}

function cleanLyrics() {
  return state.sections.map((entry) => {
    const lines = entry.lines.map((item, index) => {
      const lyric = [...item.pickupSteps, ...item.steps].map((step) => step.text.trim()).filter(Boolean).join(" ");
      return lyric ? `  ${index + 1}${item.rhymeTag ? ` [${item.rhymeTag}]` : ""}  ${lyric}` : "";
    }).filter(Boolean);
    return lines.length ? `${entry.name}\n${lines.join("\n")}` : "";
  }).filter(Boolean).join("\n\n");
}

function downloadText(text, filename, type = "text/plain;charset=utf-8") {
  downloadBlob(new Blob([text], { type }), filename);
}

function populatePresets() {
  $("#preset-select").innerHTML = `<option value="">Choose a pattern…</option>${BUILT_IN_PRESETS.map((preset, index) => `<option value="builtin:${index}">${escapeHtml(preset.name)}</option>`).join("")}`;
  try {
    const saved = JSON.parse(localStorage.getItem("vocalgrid.presets.v1") || "[]");
    saved.slice(0, 20).forEach((preset, index) => {
      if (preset && typeof preset.name === "string" && Array.isArray(preset.steps)) {
        $("#preset-select").insertAdjacentHTML("beforeend", `<option value="saved:${index}">${escapeHtml(preset.name)} · saved</option>`);
      }
    });
  } catch (error) {
    console.warn("Could not load saved presets.", error);
  }
}

async function loadCloudPresets() {
  if (!currentUser) return;
  try {
    const result = await apiRequest("presets.php", { method: "GET", headers: {} });
    result.presets?.filter((preset) => !preset.is_builtin).forEach((preset) => {
      cloudPresets.set(String(preset.id), { ...preset.pattern, name: preset.name });
      $("#preset-select").insertAdjacentHTML("beforeend", `<option value="cloud:${escapeAttribute(preset.id)}">${escapeHtml(preset.name)} · cloud</option>`);
    });
  } catch (error) {
    showToast(`Could not load cloud presets: ${error.message}`, true);
  }
}

function applyPreset() {
  const value = $("#preset-select").value;
  if (!value) return;
  let preset;
  if (value.startsWith("builtin:")) preset = BUILT_IN_PRESETS[Number(value.split(":")[1])];
  else if (value.startsWith("cloud:")) preset = cloudPresets.get(value.slice("cloud:".length));
  else {
    try { preset = JSON.parse(localStorage.getItem("vocalgrid.presets.v1") || "[]")[Number(value.split(":")[1])]; }
    catch (error) { console.error("Could not load the selected preset.", error); }
  }
  if (!preset) return showToast("That preset could not be loaded.", true);
  if (preset.signature === "custom") {
    state.signature = "custom";
    state.numerator = Number(preset.numerator) || state.numerator;
    state.denominator = Number(preset.denominator) || state.denominator;
  }
  if (preset.signature && preset.signature !== state.signature && preset.signature !== "custom") {
    state.signature = preset.signature;
    $("#time-signature").value = preset.signature;
  }
  const nextCount = Number(preset.resolution || preset.steps?.length || state.stepsPerBar);
  state.stepsPerBar = nextCount;
  state.sections.forEach((entry) => entry.lines.forEach((item) => {
    item.steps = Array.from({ length: nextCount * item.barCount }, (_, index) => makeStep(item.steps[index]));
  }));
  const target = line().steps;
  if (preset.steps) {
    preset.steps.slice(0, target.length).forEach((step, index) => { target[index] = makeStep(step); });
  } else {
    target.forEach((step, index) => {
      const hitIndex = preset.hits.indexOf(index);
      step.on = hitIndex !== -1;
      const legacyPitch = hitIndex === -1 ? 1 : (preset.pitches[hitIndex] ?? 1);
      step.midiNote = LEGACY_PITCH_NOTES[legacyPitch] ?? 60;
    });
  }
  renderControls();
  persistSoon();
  showToast(`Loaded ${preset.name}.`);
}

function promptForName(title, description, label, initial = "") {
  const dialog = $("#name-dialog");
  const input = $("#name-dialog-input");
  $("#name-dialog-title").textContent = title;
  $("#name-dialog-description").textContent = description;
  $("#name-dialog-label").firstChild.textContent = label;
  input.value = initial;
  return new Promise((resolve) => {
    const form = $("#name-form");
    const cancelButton = $("#name-dialog-cancel");
    const submitHandler = (event) => {
      event.preventDefault();
      if (input.reportValidity()) dialog.close("save");
    };
    const cancelHandler = () => dialog.close("cancel");
    dialog.addEventListener("close", () => {
      form.removeEventListener("submit", submitHandler);
      cancelButton.removeEventListener("click", cancelHandler);
      resolve(dialog.returnValue === "save" ? input.value.trim() : null);
    }, { once: true });
    form.addEventListener("submit", submitHandler);
    cancelButton.addEventListener("click", cancelHandler);
    dialog.showModal();
    input.focus();
    input.select();
  });
}

async function savePreset() {
  const name = await promptForName("Save rhythm preset.", "Keep this pattern ready for another session.", "PRESET NAME", "Untitled rhythm");
  if (!name) return;
  try {
    const presets = JSON.parse(localStorage.getItem("vocalgrid.presets.v1") || "[]");
    const pattern = { signature: state.signature, numerator: state.numerator, denominator: state.denominator, resolution: state.stepsPerBar, steps: line().steps.map((step) => ({ ...step, text: "" })) };
    presets.unshift({ name: name.slice(0, 48), ...pattern });
    localStorage.setItem("vocalgrid.presets.v1", JSON.stringify(presets.slice(0, 20)));
    populatePresets();
    if (currentUser) {
      apiRequest("presets.php", { method: "POST", body: JSON.stringify({ name: name.slice(0, 100), pattern }) })
        .then((result) => {
          cloudPresets.set(String(result.id), { ...pattern, name });
          $("#preset-select").insertAdjacentHTML("beforeend", `<option value="cloud:${escapeAttribute(result.id)}">${escapeHtml(name)} · cloud</option>`);
          showToast("Preset saved in this browser and cloud.");
        })
        .catch((error) => showToast(`Saved locally; cloud save failed: ${error.message}`, true));
    } else {
      showToast("Preset saved in this browser.");
    }
  } catch (error) {
    console.error("Could not save the rhythm preset.", error);
    showToast("Could not save this preset in browser storage.", true);
  }
}

async function apiRequest(path, options = {}) {
  const response = await fetch(`api/${path}`, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", ...(options.headers || {}) },
    ...options,
  });
  let body;
  try { body = await response.json(); }
  catch { throw new Error("The server returned an invalid response."); }
  if (!response.ok || body.error) throw new Error(body.error || `Request failed (${response.status}).`);
  return body;
}

async function checkSession() {
  try {
    const result = await apiRequest("auth.php", { method: "GET", headers: {} });
    currentUser = result.user || null;
    updateAccountButton();
  } catch (error) {
    currentUser = null;
  }
}

function updateAccountButton() {
  $("#account-button").innerHTML = currentUser ? `${escapeHtml(currentUser.name || currentUser.email)} <span aria-hidden="true">↗</span>` : 'Guest mode <span aria-hidden="true">↗</span>';
}

function openAccount() {
  const content = $("#account-content");
  if (currentUser) renderCloudLibrary(content);
  else renderAuthForm(content, "login");
  $("#account-dialog").showModal();
}

function renderAuthForm(content, mode) {
  const register = mode === "register";
  content.innerHTML = `<span class="section-kicker">VOCALGRID ACCOUNT</span><h2>${register ? "Make it yours." : "Welcome back."}</h2><p>${register ? "Create an account to save your sessions and custom rhythms." : "Sign in to sync your writing between sessions."} Guest mode will keep working on this device.</p>
    <form class="auth-form" id="auth-form">
      ${register ? '<label>NAME<input name="name" required maxlength="80" autocomplete="name"></label>' : ""}
      <label>EMAIL<input name="email" type="email" required maxlength="190" autocomplete="email"></label>
      <label>PASSWORD<input name="password" type="password" required minlength="8" maxlength="128" autocomplete="${register ? "new-password" : "current-password"}"></label>
      <button class="button button-accent" type="submit">${register ? "CREATE ACCOUNT" : "SIGN IN"} <span>↗</span></button>
    </form><div class="dialog-switch">${register ? "Already have an account?" : "New to VocalGrid?"}<button type="button" id="auth-switch">${register ? "Sign in" : "Create account"}</button></div>`;
  $("#auth-switch").addEventListener("click", () => renderAuthForm(content, register ? "login" : "register"));
  $("#auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    try {
      const result = await apiRequest("auth.php", { method: "POST", body: JSON.stringify({ action: register ? "register" : "login", name: formData.get("name"), email: formData.get("email"), password: formData.get("password") }) });
      currentUser = result.user;
      updateAccountButton();
      $("#account-dialog").close();
      showToast(register ? "Account created." : "Signed in.");
    } catch (error) { showToast(error.message, true); }
  });
}

async function renderCloudLibrary(content) {
  content.innerHTML = `<span class="section-kicker">CLOUD LIBRARY</span><h2>Your sessions.</h2><p>Saved projects linked to ${escapeHtml(currentUser.email)}.</p><div class="cloud-list" id="cloud-list"><span class="muted-copy">Loading projects…</span></div><div class="dialog-switch"><button type="button" id="cloud-signout">Sign out</button></div>`;
  $("#cloud-signout").addEventListener("click", async () => {
    try {
      await apiRequest("auth.php", { method: "POST", body: JSON.stringify({ action: "logout" }) });
      currentUser = null;
      updateAccountButton();
      $("#account-dialog").close();
      showToast("Signed out. Your local session remains saved.");
    } catch (error) { showToast(error.message, true); }
  });
  try {
    const result = await apiRequest("load_song.php", { method: "GET", headers: {} });
    const list = $("#cloud-list");
    if (!result.songs?.length) { list.innerHTML = '<span class="muted-copy">No cloud sessions yet. Use “Save to cloud” to start one.</span>'; return; }
    list.innerHTML = result.songs.map((song) => `<div class="cloud-song-row"><button class="cloud-song" type="button" data-song-id="${escapeAttribute(song.id)}"><span>${escapeHtml(song.title)}</span><small>${escapeHtml(song.updated_at || "")}</small></button><button class="cloud-delete" type="button" data-delete-id="${escapeAttribute(song.id)}" aria-label="Delete ${escapeAttribute(song.title)}" title="Delete project">×</button></div>`).join("");
    $$(".cloud-song", list).forEach((button) => button.addEventListener("click", async () => {
      try {
        const loaded = await apiRequest(`load_song.php?id=${encodeURIComponent(button.dataset.songId)}`, { method: "GET", headers: {} });
        const cloudData = loaded.song?.data;
        if (!cloudData) throw new Error("This project has no session data.");
        Object.assign(state, normalizeState(cloudData));
        renderControls();
        persistSoon();
        $("#account-dialog").close();
        showToast(`Loaded ${loaded.song.title}.`);
      } catch (error) { showToast(error.message, true); }
    }));
    $$(".cloud-delete", list).forEach((button) => button.addEventListener("click", async () => {
      if (!window.confirm("Delete this cloud project? This cannot be undone.")) return;
      try {
        await apiRequest("delete_song.php", { method: "POST", body: JSON.stringify({ id: Number(button.dataset.deleteId) }) });
        button.closest(".cloud-song-row").remove();
        showToast("Cloud project deleted.");
      } catch (error) { showToast(error.message, true); }
    }));
  } catch (error) {
    $("#cloud-list").innerHTML = `<span class="muted-copy">${escapeHtml(error.message)}</span>`;
  }
}

async function saveToCloud() {
  if (!currentUser) { openAccount(); showToast("Sign in to save this session to the cloud."); return; }
  const title = await promptForName("Save to your library.", "This snapshot will be available from any signed-in session.", "SESSION NAME", "Untitled session");
  if (!title) return;
  try {
    await apiRequest("save_song.php", { method: "POST", body: JSON.stringify({ title: title.slice(0, 160), data: state }) });
    showToast("Session saved to your cloud library.");
  } catch (error) { showToast(error.message, true); }
}

function playbackConfig(config) {
  if (state.playMode === "single") {
    return {
      ...config,
      events: config.singleEvents,
      loopStart: config.singleLoopStart,
      loopPeriod: config.singleLoopPeriod,
    };
  }
  return {
    ...config,
    endOffset: config.totalSteps * config.secondsPerStep - config.timelineOrigin,
  };
}

function seekTo(lineId, stepIndex, kind = "main") {
  cancelPlayheadMotion(true);
  selectLine(lineId);
  state.currentStepIndex = stepIndex;
  hasExplicitSeek = true;
  activeLineId = lineId;
  syncPlayheadCell();
  $("#playhead-readout").textContent = kind === "pickup" ? `P${Math.abs(stepIndex)}` : stepLabel(stepIndex);
  updateTimeline(timelinePosition().step);
  if (audio.running) {
    const config = playbackConfig(audioConfig());
    const eventIndex = config.events.findIndex((event) => event.lineId === lineId
      && event.kind === kind && event.stepIndex === stepIndex);
    if (eventIndex < 0) {
      showToast("That step is not available in the current playback mode.", true);
      return;
    }
    audio.seek(config, eventIndex);
  }
  persistSoon();
}

function seekTimeline(fraction) {
  const entries = lineOrder();
  const totalSteps = entries.reduce((sum, entry) => sum + entry.line.barCount * state.stepsPerBar, 0);
  let target = Math.max(0, Math.min(0.999999, fraction)) * totalSteps;
  for (const entry of entries) {
    const lineSteps = entry.line.barCount * state.stepsPerBar;
    if (target < lineSteps) {
      seekTo(entry.line.id, Math.floor(target), "main");
      return;
    }
    target -= lineSteps;
  }
}

function reindexLines(sectionEntry) {
  sectionEntry.lines.forEach((item, index) => { item.lineIndex = index; });
}

function handleArrangementAction(action, lineId, sectionIndex) {
  if (action === "add") {
    const targetSection = state.sections[sectionIndex];
    if (!targetSection) return;
    const newLine = makeLine(state.stepsPerBar);
    targetSection.lines.push(newLine);
    reindexLines(targetSection);
    selectLine(newLine.id);
  } else {
    const entry = lineOrder().find((item) => item.line.id === lineId);
    if (!entry) return;
    const targetSection = state.sections[entry.sectionIndex];
    const index = targetSection.lines.findIndex((item) => item.id === lineId);
    const item = targetSection.lines[index];
    if (action === "select-line") {
      selectLine(lineId);
    } else if (action === "play-line") {
      state.playMode = "single";
      seekTo(lineId, 0);
      hasExplicitSeek = false;
      if (!audio.running) togglePlayback();
    } else if (action === "loop") {
      const alreadyLooping = state.selectedLineId === lineId && state.playMode === "single";
      if (!alreadyLooping) selectLine(lineId);
      state.playMode = alreadyLooping ? "full" : "single";
      renderControls();
      persistSoon();
      if (audio.running) {
        stopPlayback(false).then(togglePlayback);
      }
    } else if (action === "duplicate") {
      const copy = JSON.parse(JSON.stringify(item));
      copy.id = crypto.randomUUID();
      targetSection.lines.splice(index + 1, 0, copy);
      reindexLines(targetSection);
      selectLine(copy.id);
    } else if (action === "up" || action === "down") {
      const next = index + (action === "up" ? -1 : 1);
      if (next < 0 || next >= targetSection.lines.length) return;
      [targetSection.lines[index], targetSection.lines[next]] = [targetSection.lines[next], targetSection.lines[index]];
      reindexLines(targetSection);
      state.currentLineIndex = lineOrder().findIndex((value) => value.line.id === state.selectedLineId);
      renderControls();
    } else if (action === "delete") {
      if (targetSection.lines.length === 1) return;
      targetSection.lines.splice(index, 1);
      reindexLines(targetSection);
      if (state.selectedLineId === lineId) selectLine(targetSection.lines[Math.min(index, targetSection.lines.length - 1)].id);
      else renderControls();
    }
  }
  renderControls();
  persistSoon();
}

function switchPlaybackMode(mode) {
  if (!["single", "full"].includes(mode) || state.playMode === mode) return;
  const wasRunning = audio.running;
  if (wasRunning) {
    const currentEntry = lineOrder()[state.currentLineIndex];
    if (currentEntry) selectLine(currentEntry.line.id, false);
  }
  state.playMode = mode;
  renderControls();
  persistSoon();
  if (wasRunning) stopPlayback(false).then(togglePlayback);
}

function bindEvents() {
  $("#theme-toggle").addEventListener("click", () => {
    applyTheme(document.documentElement.dataset.theme === "dark" ? "light" : "dark", true);
  });
  $("#play-button").addEventListener("click", togglePlayback);
  $("#stop-button").addEventListener("click", () => stopPlayback(true));
  $$("[data-play-mode]").forEach((button) => button.addEventListener("click", () => switchPlaybackMode(button.dataset.playMode)));
  $("#song-timeline").addEventListener("click", (event) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    seekTimeline((event.clientX - bounds.left) / bounds.width);
  });
  $("#song-timeline").addEventListener("keydown", (event) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const total = lineOrder().reduce((sum, entry) => sum + entry.line.barCount * state.stepsPerBar, 0);
    if (event.key === "Home") seekTimeline(0);
    else if (event.key === "End") seekTimeline(1);
    else seekTimeline((timelinePosition().step + (event.key === "ArrowRight" ? 1 : -1)) / Math.max(1, total));
  });
  $("#song-arrangement").addEventListener("click", (event) => {
    const actionButton = event.target.closest("[data-action]");
    if (actionButton) {
      handleArrangementAction(actionButton.dataset.action, actionButton.dataset.lineId, Number(actionButton.dataset.sectionIndex));
      return;
    }
    const row = event.target.closest(".arrangement-line");
    if (row) selectLine(row.dataset.lineId);
  });
  $("#bpm-input").addEventListener("change", (event) => changeTempo(event.target.value));
  $("#bpm-slider").addEventListener("input", (event) => changeTempo(event.target.value));
  $("#tap-button").addEventListener("click", () => {
    const now = performance.now();
    tapTimes = [...tapTimes.filter((time) => now - time < 2500), now].slice(-5);
    if (tapTimes.length >= 2) {
      const intervals = tapTimes.slice(1).map((time, index) => time - tapTimes[index]).sort((a, b) => a - b);
      changeTempo(60000 / intervals[Math.floor(intervals.length / 2)]);
    }
  });
  $("#time-signature").addEventListener("change", (event) => {
    state.signature = event.target.value;
    renderControls();
    persistSoon();
  });
  $("#steps-select").addEventListener("change", (event) => {
    resizeGrid(Number(event.target.value));
    renderControls();
  });
  $("#custom-numerator").addEventListener("change", (event) => {
    state.numerator = Math.min(16, Math.max(1, Number(event.target.value) || 4));
    renderControls(); persistSoon();
  });
  $("#custom-denominator").addEventListener("change", (event) => {
    state.denominator = Number(event.target.value);
    renderControls(); persistSoon();
  });
  $("#metronome-toggle").addEventListener("click", (event) => {
    state.metronome = !state.metronome;
    event.currentTarget.setAttribute("aria-pressed", String(state.metronome));
    persistSoon();
  });
  $("#swing-slider").addEventListener("input", (event) => {
    state.swing = Number(event.target.value);
    $("#swing-value").textContent = `${state.swing}%`;
    persistSoon();
  });
  $("#section-select").addEventListener("change", (event) => {
    state.currentSection = Number(event.target.value);
    selectLine(section().lines[0].id);
    renderControls(); persistSoon();
  });
  $("#add-section").addEventListener("click", () => {
    const nextName = SECTION_NAMES.find((name) => !state.sections.some((entry) => entry.name === name)) || `Section ${state.sections.length + 1}`;
    state.sections.push(makeDefaultSection(nextName, state.stepsPerBar));
    state.currentSection = state.sections.length - 1;
    state.selectedLineId = section().lines[0].id;
    renderControls(); persistSoon();
  });
  $("#duplicate-section").addEventListener("click", () => {
    const copy = JSON.parse(JSON.stringify(section()));
    copy.id = crypto.randomUUID();
    copy.name = `${copy.name} copy`;
    copy.lines.forEach((item, index) => {
      item.id = crypto.randomUUID();
      item.lineIndex = index;
    });
    state.sections.splice(state.currentSection + 1, 0, copy);
    state.currentSection += 1;
    state.selectedLineId = copy.lines[0].id;
    renderControls(); persistSoon();
  });
  $("#move-section").addEventListener("click", () => {
    if (state.sections.length < 2) return;
    const from = state.currentSection;
    const to = (from + 1) % state.sections.length;
    [state.sections[from], state.sections[to]] = [state.sections[to], state.sections[from]];
    state.currentSection = to;
    state.selectedLineId = section().lines[0].id;
    renderControls(); persistSoon();
  });
  $$(".view-tab").forEach((tab) => tab.addEventListener("click", () => {
    state.view = tab.dataset.view;
    renderControls(); persistSoon();
  }));
  $("#step-grid").addEventListener("input", (event) => {
    const input = event.target.closest(".cell-input");
    if (!input) return;
    const index = Number(input.dataset.index);
    const pickup = input.dataset.kind === "pickup";
    const step = pickup ? line().pickupSteps[index + line().pickupSteps.length] : line().steps[index];
    const delimiter = state.delimiter;
    if (delimiter && input.value.endsWith(delimiter)) {
      step.text = input.value.slice(0, -delimiter.length).trim();
      input.value = step.text;
      activateTypedStep(step, input);
      persistSoon();
      focusCell(index + 1, pickup && index < -1 ? "pickup" : "main");
      return;
    }
    step.text = input.value;
    activateTypedStep(step, input);
    persistSoon();
  });
  $("#step-grid").addEventListener("focusin", (event) => {
    const cell = event.target.closest(".step-cell");
    if (!cell) return;
    state.currentStepIndex = Number(cell.dataset.index);
    updateNotePicker();
    syncPlayheadCell();
  });
  $("#step-grid").addEventListener("keydown", (event) => {
    const input = event.target.closest(".cell-input");
    const noteButton = event.target.closest(".note-button");
    const cell = event.target.closest(".step-cell");
    if (!cell) return;
    const index = Number(cell.dataset.index);
    const pickup = cell.dataset.kind === "pickup";
    const step = getStepForPosition(line(), index, cell.dataset.kind);
    if (event.shiftKey && ["ArrowRight", "ArrowLeft"].includes(event.key)) {
      event.preventDefault();
      changeActiveDuration(event.key === "ArrowRight" ? 1 : -1, cell);
      return;
    }
    if (noteButton && ["ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      state.currentStepIndex = index;
      adjustActiveNote(step, event.key === "ArrowUp" ? 1 : -1);
      return;
    }
    if (noteButton && event.key === "Enter") {
      event.preventDefault();
      $("#active-note-select").focus();
      return;
    }
    if (!input) return;
    const delta = ["ArrowLeft", "ArrowUp"].includes(event.key) ? -1 : 1;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      event.preventDefault();
      const next = index + delta;
      focusCell(next, pickup && next < 0 ? "pickup" : "main");
    }
    if (event.key === "Tab") {
      event.preventDefault();
      const next = index + (event.shiftKey ? -1 : 1);
      focusCell(next, pickup && next < 0 ? "pickup" : "main");
    }
  });
  $("#step-grid").addEventListener("click", (event) => {
    const cell = event.target.closest(".step-cell");
    if (!cell) return;
    const index = Number(cell.dataset.index);
    const pickup = cell.dataset.kind === "pickup";
    if (event.target.closest(".step-seek, .step-index")) {
      seekTo(state.selectedLineId, index, pickup ? "pickup" : "main");
      return;
    }
    state.currentStepIndex = index;
    updateNotePicker();
    syncPlayheadCell();
    const step = pickup ? line().pickupSteps[index + line().pickupSteps.length] : line().steps[index];
    if (event.target.closest(".step-toggle")) {
      step.on = !step.on; step.breath = false;
      cell.querySelector(".step-toggle").classList.toggle("on", step.on);
      cell.querySelector(".step-toggle").setAttribute("aria-pressed", String(step.on));
      cell.querySelector(".step-index span:last-child").textContent = step.on ? "●" : "";
      updateStepCount(); persistSoon();
    } else if (event.target.closest(".note-button")) {
      updateNotePicker();
    } else if (event.target.closest(".sustain-control")) {
      changeActiveDuration(1, cell);
    } else if (event.target.closest(".breath-control")) {
      step.breath = !step.breath; step.on = false;
      renderGrid(); persistSoon();
    }
  });
  $("#active-note-select").addEventListener("change", (event) => {
    const step = getStepForPosition(line(), state.currentStepIndex);
    const note = Number(event.target.value);
    if (!step || !Number.isInteger(note) || note < MIN_MIDI_NOTE || note > MAX_MIDI_NOTE) return;
    step.midiNote = note;
    renderGrid();
    persistSoon();
  });
  $("#quick-line-form").addEventListener("submit", (event) => {
    event.preventDefault(); mapLine($("#quick-line").value); $("#quick-line").value = "";
  });
  $("#auto-split").addEventListener("change", (event) => { state.autoSplit = event.target.checked; persistSoon(); });
  $("#delimiter-input").addEventListener("input", (event) => {
    state.delimiter = event.target.value || ",";
    if (!event.target.value) event.target.value = state.delimiter;
    persistSoon();
  });
  $("#pickup-toggle").addEventListener("click", () => {
    const item = line();
    item.pickupSteps = item.pickupSteps.length ? [] : [makeStep()];
    if (!item.pickupSteps.length && state.currentStepIndex < 0) state.currentStepIndex = 0;
    renderControls(); persistSoon();
  });
  $("#pickup-length").addEventListener("change", (event) => {
    const item = line();
    const count = Number(event.target.value);
    item.pickupSteps = Array.from({ length: count }, (_, index) => makeStep(item.pickupSteps[index]));
    if (state.currentStepIndex < -count) state.currentStepIndex = -count;
    renderControls(); persistSoon();
  });
  $("#clear-line").addEventListener("click", () => {
    [...line().pickupSteps, ...line().steps].forEach((step) => { step.text = ""; });
    renderGrid(); persistSoon(); showToast("Lyrics cleared from this section.");
  });
  $("#export-text").addEventListener("click", () => {
    const text = cleanLyrics();
    if (!text) return showToast("There are no lyrics to export yet.", true);
    downloadText(text, "vocalgrid-lyrics.txt");
  });
  $("#export-midi").addEventListener("click", () => {
    const { numerator, denominator } = meter();
    const lines = state.sections.flatMap((entry) => entry.lines);
    downloadBlob(createMidi({ lines, stepsPerBar: state.stepsPerBar, bpm: state.bpm, numerator, denominator, swing: state.swing }), "vocalgrid-song.mid");
    showToast("Full-song MIDI exported.");
  });
  $("#import-json").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;
    try {
      if (file.size > 1024 * 1024) throw new Error("Choose a JSON file smaller than 1 MB.");
      const imported = normalizeState(JSON.parse(await file.text()));
      Object.assign(state, imported);
      renderControls(); persistSoon(); showToast("Session imported.");
    } catch (error) { showToast(error.message || "Could not import that session.", true); }
    event.target.value = "";
  });
  $$(".rhyme-chip").forEach((chip) => chip.addEventListener("click", () => {
    line().rhymeTag = chip.dataset.rhyme;
    $$(".rhyme-chip").forEach((item) => item.classList.toggle("selected", item === chip));
    $("#rhyme-assignment").textContent = line().rhymeTag ? `Line ending · ${line().rhymeTag}` : "No group";
    persistSoon();
  }));
  $("#apply-preset").addEventListener("click", applyPreset);
  $("#save-preset").addEventListener("click", savePreset);
  $("#cloud-save").addEventListener("click", saveToCloud);
  $("#account-button").addEventListener("click", openAccount);
  $("#session-date").textContent = new Intl.DateTimeFormat(undefined, { month: "short", day: "2-digit", year: "numeric" }).format(new Date()).toUpperCase();
  document.addEventListener("keydown", (event) => {
    const target = event.target;
    const typing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement || target?.isContentEditable;
    if (event.code === "Space" && !typing) {
      event.preventDefault();
      document.activeElement?.blur();
      togglePlayback();
    }
    if (event.key === "Escape" && !typing && !$("#account-dialog").open) {
      document.activeElement?.blur();
      stopPlayback(true);
    }
    if (event.key === "Enter" && !typing && !(target instanceof HTMLButtonElement)) document.activeElement?.blur();
    if (event.key.toLowerCase() === "t" && !typing && !$("#account-dialog").open) $("#tap-button").click();
  });
}

function activateTypedStep(step, input) {
  if (!step.text.trim()) return;
  step.on = true;
  step.breath = false;
  const cell = input.closest(".step-cell");
  const toggle = cell.querySelector(".step-toggle");
  toggle.classList.add("on");
  toggle.setAttribute("aria-pressed", "true");
  cell.querySelector(".step-index span:last-child").textContent = "●";
  cell.classList.remove("has-breath");
  updateStepCount();
}

populatePresets();
renderControls();
bindEvents();
checkSession().then(loadCloudPresets);
