# freshadian: an R workspace in the terminal

![Fresh, radian and VisiData in one tmux window, dark terminal theme (Argonaut)](docs/theme-dark.png)

![The same window, light terminal theme (Solarized Light)](docs/theme-light.png)

This setup gives you an RStudio-like R workflow in the terminal. It uses
[Fresh](https://github.com/sinelaw/fresh) as the editor, [radian](https://github.com/randy3k/radian)
as the R console and tmux for the layout.

- `r-workspace file.R` opens a tmux window with Fresh on the left and radian on the right.
- Ctrl+Enter sends the current statement or the selection from Fresh to radian.
- Alt+V opens the data frame under the cursor in [VisiData](https://www.visidata.org),
  in a tmux pane below the editor.
- Plots go to an [httpgd](https://github.com/nx10/httpgd) page in the browser, with plot history.
- Optional (`./install.sh --theme`): radian and VisiData use the colors of your Fresh theme.

## Contents

- [Requirements](#requirements)
- [Install](#install)
- [Use](#use)
- [How it works](#how-it-works)
- [Files](#files)
- [Settings](#settings)
- [Known limits](#known-limits)
- [Troubleshooting](#troubleshooting)

## Requirements

| Program | Tested version | Needed for |
|---|---|---|
| [Fresh](https://github.com/sinelaw/fresh) | 0.5.10 | Editor. Plugins are TypeScript. |
| [tmux](https://github.com/tmux/tmux) | 3.6 | Layout and sending code |
| [radian](https://github.com/randy3k/radian) | 0.8.0 (installed with pipx) | R console |
| [R](https://www.r-project.org) | 4.6.2 | |
| [Python 3](https://www.python.org) | 3.14 | Send helper and installer (standard library only). The installer needs 3.11 or later. |
| [VisiData](https://www.visidata.org) | 3.5 | Optional: `View()` and Alt+V |
| R package [`httpgd`](https://github.com/nx10/httpgd) | 3.0.0 | Optional: plots in the browser |

The setup was built and tested on Ubuntu 26.04 under WSL2 (Windows 11), with the Alacritty terminal.
It also expects to work on plain Linux. On Linux, the plot page opens with `xdg-open` instead of
`explorer.exe`. The setup was not tested on other Linux distros or macOS.

## Install

1. Clone this repository.
2. Look at what the installer would do:

   ```sh
   ./install.sh --dry-run
   ```

3. Install:

   ```sh
   ./install.sh            # radian and VisiData use the terminal colors (default, --no-theme)
   ./install.sh --theme nord   # radian and VisiData use the colors of the Fresh theme "nord"
   ```

   The theme name is a [built-in Fresh theme](https://getfresh.dev/docs/features/themes)
   or a file `~/.config/fresh/themes/<name>.json`. Without a name, your current Fresh theme stays.
   If you have no theme, the installer uses `tokyo-night`. It also uses `tokyo-night` for an unknown name.

4. Optional: install VisiData and httpgd.

   ```sh
   pipx install visidata
   Rscript -e 'install.packages("httpgd")'
   ```

5. Open a new terminal, or make sure `~/.local/bin` is on your `PATH`.

The installer copies the files that belong only to this setup (launcher, plugin, grammar,
`rwork.R`). **If the file already exists on your drive and differs, the installer makes a backup `<file>.bak.<timestamp>`.**

Files that may also hold your own settings are merged, not replaced.
Before the installer changes a merged file, it saves a copy as `<file>.bak.<timestamp>`:

| File | How the installer changes it |
|---|---|
| `~/.Rprofile`, `~/.radian_profile`, `~/.visidatarc`, `~/.tmux.conf` | It adds a marked block at the end, or updates the block if it exists. Your other lines stay as they are. |
| `~/.config/fresh/config.json` | It adds or changes only this setup's keys (keybindings, R grammar, LSP setting). With `--theme`, also the theme and the editor background. |

The marked block looks like this:

```r
# >>> freshadian >>>
# This block is managed by freshadian/install.sh. Edits inside it are replaced on the next install.
...
# <<< freshadian <<<
```

- Put your own settings outside the block. The installer replaces any edit inside it.
- The block is added at the end of the file, so it runs last. Any options you set before it will be overwritten.
## Use

### Start

```sh
r-workspace analysis.R        # a file
r-workspace path/to/project   # a folder
r-workspace                   # the current folder
```

Inside tmux, `r-workspace` opens a new window in the current session.
Outside tmux, it uses the session `rdev` (or `$R_WORKSPACE_SESSION`) and attaches to it.
radian starts in the dir of the file or in the dir you give.

### Keys in Fresh and radian

| Key | Action |
|---|---|
| Ctrl+Enter (also Alt+Enter, Ctrl+J) | Send the selection, or the current statement, to radian. The cursor then moves to the next line with code. |
| Alt+- | Insert ` <- ` (also in radian)|
| Alt+V | Open the object under the cursor (or the selection) in VisiData |
| Alt+G | Open the plot page in the browser |

### Ctrl+Enter

Without a selection, Ctrl+Enter sends the statement on the cursor line. The cursor can be on any line of the statement.

- A statement continues while a bracket is open.
- A statement continues while a line ends with an operator, for example `+`, `,`, `|>`, `%>%`, `<-`, `>`, `:` or `$`.
- A statement continues after a header without its body: `function(x)`, `\(x)`, `if (...)`, `for (...)`,
  `while (...)`, `repeat` and `else`. So the body can start on the next line.
- Brackets, operators and `#` inside strings do not count. This includes strings over several lines and raw strings (`r"(...)"`).
- Inside a `{ }` block, for example a function body, Ctrl+Enter sends only the statement on the cursor line.
  On the line that opens or closes the block, it sends the whole block statement.
- Statements on the same line, such as `a <- 1; b <- 2`, are sent together.
- After a send, the cursor moves to the start of the next line with code. Blank lines and comment lines are skipped.
- On a blank line or a comment line, Ctrl+Enter sends the next statement below.
- In `.Rmd` and `.qmd` files, only the code in R chunks (`` ```{r} ``) counts. In prose or in a chunk of another language,
  Ctrl+Enter sends the first statement of the next R chunk.
- With a selection, Ctrl+Enter sends the selection and moves the cursor to its end.

### Data: `View()` and Alt+V

`View(x)` opens `x` in VisiData, in a tmux pane below the editor and console.
Press `q` to close it. Focus then returns to the pane you came from.

- Data frames, matrices, tables and vectors work. Row names become a `.rownames` column.
- Column types come from R: numbers sort as numbers, and dates are dates.
- NA shows as an empty cell.
- A new `View()` replaces the open viewer, so you never get two viewer panes.
- VisiData shows a temp saved copy of the data. It does not update when the data changes in R.

Useful VisiData keys:

| Key | Action |
|---|---|
| `[` / `]` | Sort the current column up / down |
| `/` | Search in the current column |
| `\|` | Select rows that match a pattern |
| `F` | Frequency table of the current column |
| `_` | Widen the current column to fit its text |
| `Ctrl+H` | Help |
| `q` | Close |

### Plots

The first plot of an R session starts httpgd and opens the plot page in your browser.
A later plot opens the page again only if no browser tab shows it, for example after you close the tab.
The page keeps a plot history, and it can zoom and export.
Use `plots()` in radian, or Alt+G in Fresh, to open the page again.

- An open page keeps a WebSocket connection to httpgd, and httpgd reports their number. With no connection, R opens the page.
  R does not count TCP connections, because a browser keeps them open for some time after the tab closes.
- R checks only after a command that adds a plot. `lines()` or `points()` on the current plot do nothing.
- After R opens the page, it does not open it again for 10 seconds. The browser needs this time to connect.
- If httpgd does not report its connections, R opens the page only at the first plot.
- `options(rwork.plots_open = FALSE)` never opens the page.

## How it works

### `r-workspace` (launcher)

A POSIX shell script. It does these steps:

1. It opens a tmux window with Fresh.
2. It splits the window: radian gets the right 45%.
3. It stores the radian pane id in the tmux window option `@r_pane`.
4. It checks tmux's `extended-keys` option. If the option is off, it shows a hint.
   It does not change the tmux server. The installer sets the option in `~/.tmux.conf`,
   so that Ctrl+Enter can reach Fresh.

It starts Fresh without `WAYLAND_DISPLAY`. On WSLg, Fresh's clipboard library otherwise
writes a warning on each copy, before it falls back to the X11 clipboard.

### Fresh plugin `r-tmux-send.ts` and `fresh-r-send-helper`

Each process the plugin starts costs about 100 ms in Fresh's plugin host. So the plugin starts no
process when you press Ctrl+Enter:

1. When Fresh opens, the plugin starts `fresh-r-send-helper`, a small Python program that keeps running.
2. Each press writes the code to a file in a temporary folder (`$XDG_RUNTIME_DIR/fresh-r-send-*`).
3. The helper sees the file at once (Linux inotify). It waits until R is idle.
4. The helper creates a busy file (`$XDG_RUNTIME_DIR/fresh-r-busy-<pane>`).
   Then it pastes the code into the radian pane with one tmux call (`load-buffer`, `paste-buffer -p`, `send-keys Enter`).
5. `rwork.R` deletes the busy file when the command ends, also after an error.
   After Ctrl+C the helper sees the prompt on the screen and stops waiting.
6. When Fresh closes, the helper stops and removes its folder.

A second press while R runs a command waits in a queue. The status line shows "waiting for R".
A selection with several top-level expressions ends the wait after the first expression.
The helper does not know about commands that you type in radian.

In a test, a send took about 70 to 100 ms from key press to output in radian.
If the helper cannot run, the plugin sends nothing and shows an error in Fresh's status bar.

The helper finds the radian pane in `@r_pane`. If that option is not set, it uses the pane to the right of Fresh.

The plugin keeps the buffer text and its scan in memory until you edit the buffer. So only the first press
after an edit reads the text again. In a test without radian, that press took about 90 ms, and later presses took about 15 ms.

To find the statement for Ctrl+Enter, the plugin scans the text from the top to the cursor. The next press
continues the scan from there. The scan reads strings, comments, brackets, operators and keywords, and it records where each statement starts and ends.
It does not start R, and it does not use R's parser. The rules are in [Ctrl+Enter](#ctrlenter).

### Colors: the Fresh theme

This part is installed only with `./install.sh --theme`. Without it, radian and VisiData use the terminal colors.
A later `./install.sh` without `--theme` moves the plugin to `<file>.bak.<timestamp>` and deletes `palette.json`.

With `--theme`, radian and VisiData use the colors of the active Fresh theme. They do not follow the terminal theme.
To change the colors, select another theme in Fresh (Ctrl+P, then "Select Theme").

- **Fresh:** the plugin `r-theme-colors.ts` writes the colors of the theme to `~/.config/r-workspace/palette.json`.
  It writes the file when Fresh starts, and about one second after you change the theme.
- **radian:** `fresh-r-style` is a Pygments style that reads this file when radian starts. Restart radian to see a new theme.
  The style also replaces the fixed default colors of prompt_toolkit (a grey completion menu, green built-in names).
- **VisiData:** `visidatarc` reads this file each time VisiData starts, so the next `View()` has the new colors.
  VisiData knows only numbered colors. So `visidatarc` gives the theme colors to the numbers from 240 of its tmux pane.
  Other panes do not change. Outside tmux, VisiData uses the terminal's 16 colors.
  In popup mode, the background stays the terminal's.

With `--theme NAME`, the installer sets the Fresh theme to NAME. It also sets
`editor.use_terminal_bg = false`, so Fresh uses the background of the theme. Without `--theme`, it does not change these keys.

radian's highlighter knows fewer kinds of code than Fresh. `function` has the color of `if`, and argument names have the color of variables.

Exact colors need a terminal with 24-bit color. The installer adds `RGB` to tmux's `terminal-features`, and
`r-workspace` sets `COLORTERM=truecolor`.

The installer does not change tmux colors. The pane borders and the status bar use the colors in
your own `~/.tmux.conf`. To make tmux follow the terminal theme, use color names there, not hex values:

```tmux
set -g status-style "bg=black,fg=brightwhite"
set -g pane-border-style "fg=brightblack"
set -g pane-active-border-style "fg=green"
setw -g window-status-current-style "bg=yellow,fg=black,bold"
```

tmux knows `black`, `red`, `green`, `yellow`, `blue`, `magenta`, `cyan`, `white`, the same names
with `bright` in front (`brightblack` …), and `default`.

### R syntax colors

- `R.sublime-syntax` is a custom R grammar for Fresh. It gives argument names, package names
  and `function` their own colors.
- The R language server colors code with "semantic tokens", which replace the grammar colors.
  The installer turns them off for R (`lsp.r.except_features`).

### R language server

Fresh starts the R language server ([languageserver](https://github.com/REditorSupport/languageserver))
for completion, hover help, diagnostics and go-to-definition. Install the R package `languageserver`.

Fresh's default command is `R --vanilla -e languageserver::run()`. `--vanilla` skips `~/.Renviron`,
so the server does not see libraries that `~/.Renviron` adds, for example a user library in `R_LIBS_USER`.
Then completion and help do not work for the packages in that library.
The installer sets `lsp.r.command` and `lsp.r.args` to `R --no-echo --no-restore --no-init-file -e languageserver::run()`.
This command reads `~/.Renviron` and skips `~/.Rprofile`.

### `rwork.R` (R side)

`rwork.R` defines `View()` and `plots()`, and sets httpgd as the plot device.
It attaches them as `tools:rwork`, so they come before `utils::View`.

R does not read `~/.Rprofile` when a project has its own `.Rprofile`, and renv projects do.
So `~/.radian_profile` also loads `rwork.R`. radian runs that file after R has started.

- `rwork.R` needs only base R. It uses `data.table::fwrite` when it is available, else `write.csv`.
- In an renv project, `plots()` loads httpgd from your user and system libraries for a moment.
  It then restores renv's library paths, so the renv library stays unchanged.
- `View()` writes `<name>.csv` and `<name>.csv.types` (the R column types) to a temporary folder.
  A hook in `~/.visidatarc` reads the types file.

### `visidatarc`

- Colors of the same theme as Fresh (see [Colors](#colors-the-fresh-theme)).
- No sidebar, no menu bar, thin column separators.
- No startup message. By default, VisiData downloads one from visidata.org at each start.
- The status box shows only warnings and errors. By default, it covers the data at start,
  and the first key press only closes it.
- Column types from R, empty NA cells, and R-style numbers (`25.3`, not `25.30`).

## Files

| In this repository | Installed to | Purpose |
|---|---|---|
| `bin/r-workspace` | `~/.local/bin/r-workspace` | Launcher |
| `bin/fresh-r-send-helper` | `~/.local/bin/fresh-r-send-helper` | Fast send helper |
| `fresh/plugins/r-tmux-send.ts` | `~/.config/fresh/plugins/` | Fresh plugin: send code, Alt+-, Alt+V, Alt+G |
| `fresh/plugins/r-theme-colors.ts` | `~/.config/fresh/plugins/` | Fresh plugin: writes the theme colors for radian and VisiData |
| `fresh/grammars/R.sublime-syntax` | `~/.config/fresh/grammars/` | R grammar |
| `fresh/config.r-workspace.json` | merged into `~/.config/fresh/config.json` | Keys, theme, grammar, LSP setting, editor background |
| `radian/radian_profile` | block in `~/.radian_profile` | radian colors, Alt+-, loads `rwork.R` |
| `radian/fresh-r-style/` | `~/.config/radian/fresh-r-style/` | Pygments style for radian, installed into radian's environment |
| `r/rwork.R` | `~/.config/r-workspace/rwork.R` | `View()`, `plots()`, plot device |
| `r/Rprofile` | block in `~/.Rprofile` | Loads `rwork.R` in plain R |
| `visidata/visidatarc` | block in `~/.visidatarc` | VisiData look and R column types |
| `tmux/tmux.conf` | block in `~/.tmux.conf` | `extended-keys`, so Ctrl+Enter reaches Fresh, and 24-bit color |
| `install.sh` | | Installer |
| `scripts/merge_config.py` | | Merges settings into your config files (used by `install.sh`) |

## Settings

| Setting | Where | Default | Effect |
|---|---|---|---|
| `R_WORKSPACE_SESSION` | shell | `rdev` | tmux session that `r-workspace` uses outside tmux |
| `R_HTTPGD_PORT` | shell or R | `8899` | Port of the plot page. A fixed port keeps the browser tab valid when R restarts. A second R session uses a free port. |
| `options(rwork.view = "popup")` | R | `"pane"` | Open VisiData in a tmux popup instead of a pane |
| `options(rwork.plots_open = FALSE)` | R | `TRUE` | Do not open the plot page when a new plot has no open browser tab |

## Known limits

- **Statement detection is a heuristic.** The plugin does not use R's parser. It may find the wrong
  statement in rare code. Select the code in this case.
- **A pipe or an `else` at the start of a line ends the statement above it.** R rejects this code at the
  top level, also in files that you run with `source()` or `Rscript`. Put the pipe or the `else` at the end of the line above.
- **`else` at the start of a line inside a `{ }` block.** R accepts this form in a block, for example in a
  function body. Ctrl+Enter on the `if` line sends only the `if` part. On the `else` line, it sends the `else` part alone,
  and R shows an error. Send the whole block from its first line, or select the lines.
- **Ctrl+Enter depends on the terminal.** Many terminals send Ctrl+Enter as a plain line feed,
  which Fresh sees as Ctrl+J. That is why Ctrl+J is also bound. So Ctrl+J cannot do anything else in Fresh.
- **tmux reads `~/.tmux.conf` only when it starts.** After the install, run `tmux source-file ~/.tmux.conf`
  in a running tmux, or start a new tmux server. Until then, Ctrl+Enter may not reach Fresh.
- **VisiData sorts NA first** when it sorts a column up. R puts NA last.

## Troubleshooting

| Problem | Check |
|---|---|
| Ctrl+Enter does nothing | Is Fresh running inside tmux? Started with `r-workspace`? Does the status bar show "no radian pane found"? |
| Fresh shows "R send helper failed" | Is `~/.local/bin/fresh-r-send-helper` installed and executable? Does `/usr/bin/python3` exist? Run `./install.sh`, then restart Fresh. |
| `View()` opens an old X11 window | `rwork.R` did not load. Check `"tools:rwork" %in% search()` in radian. Check that `~/.radian_profile` loads `rwork.R`. |
| `View()` opens nothing | Is `vd` on the `PATH` of the R session? `Sys.which("vd")` |
| radian does not use the theme colors | Restart radian. Check that `fresh-r-style` is installed in radian's environment and that `~/.radian_profile` sets `radian.color_scheme = "fresh-r"`. |
| Colors are close to the Fresh theme, but not exact | Run `tmux source-file ~/.tmux.conf`, then attach to tmux again. Check that `echo $COLORTERM` shows `truecolor`. |
| Grammar colors do not change | The R language server's semantic tokens may override them. Check `lsp.r.except_features` in Fresh's `config.json`. |
