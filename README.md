# freshadian: an R workspace in the terminal

![Fresh with an R script, radian with the results, and the adsl dataset from pharmaverseadam in VisiData](docs/layout.png)

This setup gives you an RStudio-like R workflow in the terminal. It uses
[Fresh](https://github.com/sinelaw/fresh) as the editor, [radian](https://github.com/randy3k/radian)
as the R console and tmux for the layout.

- `r-workspace file.R` opens a tmux window with Fresh on the left and radian on the right.
- Ctrl+Enter sends the current statement or the selection from Fresh to radian.
- `View(x)` and Alt+V open a data frame in [VisiData](https://www.visidata.org), in a tmux pane.
- Plots go to an [httpgd](https://github.com/nx10/httpgd) page in the browser, with plot history.
- Optional: radian and VisiData use the colors of your Fresh theme.

## Requirements

| Program | Tested version | Needed for |
|---|---|---|
| [Fresh](https://github.com/sinelaw/fresh) | 0.5.10 | Editor |
| [tmux](https://github.com/tmux/tmux) | 3.6 | Layout and sending code |
| [radian](https://github.com/randy3k/radian) | 0.8.0 (installed with pipx) | R console |
| R | 4.6.2 | |
| Python | 3.14 | Send helper and installer (standard library only). The installer needs 3.11 or later. |
| [VisiData](https://www.visidata.org) | 3.5 | Optional: `View()` and Alt+V |
| R packages `languageserver`, `httpgd` | 0.3.22, 3.0.0 | Optional: completion and help, plots in the browser |

The setup is tested on Ubuntu 26.04 under WSL2. It may also work on plain Linux. It is not tested on macOS.

## Install

```sh
./install.sh --dry-run        # show what the installer would do
./install.sh                  # install. radian and VisiData use the terminal colors.
./install.sh --theme nord     # install. radian and VisiData use the colors of the Fresh theme "nord".
```

Then make sure that `~/.local/bin` is on your `PATH`. If tmux is running, run `tmux source-file ~/.tmux.conf`.

The installer changes these files. Before it changes a file, it saves a copy as `<file>.bak.<timestamp>`.

- **This setup's own files** (launcher, plugins, grammar, `rwork.R`): copied.
- **`~/.Rprofile`, `~/.radian_profile`, `~/.visidatarc`, `~/.tmux.conf`:** a marked block
  (`# >>> freshadian >>>`) at the end of the file. Put your own settings outside the block.
  The installer replaces any edit inside it. The block runs last, so it overwrites the same options set before it.
- **`~/.config/fresh/config.json`:** only this setup's keys (keybindings, R grammar, LSP setting). Other keys stay.

### Optional: theme colors

With `--theme NAME`, radian and VisiData use the colors of the active Fresh theme, not the terminal colors.

- NAME is a [built-in Fresh theme](https://getfresh.dev/docs/features/themes) or a file `~/.config/fresh/themes/NAME.json`.
- Without NAME, your current Fresh theme stays. If you have no theme, the installer uses `tokyo-night`.
  It also uses `tokyo-night` for an unknown NAME.
- The installer also sets `editor.use_terminal_bg = false`, so Fresh uses the background of the theme.
- To change the colors later, select another theme in Fresh (Ctrl+P, then "Select Theme"). Then restart radian.
- A later `./install.sh` without `--theme` removes the theme colors. It does not change your Fresh theme.

## Use

```sh
r-workspace analysis.R        # a file
r-workspace path/to/project   # a folder
r-workspace                   # the current folder
```

Inside tmux, `r-workspace` opens a new window. Outside tmux, it uses the tmux session `rdev` and attaches to it.
radian starts in the folder of the file or in the folder you give.

| Key | Action |
|---|---|
| Ctrl+Enter | Send the selection, or the current statement, to radian. The cursor moves to the next line with code. |
| Alt+- | Insert ` <- ` (also in radian) |
| Alt+V | Open the object under the cursor (or the selection) in VisiData |
| Alt+G | Open the plot page in the browser |

- **Ctrl+Enter** finds the full statement, also over several lines, in `.R`, `.Rmd` and `.qmd` files.
  The full rules are in [docs/internals.md](docs/internals.md#ctrlenter-statement-rules).
- **`View(x)`** opens `x` in VisiData below the editor. Press `q` to close it. VisiData shows a copy of the data.
  It does not update when the data changes in R. For VisiData keys, see the [VisiData docs](https://www.visidata.org/docs/).
- **Plots:** the first plot opens the plot page. A later plot opens it again only if no browser tab shows it.
  Use `plots()` in radian, or Alt+G in Fresh, to open the page.

The setup installs a custom R grammar, because Fresh's built-in R grammar colors most variables inside calls as functions.

## Settings

| Setting | Where | Default | Effect |
|---|---|---|---|
| `R_WORKSPACE_SESSION` | shell | `rdev` | tmux session that `r-workspace` uses outside tmux |
| `R_HTTPGD_PORT` | shell or R | `8899` | Port of the plot page. A fixed port keeps the browser tab valid when R restarts. A second R session uses a free port. |
| `options(rwork.view = "popup")` | R | `"pane"` | Open VisiData in a floating tmux popup over the editor, not in a pane |
| `options(rwork.plots_open = FALSE)` | R | `TRUE` | Never open the plot page. Use `plots()` or Alt+G. |

## Known limits

- **Statement detection is a heuristic.** The plugin does not use R's parser. It may find the wrong
  statement in rare code. Select the code in this case.
- **A pipe or an `else` at the start of a line ends the statement above it.** Put it at the end of the line above.
  Inside a `{ }` block, send the whole block from its first line, or select the lines.
- **Some terminals send Ctrl+Enter as Ctrl+J.** So Ctrl+J also sends code, and it cannot do anything else in Fresh.
- **VisiData sorts NA first** when it sorts a column up. R puts NA last.

## Troubleshooting

| Problem | Check |
|---|---|
| Ctrl+Enter does nothing | Start Fresh with `r-workspace`. Run `tmux source-file ~/.tmux.conf`, or start a new tmux server. Does the status bar show "no radian pane found"? |
| Fresh shows "R send helper failed" | Is `~/.local/bin/fresh-r-send-helper` executable? Does `/usr/bin/python3` exist? Run `./install.sh`, then restart Fresh. |
| `View()` opens an old X11 window | `rwork.R` did not load. Check `"tools:rwork" %in% search()` in radian, and the block in `~/.radian_profile`. |
| `View()` opens nothing | Is VisiData on the `PATH` of R? Check `Sys.which("vd")`. |
| No completion for some packages | The R language server does not see that library. See [docs/internals.md](docs/internals.md#r-language-server). |
| radian does not use the theme colors | Restart radian. Check that `fresh-r-style` is installed in radian's environment. |
| Theme colors are close, but not exact | Run `tmux source-file ~/.tmux.conf`, then attach to tmux again. `echo $COLORTERM` must show `truecolor`. |

How the setup works, and the full file list: [docs/internals.md](docs/internals.md).
