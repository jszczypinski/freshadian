# rwork.R: terminal R workspace (Fresh + tmux + radian).
# Loaded by ~/.radian_profile (always, also in renv projects) and by ~/.Rprofile
# (plain R outside projects). A project .Rprofile, such as renv's, makes R skip ~/.Rprofile.
#
# View(x): opens x in VisiData in a tmux pane below (q closes it).
#   options(rwork.view = "popup") opens it in a tmux popup instead.
# plots(): httpgd page in the Windows browser (plot history, zoom, export).
#   A new plot opens the page only if no browser tab shows it. options(rwork.plots_open = FALSE) stops that.
# Busy file: fresh-r-send-helper creates it when it pastes code. R deletes it when the command
#   ends (also after an error), so the next send waits for the prompt.
# Alt+V (view object under cursor) and Alt+G (open plot page) in Fresh use these functions.
# Needs only base R. httpgd comes from the user and system libraries, also inside renv.

if (interactive() && !"tools:rwork" %in% search()) local({
  env <- new.env()

  # Libraries outside renv's project library. Used only for a moment to load httpgd,
  # so renv's library paths stay as they are.
  extra_libs <- unique(c(Sys.getenv("R_LIBS_USER"), "~/R_lib", "/usr/local/lib/R/site-library",
                         "/usr/lib/R/site-library", .Library))
  extra_libs <- normalizePath(extra_libs[nzchar(extra_libs) & dir.exists(extra_libs)])
  load_outside <- function(pkg) {
    if (requireNamespace(pkg, quietly = TRUE)) return(TRUE)
    old <- .libPaths()
    on.exit(.libPaths(old))
    .libPaths(c(old, extra_libs))   # project library first, then the others
    requireNamespace(pkg, quietly = TRUE)
  }

  # --- Data: View() -> VisiData in a tmux pane (or popup) ------------------------------
  env$View <- function(x, title) {
    if (missing(title)) title <- paste(deparse(substitute(x), nlines = 1L), collapse = " ")
    vd <- Sys.which("vd")
    if (Sys.getenv("TMUX") == "" || vd == "") {
      return(utils::View(x, title))   # no tmux or no VisiData: R's own viewer
    }
    df <- tryCatch({
      if (is.data.frame(x)) x
      else if (is.matrix(x) || is.table(x)) as.data.frame.matrix(as.matrix(x))
      else if (is.atomic(x) || is.factor(x)) data.frame(value = x)
      else as.data.frame(x)
    }, error = function(e) stop("View: cannot show an object of class ", class(x)[1L]))
    rn <- attr(df, "row.names")
    if (is.character(rn)) df <- cbind(.rownames = rn, as.data.frame(df, row.names = NULL))
    # CSV: VisiData's CSV reader removes quotes. NA is an empty cell.
    # The file name is the sheet name in VisiData, so use the title. One folder per view.
    dir <- tempfile("view-")
    dir.create(dir)
    safe <- substr(gsub("^_+|_+$", "", gsub("[^A-Za-z0-9._-]+", "_", title)), 1L, 60L)
    file <- file.path(dir, paste0(if (nzchar(safe)) safe else "data", ".csv"))
    # Column types for VisiData (CSV has none): read by the hook in ~/.visidatarc.
    type_of <- function(col) {
      if (inherits(col, c("Date", "POSIXt"))) "date"
      else if (is.factor(col) || is.logical(col)) "str"
      else if (is.integer(col)) "int"
      else if (is.numeric(col)) "float"
      else "str"
    }
    writeLines(paste(names(df), vapply(df, type_of, ""), sep = "\t"),
               paste0(file, ".types"), useBytes = TRUE)
    if (load_outside("data.table")) {
      data.table::fwrite(df, file, na = "", quote = "auto")
    } else {
      df[] <- lapply(df, function(col) if (is.list(col)) vapply(col, toString, "") else col)
      utils::write.csv(df, file, row.names = FALSE, na = "", fileEncoding = "UTF-8")
    }
    # Panes of this window: "active viewer id". A viewer pane has @rwork_view = 1.
    panes <- system2("tmux", c("list-panes", "-t", shQuote(Sys.getenv("TMUX_PANE")),
                               "-F", shQuote("#{pane_active} #{?@rwork_view,1,0} #{pane_id}")),
                     stdout = TRUE)
    p <- do.call(rbind, strsplit(panes, " ", fixed = TRUE))
    # Focus returns to the pane that had it (Fresh after Alt+V, radian after View()).
    # If a viewer has focus, return to radian.
    act <- p[p[, 1] == "1", , drop = FALSE]
    prev <- if (nrow(act) && act[1, 2] == "0") act[1, 3] else Sys.getenv("TMUX_PANE")
    # Only one viewer per window: close the old one.
    for (old in p[p[, 2] == "1", 3]) {
      f <- system2("tmux", c("show-options", "-pqv", "-t", shQuote(old), "@rwork_file"), stdout = TRUE)
      system2("tmux", c("kill-pane", "-t", shQuote(old)))
      if (length(f) && startsWith(f, tempdir())) unlink(dirname(f), recursive = TRUE)
    }
    # VisiData exits: delete the view folder, give focus back. R does not wait for it.
    cmd <- sprintf("%s %s; rm -rf %s; tmux select-pane -t %s",
                   shQuote(vd), shQuote(file), shQuote(dir), shQuote(prev))
    if (getOption("rwork.view", "pane") == "popup") {
      # Popup in the colors of the tmux theme (status bar and active pane border).
      opt <- function(o) system2("tmux", c("show-options", "-gv", o), stdout = TRUE)
      system2("tmux", c("display-popup", "-E", "-w", "95%", "-h", "90%", "-b", "rounded",
                        "-s", shQuote(opt("status-style")),
                        "-S", shQuote(opt("pane-active-border-style")),
                        "-T", shQuote(paste0(" ", title, " ")), shQuote(cmd)),
              wait = FALSE)
    } else {
      # Default: a normal tmux pane across the full window width, below the editor and console.
      vp <- system2("tmux", c("split-window", "-f", "-v", "-l", "60%", "-P", "-F", shQuote("#{pane_id}"),
                              "-t", shQuote(Sys.getenv("TMUX_PANE")), shQuote(cmd)),
                    stdout = TRUE)
      system2("tmux", c("set-option", "-p", "-t", shQuote(vp), "@rwork_view", "1"))
      system2("tmux", c("set-option", "-p", "-t", shQuote(vp), "@rwork_file", shQuote(file)))
    }
    invisible(x)
  }

  # --- Plots: httpgd --------------------------------------------------------------------
  # A fixed port, so the browser tab stays valid when R restarts. If the port is busy
  # (a second R session), httpgd takes a free port.
  port <- as.integer(Sys.getenv("R_HTTPGD_PORT", "8899"))
  options(httpgd.host = "127.0.0.1", httpgd.token = FALSE, httpgd.silent = TRUE)
  opened <- FALSE

  open_page <- function(url) {
    browser <- if (nzchar(Sys.which("explorer.exe"))) "explorer.exe" else "xdg-open"
    system2(browser, shQuote(url), wait = FALSE, stdout = FALSE, stderr = FALSE)
    opened <<- TRUE
  }

  env$plots <- function(open = TRUE) {
    if (!load_outside("httpgd")) stop("httpgd is not installed")
    if (!any(names(grDevices::dev.list()) == "unigd")) {
      ok <- tryCatch({ httpgd::hgd(port = port); TRUE }, error = function(e) FALSE)
      if (!ok) httpgd::hgd(port = 0L)
    }
    url <- httpgd::hgd_url()
    if (open) open_page(url)
    message("Plots: ", url)
    invisible(url)
  }

  # Default device: the first plot of a session starts httpgd. The task callback below opens the page.
  # If httpgd cannot load, R's normal device is used.
  default_device <- getOption("device")
  options(device = function(...) {
    ok <- tryCatch({
      env$plots(open = FALSE); TRUE
    }, error = function(e) { message("rwork: ", conditionMessage(e)); FALSE })
    if (!ok) {
      dev <- if (is.character(default_device)) get(default_device, mode = "function") else default_device
      if (is.function(dev)) dev(...) else grDevices::pdf(NULL)
    }
  })

  # Is the plot page open? An open httpgd page keeps a WebSocket connection to the server,
  # and httpgd reports their number ("WebSocket connections: N"). NA: cannot tell.
  # Do not count TCP connections: a browser keeps normal HTTP connections open for some time
  # after the tab closes.
  page_open <- function(dev) {
    status <- tryCatch(httpgd::hgd_details(which = dev)$status, error = function(e) "")
    n <- regmatches(status, regexpr("(?<=WebSocket connections: )[0-9]+", status, perl = TRUE))
    if (length(n) == 0L) NA else as.integer(n) > 0L
  }

  # New plot -> open the page if no tab shows it. R calls this after each top-level command.
  # It checks only when the plot count of the active httpgd device grows, so lines() or
  # points() on the current plot do nothing. A browser needs a moment to connect, so the page
  # does not open again within 10 s. If httpgd does not report its connections, the page
  # opens only at the first plot.
  last_hsize <- 0L
  last_dev <- 0L
  last_open <- 0   # seconds since 1970 of the last open
  addTaskCallback(function(...) {
    tryCatch({
      cur <- grDevices::dev.cur()
      if (names(cur) == "unigd") {
        n <- unigd::ugd_state(cur)$hsize
        if (cur != last_dev || n < last_hsize) last_hsize <- 0L   # a new httpgd device
        if (n > last_hsize && !isFALSE(getOption("rwork.plots_open", TRUE)) &&
            as.numeric(Sys.time()) - last_open > 10) {
          is_open <- page_open(cur)
          if (isFALSE(is_open) || (is.na(is_open) && !opened)) {
            open_page(httpgd::hgd_url(which = cur))
            last_open <<- as.numeric(Sys.time())
          }
        }
        last_hsize <<- n
        last_dev <<- cur
      }
    }, error = function(e) NULL)
    TRUE   # keep the callback
  }, name = "rwork_plots")

  # --- Send queue: tell fresh-r-send-helper that R is idle again ---------------------------
  # Same path as busy_file() in fresh-r-send-helper. A new R session deletes an old file.
  pane_id <- Sys.getenv("TMUX_PANE")
  if (nzchar(pane_id)) {
    busy <- file.path(Sys.getenv("XDG_RUNTIME_DIR", "/tmp"),
                      paste0("fresh-r-busy-", sub("^%", "", pane_id)))
    unlink(busy)
    set_idle <- function(...) { if (file.exists(busy)) unlink(busy); TRUE }
    addTaskCallback(set_idle, name = "rwork_idle")   # the command ended
    # An error skips task callbacks. Keep an error handler that the user already has.
    # An interrupt (Ctrl+C) has no hook: the helper then sees the prompt on the screen.
    old_error <- getOption("error")
    options(error = function() {
      set_idle()
      if (is.function(old_error)) old_error() else if (!is.null(old_error)) eval(old_error, globalenv())
    })
  }

  attach(env, name = "tools:rwork", warn.conflicts = FALSE)
})
