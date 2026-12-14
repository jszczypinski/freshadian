"""Pygments style for radian. Uses only the terminal's 16 ANSI colors, so the terminal theme
decides the shades. Change the terminal theme and radian changes with it.

Colors mirror the Fresh theme `terminal-r`:
  keyword red, string green, comment dark gray, function call blue,
  number and constant magenta, operator cyan.

radian draws its prompt with prompt_toolkit. prompt_toolkit adds default colors with fixed RGB
values (grey completion menu, green built-in names, and more). When radian loads this style,
_use_terminal_colors() replaces those defaults with ANSI colors. It changes nothing outside radian.
"""
import re
import sys

from pygments.style import Style
from pygments.token import (
    Comment, Error, Keyword, Name, Number, Operator, Punctuation, String, Text, Token,
)


class FreshRStyle(Style):
    name = "fresh-r"
    background_color = ""
    styles = {
        Token: "",
        Text: "",
        Comment: "ansibrightblack",
        Keyword: "ansired",
        Keyword.Constant: "ansimagenta",
        Keyword.Pseudo: "ansiblue",
        Keyword.Namespace: "ansiblue",
        Name: "",
        Name.Function: "ansiblue",
        Number: "ansimagenta",
        String: "ansigreen",
        Operator: "ansicyan",
        Punctuation: "",
        Error: "",
    }


# prompt_toolkit UI classes that radian shows, in ANSI colors. "reverse" swaps the terminal's
# own foreground and background, so menus read well in dark and light themes.
_UI = {
    "cursor-column": "bg:ansibrightblack",
    "color-column": "bg:ansibrightblack",
    "matching-bracket.other": "bg:ansicyan ansiblack",
    "matching-bracket.cursor": "bg:ansired ansiblack",
    "multiple-cursors": "reverse",
    "line-number": "ansibrightblack",
    "tilde": "ansiblue",
    "validation-toolbar": "bg:ansired ansiblack",
    "window-too-small": "bg:ansired ansiblack",
    "completion-toolbar": "reverse",
    "completion-toolbar.arrow": "reverse bold",
    "completion-toolbar.completion": "reverse",
    "completion-toolbar.completion.current": "noreverse bold",
    "completion-menu": "reverse",
    "completion-menu.completion.current": "noreverse bold",
    "completion-menu.meta.completion": "reverse",
    "completion-menu.meta.completion.current": "noreverse",
    "completion-menu.multi-column-meta": "reverse",
    "completion-menu.completion fuzzymatch.outside": "",
    "readline-like-completions.completion fuzzymatch.outside": "ansibrightblack",
    "scrollbar.background": "bg:ansibrightblack",
    "scrollbar.button": "bg:ansiwhite",
    "auto-suggestion": "ansibrightblack",
    "trailing-whitespace": "ansibrightblack",
    "tab": "ansibrightblack",
    "aborting": "ansibrightblack bg:default noreverse noitalic nounderline noblink",
    "exiting": "ansibrightblack bg:default noreverse noitalic nounderline noblink",
    "digraph": "ansiblue",
}

_HEX = re.compile(r"\s*(?:fg:|bg:)?#[0-9a-fA-F]{3,6}\b")


def _use_terminal_colors():
    if "radian" not in sys.modules:
        return
    try:
        from prompt_toolkit.styles import defaults as d
    except Exception:
        return
    for name in ("PROMPT_TOOLKIT_STYLE", "WIDGETS_STYLE"):
        rules = getattr(d, name, None)
        if isinstance(rules, list):
            # Known classes get ANSI colors. Any other fixed color is removed.
            rules[:] = [(k, _UI.get(k, _HEX.sub("", v).strip())) for k, v in rules]
    # Default code colors: drop the fixed colors, keep bold or italic. FreshRStyle decides the colors.
    pyg = getattr(d, "PYGMENTS_DEFAULT_STYLE", None)
    if isinstance(pyg, dict):
        for k, v in list(pyg.items()):
            pyg[k] = _HEX.sub("", v).strip()


_use_terminal_colors()
