"""Pygments style for radian, with the colors of Fresh's built-in theme tokyo-night.

radian draws its prompt with prompt_toolkit. prompt_toolkit adds its own default colors (a grey
completion menu, green built-in names, and more). When radian loads this style,
_use_theme_colors() replaces those defaults. It changes nothing outside radian.
"""
import os
import re
import sys

from pygments.style import Style
from pygments.token import Comment, Keyword, Name, Number, Operator, Punctuation, String, Token

BG, FG, DIM = "#1a1b26", "#c0caf5", "#565f89"
MENU_BG, MENU_SELECTED_BG = "#1f2335", "#3d59a1"


class FreshRStyle(Style):
    name = "fresh-r"
    background_color = BG
    styles = {
        Token: FG,
        Comment: DIM,
        Keyword: "#bb9af7",            # if, for. Also function: radian's lexer does not split them.
        Keyword.Constant: "#ff9e64",
        Keyword.Type: "#7aa2f7",       # c, list, data.frame
        Keyword.Pseudo: "#7aa2f7",     # a call: name(
        Keyword.Namespace: "#ff9e64",  # library, require, source
        Name: FG,
        Number: "#ff9e64",
        String: "#9ece6a",
        Operator: "#89ddff",
        Punctuation: "#a9b1d6",
    }


_HEX = re.compile(r"\s*(?:fg:|bg:)?#[0-9a-fA-F]{3,6}\b")


def _use_theme_colors():
    if "radian" not in sys.modules:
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
    menu = f"bg:{MENU_BG} {FG}"
    selected = f"bg:{MENU_SELECTED_BG} {FG} noreverse bold"
    ui = {
        "matching-bracket.other": f"bg:{MENU_SELECTED_BG}",
        "matching-bracket.cursor": f"bg:{MENU_SELECTED_BG} bold",
        "completion-toolbar": menu,
        "completion-toolbar.arrow": menu + " bold",
        "completion-toolbar.completion": menu,
        "completion-toolbar.completion.current": selected,
        "completion-menu": menu,
        "completion-menu.completion.current": selected,
        "completion-menu.meta.completion": menu,
        "completion-menu.meta.completion.current": selected,
        "completion-menu.multi-column-meta": menu,
        "readline-like-completions.completion fuzzymatch.outside": DIM,
        "scrollbar.background": f"bg:{MENU_BG}",
        "scrollbar.button": f"bg:{DIM}",
        "auto-suggestion": DIM,
        "trailing-whitespace": DIM,
        "tab": DIM,
        "aborting": DIM + " bg:default noreverse noitalic nounderline noblink",
        "exiting": DIM + " bg:default noreverse noitalic nounderline noblink",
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
