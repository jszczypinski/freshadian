// r-theme-colors: write the colors of the active Fresh theme to ~/.config/r-workspace/palette.json.
// radian (fresh-r-style) and VisiData (~/.visidatarc) read this file, so they follow the Fresh theme.
// A color is "#rrggbb", the number of a terminal color ("0" to "255"), or "" (terminal default).
const editor = getEditor();

const PALETTE_DIR = (editor.getEnv("HOME") || "") + "/.config/r-workspace";
const NAMES = ["Black", "Red", "Green", "Yellow", "Blue", "Magenta", "Cyan", "Gray", "DarkGray", "LightRed",
  "LightGreen", "LightYellow", "LightBlue", "LightMagenta", "LightCyan", "White"];

// A theme color is [r, g, b], a name such as "Blue", "Indexed:N", or { color, modifier }.
function paletteColor(c: any): string {
  if (Array.isArray(c)) return "#" + c.map((x: number) => x.toString(16).padStart(2, "0")).join("");
  if (c && typeof c === "object") return paletteColor(c.color);
  if (typeof c !== "string") return "";
  if (c.startsWith("Indexed:")) return c.slice(8);
  const n = NAMES.indexOf(c);
  return n < 0 ? "" : String(n);
}

let written = "";   // theme whose colors are in the file

function writePalette(): void {
  const key = String(editor.getConfig().theme ?? "");
  if (key === written) return;
  // The config has a name, "builtin://NAME" or "file:///.../NAME.json".
  const name = key.replace(/^.*\//, "").replace(/\.json$/, "");
  const t = editor.getThemeData(name) as any;
  if (!t) return;
  const colors: Record<string, unknown> = {
    bg: t.editor.bg, fg: t.editor.fg, selection: t.editor.selection_bg,
    menu_bg: t.ui.popup_bg, menu_fg: t.ui.popup_text_fg,
    menu_selected_bg: t.ui.popup_selection_bg, menu_selected_fg: t.ui.popup_selection_fg,
    error: t.diagnostic.error_fg, warning: t.diagnostic.warning_fg,
  };
  for (const k of ["keyword", "string", "comment", "function", "type", "variable", "constant", "number",
    "operator", "attribute", "punctuation_bracket"]) colors[k] = t.syntax[k];
  const palette: Record<string, string> = { theme: name };
  for (const k in colors) palette[k] = paletteColor(colors[k]);
  editor.createDir(PALETTE_DIR);
  if (editor.replaceFile(PALETTE_DIR + "/palette.json", JSON.stringify(palette, null, 2) + "\n")) written = key;
}

// Fresh sends no event when the theme changes. So look at its name after a redraw, at most once
// per second. An idle editor does no work here.
let waiting = false;
registerHandler("r_theme_check", async function () {
  if (waiting) return;
  waiting = true;
  try {
    await editor.delay(1000);
    writePalette();
  } finally {
    waiting = false;
  }
});
editor.on("render_start", "r_theme_check");
writePalette();
