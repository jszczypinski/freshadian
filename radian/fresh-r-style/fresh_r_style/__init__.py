"""Pygments style for radian, with the colors of the Fresh theme.

The Fresh plugin r-theme-colors writes the colors to ~/.config/r-workspace/palette.json. radian reads
them when it starts. Without that file, radian keeps the default colors of prompt_toolkit and Pygments.

radian draws its prompt with prompt_toolkit. prompt_toolkit adds its own default colors (a grey
completion menu, green built-in names, and more). When radian loads this style,
_use_theme_colors() replaces those defaults. It changes nothing outside radian.
"""
import json
import os
import re
import sys

from pygments.style import Style
from pygments.token import Comment, Keyword, Name, Number, Operator, Punctuation, String, Token

try:
    with open(os.path.expanduser("~/.config/r-workspace/palette.json"), encoding="utf-8") as _fp:
        _PALETTE = json.load(_fp)
except (OSError, ValueError):
    _PALETTE = {}

_ANSI = ["black", "red", "green", "yellow", "blue", "magenta", "cyan", "gray", "brightblack", "brightred",
         "brightgreen", "brightyellow", "brightblue", "brightmagenta", "brightcyan", "white"]


def _c(key):
    """Color for Pygments: "#rrggbb", "ansiblue" or "" (terminal default)."""
    color = _PALETTE.get(key, "")
    if color.isdigit():
        return "ansi" + _ANSI[int(color)] if int(color) < 16 else ""
    return color


def _bg(key):
    return "bg:" + (_c(key) or "default")


class FreshRStyle(Style):
    name = "fresh-r"
    background_color = _c("bg")
    styles = {
        Token: _c("fg"),
        Comment: _c("comment"),
        Keyword: _c("keyword"),              # if, for. Also function: radian's lexer does not split them.
        Keyword.Constant: _c("constant"),
        Keyword.Type: _c("function"),        # c, list, data.frame
        Keyword.Pseudo: _c("function"),      # a call: name(
        Keyword.Namespace: _c("attribute"),  # library, require, source
        Name: _c("variable"),
        Number: _c("number"),
        String: _c("string"),
        Operator: _c("operator"),
        Punctuation: _c("punctuation_bracket"),
    }


_HEX = re.compile(r"\s*(?:fg:|bg:)?#[0-9a-fA-F]{3,6}\b")


def _use_theme_colors():
    if "radian" not in sys.modules or not _PALETTE:
        return
    try:
        from prompt_toolkit.output import ColorDepth
        from prompt_toolkit.output.vt100 import Vt100_Output
        from prompt_toolkit.styles import defaults as d
    except Exception:
        return
    # prompt_toolkit uses 256 colors by default. The exact theme colors need 24 bits.
    if os.environ.get("COLORTERM") in ("truecolor", "24bit"):
        Vt100_Output.get_default_color_depth = lambda self: self.default_color_depth or ColorDepth.DEPTH_24_BIT
    menu = f"{_bg('menu_bg')} {_c('menu_fg')}"
    match = _bg("menu_selected_bg")
    selected = f"{match} {_c('menu_selected_fg')} noreverse bold"
    dim = _c("comment")
    ui = {
        "matching-bracket.other": match,
        "matching-bracket.cursor": match + " bold",
        "completion-toolbar": menu,
        "completion-toolbar.arrow": menu + " bold",
        "completion-toolbar.completion": menu,
        "completion-toolbar.completion.current": selected,
        "completion-menu": menu,
        "completion-menu.completion.current": selected,
        "completion-menu.meta.completion": menu,
        "completion-menu.meta.completion.current": selected,
        "completion-menu.multi-column-meta": menu,
        "readline-like-completions.completion fuzzymatch.outside": dim,
        "scrollbar.background": _bg("menu_bg"),
        "scrollbar.button": _bg("comment"),
        "auto-suggestion": dim,
        "trailing-whitespace": dim,
        "tab": dim,
        "aborting": dim + " bg:default noreverse noitalic nounderline noblink",
        "exiting": dim + " bg:default noreverse noitalic nounderline noblink",
    }
    for name in ("PROMPT_TOOLKIT_STYLE", "WIDGETS_STYLE"):
        rules = getattr(d, name, None)
        if isinstance(rules, list):
            # Other fixed colors are removed.
            rules[:] = [(k, ui.get(k, _HEX.sub("", v).strip())) for k, v in rules]
    # Default code colors and bold: remove them. FreshRStyle decides the look.
    pyg = getattr(d, "PYGMENTS_DEFAULT_STYLE", None)
    if isinstance(pyg, dict):
        for k in pyg:
            pyg[k] = ""


_use_theme_colors()
