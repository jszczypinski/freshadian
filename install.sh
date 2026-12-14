#!/bin/sh
# install.sh: install the Fresh + radian + tmux R workspace into $HOME.
# Usage: ./install.sh [--dry-run]
#
# Files that belong only to this setup (launcher, plugin, grammar, theme, rwork.R ...) are copied.
# An existing file that differs is first moved to <file>.bak.<timestamp>.
#
# Files that may also hold your own settings are merged, not replaced:
#   ~/.Rprofile, ~/.radian_profile, ~/.visidatarc,
#   ~/.tmux.conf                                    a marked block "# >>> fresh_radian_setup >>>"
#                                                   is added or updated. Your other lines stay.
#   ~/.config/fresh/config.json                     only this setup's keys are added or changed.
# Before a merged file changes, it is copied to <file>.bak.<timestamp>.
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
put r/rwork.R                             "$HOME/.config/r-workspace/rwork.R"

say "Merging settings into your config files:"
# merge MODE SRC DST [HOME]: see scripts/merge_config.py
merge() {
  mode="$1"; src="$REPO/$2"; shift 2
  if [ "$DRY" = 1 ]; then set -- "$@" --dry-run; fi
  python3 -I "$REPO/scripts/merge_config.py" "$mode" "$src" "$@" --backup-suffix ".bak.$TS"
}
merge block radian/radian_profile "$HOME/.radian_profile"
merge block r/Rprofile            "$HOME/.Rprofile"
merge block visidata/visidatarc   "$HOME/.visidatarc"
merge block tmux/tmux.conf        "$HOME/.tmux.conf"
merge fresh-json fresh/config.r-workspace.json "$HOME/.config/fresh/config.json" "$HOME"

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
say "  3. If tmux is running, load the new settings: tmux source-file ~/.tmux.conf"
say "  4. Start the workspace: r-workspace path/to/file.R"
