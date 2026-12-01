const encodeVariableLength = (value) => {
  let buffer = value & 0x7f;
  const bytes = [];
  while ((value >>= 7)) {
    buffer <<= 8;
    buffer |= ((value & 0x7f) | 0x80);
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
};

const legacyPitchNotes = [55, 60, 64];

export function createMidi({ steps, lines, stepsPerBar, bpm, numerator, denominator, swing }) {
  const ticksPerQuarter = 480;
  const barSteps = stepsPerBar || steps?.length || 16;
  const stepTicks = ticksPerQuarter * 4 * numerator / denominator / barSteps;
  const barTicks = stepTicks * barSteps;
  const tickAtStep = (stepIndex) => {
    const bar = Math.floor(stepIndex / barSteps);
    const localStep = ((stepIndex % barSteps) + barSteps) % barSteps;
    const swingShift = localStep % 2 ? stepTicks * 2 * ((swing - 50) / 100) : 0;
    return Math.round(bar * barTicks + localStep * stepTicks + swingShift);
  };
  const events = [];
  const tempo = Math.round(60000000 / bpm);
  const sourceLines = Array.isArray(lines) && lines.length ? lines : [{ steps: steps || [], pickupSteps: [], barCount: 1 }];
  let timelineStep = 0;
  sourceLines.forEach((line) => {
    const pickups = Array.isArray(line.pickupSteps) ? line.pickupSteps : [];
    const mainSteps = Array.isArray(line.steps) ? line.steps : [];
    const start = timelineStep;
    const slots = [
      ...pickups.map((step, index) => ({ step, position: start - pickups.length + index })),
      ...mainSteps.map((step, index) => ({ step, position: start + index })),
    ];
    let heldUntil = -Infinity;
    slots.forEach(({ step, position }, index) => {
      if (!step.on || step.breath) return;
      if (position < heldUntil) return;
      let durationSteps = Math.max(1, Number(step.durationSteps) || 1);
      let cursor = index;
      while (slots[cursor]?.step.tie && slots[cursor + 1]?.step.on && !slots[cursor + 1]?.step.breath) {
        cursor += 1;
        durationSteps = Math.max(durationSteps, slots[cursor].position - position + 1);
      }
      const nextActive = slots.slice(cursor + 1, index + durationSteps)
        .findIndex((slot) => slot.step.on && !slot.step.breath);
      if (nextActive >= 0) durationSteps = Math.min(durationSteps, cursor - index + 1 + nextActive);
      durationSteps = Math.min(durationSteps, slots.length - index);
      heldUntil = position + durationSteps;
      const note = Number.isInteger(step.midiNote) && step.midiNote >= 0 && step.midiNote <= 127
        ? step.midiNote
        : legacyPitchNotes[Number.isInteger(step.pitch) && step.pitch >= 0 && step.pitch <= 2 ? step.pitch : 1];
      const noteStart = tickAtStep(position);
      events.push({ tick: noteStart, bytes: [0x90, note, 94] });
      events.push({ tick: Math.max(noteStart + 1, tickAtStep(position + durationSteps)), bytes: [0x80, note, 0] });
    });
    timelineStep += Math.max(1, Number(line.barCount) || Math.ceil(mainSteps.length / barSteps)) * barSteps;
  });
  const earliest = events.length ? Math.min(...events.map((event) => event.tick)) : 0;
  events.forEach((event) => { event.tick -= earliest; });
  events.push({ tick: 0, bytes: [0xff, 0x51, 0x03, (tempo >> 16) & 0xff, (tempo >> 8) & 0xff, tempo & 0xff] });
  events.push({ tick: 0, bytes: [0xff, 0x58, 0x04, numerator & 0xff, Math.log2(denominator), 24, 8] });
  events.sort((a, b) => a.tick - b.tick || a.bytes[0] - b.bytes[0]);

  const track = [];
  let previousTick = 0;
  for (const event of events) {
    track.push(...encodeVariableLength(event.tick - previousTick), ...event.bytes);
    previousTick = event.tick;
  }
  track.push(0, 0xff, 0x2f, 0);
  const header = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 0, 0, 1, (ticksPerQuarter >> 8) & 0xff, ticksPerQuarter & 0xff];
  const trackHeader = [0x4d, 0x54, 0x72, 0x6b, (track.length >>> 24) & 0xff, (track.length >>> 16) & 0xff, (track.length >>> 8) & 0xff, track.length & 0xff];
  return new Blob([new Uint8Array([...header, ...trackHeader, ...track])], { type: "audio/midi" });
}

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
