// Colours taken from Spurthi's own AutoCAD floor plan (dark model space).
export const PAL = {
  bg:        0x1f262e, // model space background
  gridMinor: 0x29313b,
  gridMajor: 0x36414d,
  line:      0xe6edf2, // white linework (furniture, outlines)
  wall:      0xe3a27a, // red walls + hatch
  door:      0xffd21f, // yellow door swings
  window:    0x18d4ff, // cyan windows
  label:     0xff9a1f, // orange room labels
  dim:       0xd65cff, // magenta dimension text
  plant:     0x5fe07a, // CAD green for living things
  soil:      0xb07a3a, // soil / bark brown
  char:      0x8a8f96, // biochar grey
  muted:     0x7b8794, // secondary linework
};

// CSS versions (same values) for HTML overlays.
export const CSS = Object.fromEntries(
  Object.entries(PAL).map(([k, v]) => [k, '#' + v.toString(16).padStart(6, '0')])
);

export const FONT_MONO = '"IBM Plex Mono", ui-monospace, monospace';
