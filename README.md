# VocalGrid // Lyric & Rhythm Sequencer

VocalGrid is a vanilla HTML/CSS/ES module app with a Web Audio lookahead scheduler and optional PHP/PDO/MySQL cloud storage. Guest sessions and custom presets are saved in the current browser.

## Run with XAMPP

1. Copy the project folder into `C:\xampp\htdocs\vocalgrid`.
2. Start Apache and MySQL from the XAMPP Control Panel.
3. Import `database/schema.sql` in phpMyAdmin (or run it with the MySQL command line).
4. Open `http://localhost/vocalgrid/`.

The database defaults are `127.0.0.1`, database `vocalgrid`, user `root`, and an empty password, matching a typical local XAMPP install. Override them with `VOCALGRID_DB_HOST`, `VOCALGRID_DB_NAME`, `VOCALGRID_DB_USER`, and `VOCALGRID_DB_PASSWORD` environment variables when needed. Guest mode does not require the database; cloud accounts and storage do.

## Included

- Adjustable tempo, tap tempo, common/custom meters, beat subdivisions, swing, and metronome.
- Rhythm, lyric, and split workspaces; ordered multi-line sections; syllable cells with always-on delimiter advance.
- Single-line looping or full-song playback with a seekable bar/beat timeline and automatic active-line tracking.
- Per-line anacrusis pickups that lead into Beat 1 and overlap the preceding line during full-song playback.
- Quick line mapping, breath/rest markers, per-step MIDI notes (C3–B5), sustained note spans, rhyme labels, and built-in/custom presets.
- Browser-side session persistence (including migration of older one-line and coarse-pitch data), JSON import, plain-text lyric export, and full-song MIDI with pickups, exact pitches, and note durations.
- Cozy dark/light themes with a persistent switcher; the first visit follows the operating-system color preference.
- Optional registration/login, cloud project CRUD, and cloud rhythm presets through JSON endpoints under `api/`.

## Shortcuts

- `Space`: play/pause
- `Esc`: stop and return to the first step
- `←` / `→` and `Tab` / `Shift+Tab`: move between lyric cells
- Focus a note badge and use `↑` / `↓` to adjust semitones; use `Shift+←` / `Shift+→` to shorten or extend a sustained note.
- `T`: tap tempo
