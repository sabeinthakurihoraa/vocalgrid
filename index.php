<?php
declare(strict_types=1);
?><!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0b0b0c">
  <title>VocalGrid // Lyric &amp; Rhythm Sequencer</title>
  <script>
    (() => {
      try {
        const savedTheme = localStorage.getItem("vocalgrid.theme");
        const prefersDark = window.matchMedia?.("(prefers-color-scheme: dark)").matches ?? true;
        const theme = savedTheme === "light" || savedTheme === "dark"
          ? savedTheme
          : prefersDark ? "dark" : "light";
        document.documentElement.dataset.theme = theme;
        document.querySelector('meta[name="theme-color"]').content = theme === "light" ? "#fff9f2" : "#161418";
      } catch {
        document.documentElement.dataset.theme = "dark";
      }
    })();
  </script>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@400;500;600&display=swap" rel="stylesheet">
  <link rel="stylesheet" href="assets/css/style.css">
</head>
<body>
  <div class="app-shell">
    <header class="topbar">
      <a class="brand" href="./" aria-label="VocalGrid home">
        <span class="brand-mark" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
        <span>VOCALGRID<span class="brand-slash"> //</span></span>
      </a>
      <div class="topbar-right">
        <span class="save-status"><span class="status-dot"></span><span id="save-status">Saved locally</span></span>
        <button class="theme-toggle" id="theme-toggle" type="button" aria-label="Switch to light theme">
          <span class="theme-toggle-icon" id="theme-toggle-icon" aria-hidden="true">☼</span>
          <span id="theme-toggle-label">LIGHT</span>
        </button>
        <button class="button button-quiet" id="account-button" type="button">Guest mode <span aria-hidden="true">↗</span></button>
      </div>
    </header>

    <main>
      <section class="intro">
        <div>
          <div class="eyebrow"><span class="eyebrow-line"></span> A writing instrument for rhythm &amp; voice</div>
          <h1>Find the <span>pocket.</span></h1>
          <p>Map every syllable to the beat. Shape the cadence before you hit record.</p>
        </div>
        <div class="intro-meta"><span>SESSION 01</span><span class="meta-divider"></span><span id="session-date"></span></div>
      </section>

      <section class="transport-panel" aria-label="Transport and tempo controls">
        <div class="transport-main">
          <button class="play-button" id="play-button" type="button" aria-label="Play" title="Play / pause (Space)">
            <svg class="play-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.8a.8.8 0 0 1 1.2-.7l10 6.2a.8.8 0 0 1 0 1.4l-10 6.2a.8.8 0 0 1-1.2-.7z"/></svg>
            <svg class="pause-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>
          </button>
          <button class="stop-button" id="stop-button" type="button" aria-label="Stop" title="Stop (Esc)">
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="1"/></svg>
          </button>
          <div class="mode-switch" role="group" aria-label="Playback mode">
            <button type="button" data-play-mode="single" aria-pressed="true">Single Line</button>
            <button type="button" data-play-mode="full" aria-pressed="false">Full Song</button>
          </div>
          <div class="transport-divider"></div>
          <label class="tempo-control">
            <span class="control-label">TEMPO</span>
            <span class="tempo-value"><input id="bpm-input" type="number" min="40" max="240" value="96" aria-label="Tempo in beats per minute"><span>BPM</span></span>
          </label>
          <input id="bpm-slider" class="tempo-slider" type="range" min="40" max="240" value="96" aria-label="Adjust tempo">
          <button class="button button-outline tap-button" id="tap-button" type="button">TAP TEMPO <span class="key-hint">T</span></button>
        </div>
        <div class="transport-settings">
          <label class="select-control"><span class="control-label">TIME SIGNATURE</span>
            <select id="time-signature" aria-label="Time signature">
              <option value="4/4">4 / 4</option><option value="3/4">3 / 4</option><option value="6/8">6 / 8</option>
              <option value="2/4">2 / 4</option><option value="5/4">5 / 4</option><option value="7/8">7 / 8</option><option value="custom">Custom</option>
            </select>
          </label>
          <label class="select-control"><span class="control-label">STEPS / BAR</span>
            <select id="steps-select" aria-label="Steps per bar"></select>
          </label>
          <button class="metronome-toggle" id="metronome-toggle" type="button" aria-pressed="true"><span class="toggle-icon">◉</span><span>METRONOME</span><span class="toggle-track"><span></span></span></button>
          <label class="swing-control"><span class="control-label">SWING <b id="swing-value">50%</b></span><input id="swing-slider" type="range" min="50" max="66" value="50" aria-label="Swing amount"></label>
        </div>
        <div class="transport-timeline">
          <div class="timeline-readout"><span id="timeline-position">BAR 1 · BEAT 1</span><span id="timeline-duration">00:00 · 1 BAR</span></div>
          <div id="song-timeline" class="song-timeline" role="slider" tabindex="0" aria-label="Song timeline" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
            <div class="timeline-progress" id="timeline-progress"></div>
            <div class="timeline-markers" id="timeline-markers"></div>
          </div>
        </div>
      </section>
      <div class="custom-meter" id="custom-meter" hidden>
        <span class="control-label">CUSTOM METER</span>
        <input id="custom-numerator" type="number" min="1" max="16" value="4" aria-label="Custom beats per bar">
        <span>/</span>
        <select id="custom-denominator" aria-label="Custom beat unit"><option>2</option><option selected>4</option><option>8</option><option>16</option></select>
        <span class="muted-copy">beats per bar</span>
      </div>

      <section class="section-toolbar">
        <div class="section-select-wrap">
          <span class="control-label">WORKING IN</span>
          <select id="section-select" aria-label="Song section"></select>
          <button class="icon-button" id="add-section" type="button" aria-label="Add section" title="Add section">+</button>
          <button class="icon-button" id="duplicate-section" type="button" aria-label="Duplicate section" title="Duplicate section">⧉</button>
          <button class="icon-button" id="move-section" type="button" aria-label="Move section later" title="Move section later">→</button>
        </div>
        <div class="view-switch" role="tablist" aria-label="Workspace layout">
          <button class="view-tab" role="tab" data-view="rhythm" aria-selected="false" type="button">Rhythm</button>
          <button class="view-tab" role="tab" data-view="lyrics" aria-selected="false" type="button">Lyrics</button>
          <button class="view-tab active" role="tab" data-view="split" aria-selected="true" type="button"><span class="split-glyph">▥</span> Split view</button>
        </div>
      </section>

      <section class="arrangement-panel" aria-label="Song arrangement">
        <div class="arrangement-heading"><div><span class="section-kicker">SONG ARRANGEMENT</span><h2>Every line, in sequence.</h2></div><span class="arrangement-hint">SELECT A LINE TO EDIT · DRAG NOT REQUIRED</span></div>
        <div id="song-arrangement" class="song-arrangement"></div>
      </section>

      <section class="workspace" id="workspace">
        <div class="workspace-heading">
          <div><span class="section-kicker">01 — SEQUENCER</span><h2 id="editor-heading">Line in focus.</h2></div>
          <div class="grid-legend"><span><i class="legend-dot strong"></i> Strong beat</span><span><i class="legend-dot subdivision"></i> Subdivision</span><span><i class="legend-dot selected"></i> Active step</span></div>
        </div>
        <div class="line-settings">
          <button type="button" class="pickup-toggle" id="pickup-toggle" aria-pressed="false">＋ PICKUP (ANACRUSIS)</button>
          <label class="pickup-length-control">LEAD-IN STEPS
            <select id="pickup-length" aria-label="Pickup subdivision count"><option value="1">1 step</option><option value="2">2 steps</option><option value="3">3 steps</option><option value="4">4 steps</option></select>
          </label>
          <label class="active-note-control">ACTIVE NOTE
            <select id="active-note-select" aria-label="Set note on active step"></select>
          </label>
          <span class="pickup-note">Pickup lands before the fixed Beat 1 downbeat</span>
        </div>
        <div class="grid-scroll">
          <div class="step-grid" id="step-grid" aria-label="Rhythm and lyric sequencer grid"></div>
        </div>
        <div class="grid-footer">
          <span><span class="playhead-indicator"></span> PLAYHEAD <b id="playhead-readout">—</b></span>
          <span class="grid-footer-center">TYPE A SYLLABLE · PRESS <kbd>,</kbd> TO ADVANCE</span>
          <span id="cell-count">0 / 16 STEPS</span>
        </div>
      </section>

      <section class="utility-grid">
        <article class="utility-card quick-input-card">
          <div class="card-heading"><div><span class="section-kicker">02 — QUICK WRITE</span><h3>Drop in a line.</h3></div><span class="card-icon">↳</span></div>
          <p class="card-description">Split words into syllables and distribute them across the selected line.</p>
          <form id="quick-line-form" class="quick-line-form">
            <input id="quick-line" type="text" placeholder="Type a lyric, phrase, or phonetic line…" autocomplete="off" aria-label="Quick lyric line">
            <button type="submit" class="button button-accent">MAP LINE <span>↗</span></button>
          </form>
          <div class="quick-options">
            <label class="check-control"><input id="auto-split" type="checkbox" checked><span class="custom-check"></span> Auto-syllable split</label>
            <label class="delimiter-control">DELIMITER <input id="delimiter-input" type="text" maxlength="1" value="," aria-label="Syllable delimiter"></label>
            <span class="helper-note">Delimiter advance always on</span>
          </div>
        </article>
        <article class="utility-card tools-card">
          <div class="card-heading"><div><span class="section-kicker">03 — TOOLS</span><h3>Shape the phrase.</h3></div><span class="card-icon">⌁</span></div>
          <div class="tool-actions">
            <button class="tool-button" id="clear-line" type="button"><span class="tool-symbol">⌫</span><span>Clear lyrics</span></button>
            <button class="tool-button" id="export-text" type="button"><span class="tool-symbol">↓</span><span>Export .TXT</span></button>
            <button class="tool-button" id="export-midi" type="button"><span class="tool-symbol">♫</span><span>Export .MIDI</span></button>
            <label class="tool-button import-button"><span class="tool-symbol">↑</span><span>Import .JSON</span><input id="import-json" type="file" accept=".json,application/json" hidden></label>
          </div>
          <div class="rhyme-row"><span class="control-label">RHYME GROUP</span><div class="rhyme-chips" id="rhyme-chips"><button type="button" data-rhyme="" class="rhyme-chip selected">—</button><button type="button" data-rhyme="A" class="rhyme-chip">A</button><button type="button" data-rhyme="B" class="rhyme-chip">B</button><button type="button" data-rhyme="C" class="rhyme-chip">C</button><button type="button" data-rhyme="D" class="rhyme-chip">D</button></div><span class="rhyme-assignment" id="rhyme-assignment">No group</span></div>
        </article>
      </section>

      <section class="bottom-bar">
        <div class="preset-control"><span class="control-label">STARTER PATTERN</span><select id="preset-select" aria-label="Rhythm preset"><option value="">Choose a pattern…</option></select><button class="button button-outline" id="apply-preset" type="button">LOAD</button></div>
        <button class="text-button" id="save-preset" type="button">＋ SAVE AS PRESET</button>
        <button class="button button-outline cloud-save" id="cloud-save" type="button">SAVE TO CLOUD <span>↗</span></button>
      </section>
    </main>
    <footer><span>VOCALGRID <span class="footer-divider">/</span> MAKE THE WORDS MOVE.</span><span><kbd>SPACE</kbd> PLAY <span class="footer-gap"></span><kbd>ESC</kbd> STOP <span class="footer-gap"></span><kbd>←</kbd><kbd>→</kbd> MOVE CELL</span></footer>
  </div>

  <dialog id="account-dialog" class="account-dialog">
    <form method="dialog" class="dialog-close-form"><button class="dialog-close" aria-label="Close">×</button></form>
    <div class="dialog-content" id="account-content"></div>
  </dialog>
  <dialog id="name-dialog" class="account-dialog">
    <form method="dialog" class="dialog-close-form"><button class="dialog-close" aria-label="Close">×</button></form>
    <div class="dialog-content">
      <span class="section-kicker">VOCALGRID</span>
      <h2 id="name-dialog-title">Name this session.</h2>
      <p id="name-dialog-description">Give your work a name.</p>
      <form class="auth-form" id="name-form">
        <label id="name-dialog-label" for="name-dialog-input">NAME<input id="name-dialog-input" type="text" required maxlength="160" autocomplete="off"></label>
        <button class="button button-accent" type="submit">SAVE <span>↗</span></button>
      </form>
      <div class="dialog-switch"><button type="button" id="name-dialog-cancel">Cancel</button></div>
    </div>
  </dialog>
  <div class="toast" id="toast" role="status" aria-live="polite"></div>
  <script type="module" src="assets/js/app.js"></script>
</body>
</html>
