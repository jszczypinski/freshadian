"""Pygments style for radian. Uses ANSI color names, so the terminal palette decides the shades.

Colors mirror the Fresh theme `terminal-r`:
  keyword red, string green, comment dark gray, function call blue,
  number and constant magenta, operator cyan.
"""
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
