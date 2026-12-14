#!/bin/sh
# install.sh: install the Fresh + radian + tmux R workspace into $HOME.
# Usage: ./install.sh [--dry-run]
# Each existing file that differs is first moved to <file>.bak.<timestamp>.
set -eu

REPO=$(cd "$(dirname "$0")" && pwd)
DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1
TS=$(date +%Y%m%d-%H%M%S)

say() { printf '%s\n' "$*"; }
run() { if [ "$DRY" = 1 ]; then say "  would run: $*"; else "$@"; fi; }

# put SRC DST [MODE]: copy a file, back up a different existing file first.
put() {
  src="$REPO/$1"; dst="$2"; mode="${3:-644}"
  if [ -f "$dst" ] && cmp -s "$src" "$dst"; then
    say "  same       $dst"
    return
  fi
  if [ -e "$dst" ]; then
    say "  backup     $dst -> $dst.bak.$TS"
    run mv "$dst" "$dst.bak.$TS"
  fi
  say "  install    $dst"
  run mkdir -p "$(dirname "$dst")"
  run cp "$src" "$dst"
  run chmod "$mode" "$dst"
}

say "Checking programs:"
for c in tmux fresh radian R python3; do
  if command -v "$c" >/dev/null 2>&1; then say "  found      $c"; else say "  MISSING    $c (required)"; fi
done
if command -v vd >/dev/null 2>&1; then say "  found      vd (VisiData)"; else say "  missing    vd (optional, for View(): pipx install visidata)"; fi

say "Installing files:"
put bin/r-workspace                       "$HOME/.local/bin/r-workspace" 755
put bin/fresh-r-send-helper               "$HOME/.local/bin/fresh-r-send-helper" 755
put fresh/plugins/r-tmux-send.ts          "$HOME/.config/fresh/plugins/r-tmux-send.ts"
put fresh/grammars/R.sublime-syntax       "$HOME/.config/fresh/grammars/R.sublime-syntax"
put fresh/themes/terminal-r.json          "$HOME/.config/fresh/themes/terminal-r.json"
put radian/fresh-r-style/pyproject.toml   "$HOME/.config/radian/fresh-r-style/pyproject.toml"
put radian/fresh-r-style/fresh_r_style/__init__.py "$HOME/.config/radian/fresh-r-style/fresh_r_style/__init__.py"
put radian/radian_profile                 "$HOME/.radian_profile"
put r/rwork.R                             "$HOME/.config/r-workspace/rwork.R"
put r/Rprofile                            "$HOME/.Rprofile"
put visidata/visidatarc                   "$HOME/.visidatarc"

say "Merging Fresh settings into ~/.config/fresh/config.json:"
CFG="$HOME/.config/fresh/config.json"
if [ "$DRY" = 1 ]; then
  say "  would merge fresh/config.r-workspace.json (backup first if the file exists)"
else
  mkdir -p "$(dirname "$CFG")"
  [ -f "$CFG" ] && cp "$CFG" "$CFG.bak.$TS" && say "  backup     $CFG -> $CFG.bak.$TS"
  python3 -I - "$REPO/fresh/config.r-workspace.json" "$CFG" "$HOME" <<'EOF'
import json, os, sys
snippet_path, cfg_path, home = sys.argv[1:4]
snip = json.loads(open(snippet_path).read().replace("{{HOME}}", home))
cfg = json.load(open(cfg_path)) if os.path.exists(cfg_path) else {"version": 4}
cfg["theme"] = snip["theme"]
# Keybindings: replace any binding on the same key and modifiers.
keys = {(b["key"], tuple(sorted(b.get("modifiers", [])))) for b in snip["keybindings"]}
cfg["keybindings"] = [b for b in cfg.get("keybindings", [])
                      if (b.get("key"), tuple(sorted(b.get("modifiers", [])))) not in keys] + snip["keybindings"]
cfg.setdefault("languages", {}).setdefault("r", {}).update(snip["languages"]["r"])
lsp_r = cfg.setdefault("lsp", {}).setdefault("r", {})
ex = lsp_r.setdefault("except_features", [])
for f in snip["lsp"]["r"]["except_features"]:
    if f not in ex:
        ex.append(f)
# Editor: terminal background, no "~" marks (Fresh draws them in a fixed grey).
cfg.setdefault("editor", {}).update(snip.get("editor", {}))
with open(cfg_path, "w") as fp:
    json.dump(cfg, fp, indent=2)
    fp.write("\n")
print("  merged     " + cfg_path)
EOF
fi

say "Installing the radian color style:"
if [ "$DRY" = 1 ]; then
  say "  would run: pipx runpip radian install -e ~/.config/radian/fresh-r-style (if radian is a pipx app)"
elif command -v pipx >/dev/null 2>&1 && pipx list --short 2>/dev/null | grep -q '^radian '; then
  run pipx runpip radian install --quiet -e "$HOME/.config/radian/fresh-r-style"
  say "  installed  fresh-r style into the radian pipx environment"
else
  say "  skipped    radian is not installed with pipx. Install the style into radian's Python:"
  say "             <radian python> -m pip install -e ~/.config/radian/fresh-r-style"
fi

say ""
say "Done. Next steps:"
say "  1. Optional, for plots: in R, install.packages(\"httpgd\")"
say "  2. Optional, for View(): pipx install visidata"
say "  3. Start the workspace: r-workspace path/to/file.R"
