const frequencyForMidiNote = (note) => 440 * (2 ** ((note - 69) / 12));

export class AudioEngine {
  constructor(onStep, onEnd) {
    this.onStep = onStep;
    this.onEnd = onEnd;
    this.context = null;
    this.timer = null;
    this.completionTimer = null;
    this.playheadTimers = new Set();
    this.voices = new Set();
    this.running = false;
    this.eventIndex = 0;
    this.resumeSustainAtIndex = null;
    this.nextTime = 0;
    this.config = null;
    this.lookaheadMs = 25;
    this.scheduleAhead = 0.1;
  }

  get currentTime() {
    return this.context?.currentTime ?? 0;
  }

  async start(config, fromEvent = 0) {
    await this.stop();
    const Context = window.AudioContext || window.webkitAudioContext;
    if (!Context) throw new Error("This browser doesn't support the Web Audio API.");
    if (!Array.isArray(config.events) || config.events.length === 0) throw new Error("There are no steps to play.");
    this.context = this.context || new Context();
    await this.context.resume();
    this.config = config;
    this.eventIndex = Math.max(0, Math.min(config.events.length - 1, fromEvent));
    this.resumeSustainAtIndex = this.eventIndex;
    this.nextTime = this.context.currentTime + 0.06;
    this.running = true;
    this.schedule();
    this.timer = window.setInterval(() => this.schedule(), this.lookaheadMs);
  }

  seek(config, eventIndex) {
    if (!this.running || !this.context || !Array.isArray(config.events) || !config.events.length) return;
    this.clearScheduledCallbacks();
    this.stopVoices();
    this.config = config;
    this.eventIndex = Math.max(0, Math.min(config.events.length - 1, eventIndex));
    this.resumeSustainAtIndex = this.eventIndex;
    this.nextTime = this.context.currentTime + 0.025;
    this.schedule();
  }

  updateConfig(config) {
    if (!this.running || !this.config || !this.context) return;
    const next = this.config.events[this.eventIndex];
    if (!next) return;
    const nextIndex = config.events.findIndex((event) => event.lineId === next.lineId
      && event.kind === next.kind && event.stepIndex === next.stepIndex);
    if (nextIndex < 0) return;
    this.clearScheduledCallbacks();
    this.stopVoices();
    this.config = config;
    this.eventIndex = nextIndex;
    this.resumeSustainAtIndex = nextIndex;
    this.schedule();
  }

  schedule() {
    if (!this.running || !this.context || !this.config) return;
    const now = this.context.currentTime;
    while (this.nextTime < now + this.scheduleAhead) {
      if (this.eventIndex >= this.config.events.length) {
        if (!Number.isInteger(this.config.loopStart)) break;
        const firstLoopEvent = this.config.events[this.config.loopStart];
        const lastEvent = this.config.events[this.config.events.length - 1];
        this.nextTime += this.config.loopPeriod - (lastEvent.offset - firstLoopEvent.offset);
        this.eventIndex = this.config.loopStart;
      }
      const event = this.config.events[this.eventIndex];
      const stepTime = this.nextTime;
      this.scheduleStep(event, this.eventIndex, stepTime);
      if (this.resumeSustainAtIndex === this.eventIndex) this.resumeSustainAtIndex = null;
      const delay = Math.max(0, (stepTime - now) * 1000);
      const playheadTimer = window.setTimeout(() => {
        this.playheadTimers.delete(playheadTimer);
        if (this.running) this.onStep(event, stepTime);
      }, delay);
      this.playheadTimers.add(playheadTimer);
      this.advance();
      if (this.eventIndex >= this.config.events.length && !Number.isInteger(this.config.loopStart)) {
        this.scheduleCompletion(stepTime, event.offset);
        break;
      }
    }
  }

  advance() {
    const current = this.config.events[this.eventIndex];
    if (this.eventIndex + 1 < this.config.events.length) {
      const next = this.config.events[this.eventIndex + 1];
      this.nextTime += Math.max(0, next.offset - current.offset);
      this.eventIndex += 1;
      return;
    }
    if (Number.isInteger(this.config.loopStart)) {
      const firstLoopEvent = this.config.events[this.config.loopStart];
      this.nextTime += Math.max(0, this.config.loopPeriod - (current.offset - firstLoopEvent.offset));
      this.eventIndex = this.config.loopStart;
      return;
    }
    this.eventIndex += 1;
  }

  scheduleCompletion(lastTime, lastOffset) {
    if (this.completionTimer !== null || !Number.isFinite(this.config.endOffset)) return;
    const remaining = Math.max(0, this.config.endOffset - lastOffset);
    const delay = Math.max(0, (lastTime + remaining - this.context.currentTime) * 1000);
    this.completionTimer = window.setTimeout(() => {
      this.completionTimer = null;
      if (!this.running || this.eventIndex < this.config.events.length) return;
      this.running = false;
      if (this.timer !== null) window.clearInterval(this.timer);
      this.timer = null;
      this.clearScheduledCallbacks();
      this.onEnd();
    }, delay);
  }

  scheduleStep(event, eventIndex, time) {
    if (this.config.metronome && event.metronome) {
      this.click(time, event.accent ? 1320 : 880, event.accent ? 0.075 : 0.038);
    }
    const step = event.step;
    if (!step) return;
    if (event.continuation) {
      if (this.resumeSustainAtIndex !== eventIndex) return;
      this.tone(time, frequencyForMidiNote(event.sustainNote || 60), Math.max(0.055, event.duration || 0));
      return;
    }
    if (!step.on || step.breath) return;
    const nextOffset = this.config.events[eventIndex + 1]?.offset
      ?? (Number.isInteger(this.config.loopStart)
        ? this.config.events[this.config.loopStart].offset + this.config.loopPeriod
        : this.config.endOffset);
    const duration = Math.max(0.055, event.duration || nextOffset - event.offset);
    this.tone(time, frequencyForMidiNote(step.midiNote || 60), duration);
  }

  click(time, frequency, volume) {
    if (!this.context) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(frequency, time);
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.028);
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.onended = () => this.voices.delete(oscillator);
    this.voices.add(oscillator);
    oscillator.start(time);
    oscillator.stop(time + 0.03);
  }

  tone(time, frequency, duration) {
    if (!this.context) return;
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = "triangle";
    oscillator.frequency.setValueAtTime(frequency, time);
    gain.gain.setValueAtTime(0.0001, time);
    gain.gain.linearRampToValueAtTime(0.18, time + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, time + Math.max(0.04, duration));
    oscillator.connect(gain).connect(this.context.destination);
    oscillator.onended = () => this.voices.delete(oscillator);
    this.voices.add(oscillator);
    oscillator.start(time);
    oscillator.stop(time + Math.max(0.05, duration) + 0.01);
  }

  clearScheduledCallbacks() {
    this.playheadTimers.forEach((timer) => window.clearTimeout(timer));
    this.playheadTimers.clear();
    if (this.completionTimer !== null) window.clearTimeout(this.completionTimer);
    this.completionTimer = null;
  }

  stopVoices() {
    this.voices.forEach((voice) => {
      voice.stop();
      this.voices.delete(voice);
    });
  }

  async stop() {
    this.running = false;
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.clearScheduledCallbacks();
    this.stopVoices();
  }
}
