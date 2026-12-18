#!/bin/sh
# install.sh: install the Fresh + radian + tmux R workspace into $HOME.
# Usage: ./install.sh [--dry-run] [--theme [NAME] | --no-theme]
#
# --theme NAME radian and VisiData use the colors of the Fresh theme. This installs the
#              r-theme-colors plugin and the radian style fresh-r-style, and sets Fresh's
#              "theme" to NAME and "editor.use_terminal_bg" to false.
#              NAME is a built-in Fresh theme or a file ~/.config/fresh/themes/NAME.json.
#              An unknown NAME gives a warning, and tokyo-night is used.
# --theme      Without NAME: your current Fresh theme stays. If you have none, tokyo-night is used.
# --no-theme   Default. radian and VisiData use the terminal colors. An earlier theme
#              plugin is moved to <file>.bak.<timestamp>, and palette.json is deleted.
#              Your Fresh "theme" and "editor.use_terminal_bg" stay as they are.
#
# Files that belong only to this setup (launcher, plugin, grammar, rwork.R ...) are copied.
# An existing file that differs is first moved to <file>.bak.<timestamp>.
#
# Files that may also hold your own settings are merged, not replaced:
#   ~/.Rprofile, ~/.radian_profile, ~/.visidatarc,
#   ~/.tmux.conf                                    a marked block "# >>> freshadian >>>"
#                                                   is added or updated. Your other lines stay.
#   ~/.config/fresh/config.json                     only this setup's keys are added or changed.
# Before a merged file changes, it is copied to <file>.bak.<timestamp>.
set -eu

REPO=$(cd "$(dirname "$0")" && pwd)
USAGE='Usage: ./install.sh [--dry-run] [--theme [NAME] | --no-theme]'
DEFAULT_THEME=tokyo-night
# Built-in themes of Fresh 0.5.10 (https://getfresh.dev/docs/features/themes).
BUILTIN_THEMES="dark light high-contrast quiet nord dracula tokyo-night gruvbox solarized-dark flat nostalgia terminal"
THEMES_URL=https://getfresh.dev/docs/features/themes
DRY=0
THEME=0
THEME_NAME=""
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --theme)
      THEME=1
      case "${2:-}" in
        ""|-*) ;;
        *) THEME_NAME="$2"; shift ;;
      esac ;;
    --no-theme) THEME=0; THEME_NAME="" ;;
    *) printf 'install.sh: unknown option %s\n%s\n' "$1" "$USAGE" >&2
       exit 2 ;;
  esac
  shift
done
TS=$(date +%Y%m%d-%H%M%S)

say() { printf '%s\n' "$*"; }

# known_theme NAME: true if NAME is a built-in theme or a user theme file.
known_theme() {
  for t in $BUILTIN_THEMES; do [ "$t" = "$1" ] && return 0; done
  [ -f "$HOME/.config/fresh/themes/$1.json" ]
}

# Theme to set: THEME_NAME is set with --theme NAME. KEEP_THEME=1: keep a theme that the user has.
KEEP_THEME=0
theme_help() {
  say "  Built-in themes: $BUILTIN_THEMES"
  say "  See the themes: $THEMES_URL"
  say "  To choose a theme: ./install.sh --theme NAME"
  say ""
}
if [ "$THEME" = 1 ] && [ -z "$THEME_NAME" ]; then
  say "No theme name given after --theme. The default theme is $DEFAULT_THEME."
  say "  If your Fresh config has a theme, the installer keeps it."
  theme_help
  THEME_NAME=$DEFAULT_THEME
  KEEP_THEME=1
elif [ "$THEME" = 1 ] && ! known_theme "$THEME_NAME"; then
  say "WARNING: Fresh has no theme \"$THEME_NAME\". The installer uses $DEFAULT_THEME."
  theme_help
  THEME_NAME=$DEFAULT_THEME
fi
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
put r/rwork.R                             "$HOME/.config/r-workspace/rwork.R"

THEME_PLUGIN="$HOME/.config/fresh/plugins/r-theme-colors.ts"
PALETTE="$HOME/.config/r-workspace/palette.json"
if [ "$THEME" = 1 ]; then
  say "Installing theme colors (--theme):"
  put fresh/plugins/r-theme-colors.ts       "$THEME_PLUGIN"
  put radian/fresh-r-style/pyproject.toml   "$HOME/.config/radian/fresh-r-style/pyproject.toml"
  put radian/fresh-r-style/fresh_r_style/__init__.py "$HOME/.config/radian/fresh-r-style/fresh_r_style/__init__.py"
else
  say "Theme colors are off (use --theme to turn them on):"
  if [ -e "$THEME_PLUGIN" ]; then
    say "  backup     $THEME_PLUGIN -> $THEME_PLUGIN.bak.$TS"
    run mv "$THEME_PLUGIN" "$THEME_PLUGIN.bak.$TS"
  fi
  if [ -e "$PALETTE" ]; then
    say "  remove     $PALETTE"
    run rm -f "$PALETTE"
  fi
  say "  unchanged  Fresh \"theme\" and \"editor.use_terminal_bg\""
fi

say "Merging settings into your config files:"
# merge MODE SRC DST [HOME]: see scripts/merge_config.py
merge() {
  mode="$1"; src="$REPO/$2"; shift 2
  if [ "$DRY" = 1 ]; then set -- "$@" --dry-run; fi
  if [ "$THEME" = 1 ]; then set -- "$@" --theme "$THEME_NAME"; fi
  if [ "$KEEP_THEME" = 1 ]; then set -- "$@" --keep-theme; fi
  python3 -I "$REPO/scripts/merge_config.py" "$mode" "$src" "$@" --backup-suffix ".bak.$TS"
}
merge block radian/radian_profile "$HOME/.radian_profile"
merge block r/Rprofile            "$HOME/.Rprofile"
merge block visidata/visidatarc   "$HOME/.visidatarc"
merge block tmux/tmux.conf        "$HOME/.tmux.conf"
merge fresh-json fresh/config.r-workspace.json "$HOME/.config/fresh/config.json" "$HOME"

install_radian_style() {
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
}
if [ "$THEME" = 1 ]; then install_radian_style; fi

say ""
say "Done. Next steps:"
say "  1. Optional, for plots: in R, install.packages(\"httpgd\")"
say "  2. Optional, for View(): pipx install visidata"
say "  3. If tmux is running, load the new settings: tmux source-file ~/.tmux.conf"
say "  4. Start the workspace: r-workspace path/to/file.R"
