# freshadian internals

This file explains how the setup works. For install and use, see the [README](../README.md).

## Files

| In this repository | Installed to | Purpose |
|---|---|---|
| `bin/r-workspace` | `~/.local/bin/r-workspace` | Launcher |
| `bin/fresh-r-send-helper` | `~/.local/bin/fresh-r-send-helper` | Fast send helper |
| `fresh/plugins/r-tmux-send.ts` | `~/.config/fresh/plugins/` | Fresh plugin: send code, Alt+-, Alt+V, Alt+G |
| `fresh/plugins/r-theme-colors.ts` | `~/.config/fresh/plugins/` | Only with `--theme`. Fresh plugin: writes the theme colors for radian and VisiData |
| `fresh/grammars/R.sublime-syntax` | `~/.config/fresh/grammars/` | R grammar |
| `fresh/config.r-workspace.json` | merged into `~/.config/fresh/config.json` | Keys, grammar, LSP setting |
| `radian/radian_profile` | block in `~/.radian_profile` | radian colors (only with `palette.json`), Alt+-, loads `rwork.R` |
| `radian/fresh-r-style/` | `~/.config/radian/fresh-r-style/` | Only with `--theme`. Pygments style for radian, installed into radian's environment |
| `r/rwork.R` | `~/.config/r-workspace/rwork.R` | `View()`, `plots()`, plot device |
| `r/Rprofile` | block in `~/.Rprofile` | Loads `rwork.R` in plain R |
| `visidata/visidatarc` | block in `~/.visidatarc` | VisiData look and R column types |
| `tmux/tmux.conf` | block in `~/.tmux.conf` | `extended-keys`, so Ctrl+Enter reaches Fresh, and 24-bit color |
| `install.sh` | | Installer |
| `scripts/merge_config.py` | | Merges settings into your config files (used by `install.sh`) |

## `r-workspace` (launcher)

A POSIX shell script. It does these steps:

1. It opens a tmux window with Fresh.
2. It splits the window: radian gets the right 45%.
3. It stores the radian pane id in the tmux window option `@r_pane`.
4. It checks tmux's `extended-keys` option. If the option is off, it shows a hint.
   It does not change the tmux server. The installer sets the option in `~/.tmux.conf`,
   so that Ctrl+Enter can reach Fresh.

It starts Fresh without `WAYLAND_DISPLAY`. On WSLg, Fresh's clipboard library otherwise
writes a warning on each copy, before it falls back to the X11 clipboard.

## Ctrl+Enter: statement rules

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

## Fresh plugin `r-tmux-send.ts` and `fresh-r-send-helper`

Each process the plugin starts costs about 100 ms in Fresh's plugin host. So the plugin starts no
process when you press Ctrl+Enter:

1. When Fresh opens, the plugin starts `fresh-r-send-helper`, a small Python program that keeps running.
2. Each press writes the code to a file in a temporary folder (`$XDG_RUNTIME_DIR/fresh-r-send-*`).
3. The helper sees the file at once (Linux inotify). It waits until R is idle.
4. The helper creates a busy file (`$XDG_RUNTIME_DIR/fresh-r-busy-<pane>`).
   Then it pastes the code into the radian pane with one tmux call (`load-buffer`, `paste-buffer -p`, `send-keys Enter`).
5. `rwork.R` deletes the busy file when the command ends, also after an error.
   After Ctrl+C the helper sees the prompt on the screen and stops waiting.
6. When Fresh closes, the helper stops. Fresh stops it with SIGKILL, so the folder stays.
   The next helper that starts removes the folders of helpers that no longer run.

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
It does not start R, and it does not use R's parser. The rules are in [Ctrl+Enter: statement rules](#ctrlenter-statement-rules).

## Plots: when the page opens

- An open page keeps a WebSocket connection to httpgd, and httpgd reports their number. With no connection, R opens the page.
  R does not count TCP connections, because a browser keeps them open for some time after the tab closes.
- R checks only after a command that adds a plot. `lines()` or `points()` on the current plot do nothing.
- After R opens the page, it does not open it again for 10 seconds. The browser needs this time to connect.
- If httpgd does not report its connections, R opens the page only at the first plot.

## Colors: the Fresh theme (`--theme`)

This part is installed only with `./install.sh --theme`. A later `./install.sh` without `--theme`
moves the plugin to `<file>.bak.<timestamp>` and deletes `palette.json`.

- **Fresh:** the plugin `r-theme-colors.ts` writes the colors of the theme to `~/.config/r-workspace/palette.json`.
  It writes the file when Fresh starts, and about one second after you change the theme.
- **radian:** `fresh-r-style` is a Pygments style that reads this file when radian starts. Restart radian to see a new theme.
  The style also replaces the fixed default colors of prompt_toolkit (a grey completion menu, green built-in names).
  `~/.radian_profile` selects the style only when `palette.json` exists.
- **VisiData:** `visidatarc` reads this file each time VisiData starts, so the next `View()` has the new colors.
  VisiData knows only numbered colors. So `visidatarc` gives the theme colors to the numbers from 240 of its tmux pane.
  Other panes do not change. Outside tmux, or without `palette.json`, VisiData uses the terminal's 16 colors.
  In popup mode, the background stays the terminal's.

With `--theme NAME`, the installer sets the Fresh theme to NAME. It also sets
`editor.use_terminal_bg = false`, so Fresh uses the background of the theme. Without `--theme`, it does not change these keys.

radian's highlighter knows fewer kinds of code than Fresh. `function` has the color of `if`, and argument names have the color of variables.

Exact colors need a terminal with 24-bit color. The installer adds `RGB` to tmux's `terminal-features`, and
`r-workspace` sets `COLORTERM=truecolor`.

The installer does not change tmux colors. The pane borders and the status bar use the colors in
your own `~/.tmux.conf`. To make tmux follow the terminal theme, use color names there
(for example `fg=brightblack`), not hex values.

## R syntax colors

- `R.sublime-syntax` is a custom R grammar for Fresh. It gives argument names, package names
  and `function` their own colors. Fresh's built-in R grammar colors most variables inside calls as functions.
- The R language server colors code with "semantic tokens", which replace the grammar colors.
  The installer turns them off for R (`lsp.r.except_features`).

## R language server

Fresh starts the R language server ([languageserver](https://github.com/REditorSupport/languageserver))
for completion, hover help, diagnostics and go-to-definition.

Fresh's default command is `R --vanilla -e languageserver::run()`. `--vanilla` skips `~/.Renviron`,
so the server does not see libraries that `~/.Renviron` adds, for example a user library in `R_LIBS_USER`.
Then completion and help do not work for the packages in that library.
The installer sets `lsp.r.command` and `lsp.r.args` to `R --no-echo --no-restore --no-init-file -e languageserver::run()`.
This command reads `~/.Renviron` and skips `~/.Rprofile`.

## `rwork.R` (R side)

`rwork.R` defines `View()` and `plots()`, and sets httpgd as the plot device.
It attaches them as `tools:rwork`, so they come before `utils::View`.

R does not read `~/.Rprofile` when a project has its own `.Rprofile`, and renv projects do.
So `~/.radian_profile` also loads `rwork.R`. radian runs that file after R has started.

- `rwork.R` needs only base R. It uses `data.table::fwrite` when it is available, else `write.csv`.
- In an renv project, `plots()` loads httpgd from your user and system libraries for a moment.
  It then restores renv's library paths, so the renv library stays unchanged.
- `View()` writes `<name>.csv` and `<name>.csv.types` (the R column types) to a temporary folder.
  A hook in `~/.visidatarc` reads the types file.

## `visidatarc`

- Colors of the same theme as Fresh, with `--theme` (see [Colors](#colors-the-fresh-theme---theme)).
- No sidebar, no menu bar, thin column separators.
- No startup message. By default, VisiData downloads one from visidata.org at each start.
- The status box shows only warnings and errors. By default, it covers the data at start,
  and the first key press only closes it.
- Column types from R, empty NA cells, and R-style numbers (`25.3`, not `25.30`).
