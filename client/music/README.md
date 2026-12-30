# Soundtrack

Seven original pieces, written for this platform (`compose.py` holds the notes and renders them).
Instruments: FluidR3 GM soundfont by Frank Wen, MIT licence. Rendering again needs `fluidsynth`, `ffmpeg`, and Python with `mido` and `numpy`.

| File | Where | Style |
|---|---|---|
| lounge | menu | bossa nova |
| business | Last Monkey Standing, Bombers | fast swing |
| stroll | golf | shuffle |
| groove | bowling, Warlords | jazz funk |
| chalk | billiards | slow minor blues |
| caper | mortars | gypsy jazz |
| slotcar | slot racing | samba fusion |

Every file is one full loop plus a quarter of a second on both sides, so that the loop has no gap (see `client/music.js`).
