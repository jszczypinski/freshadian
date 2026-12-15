// r-tmux-send: send R code from Fresh to a radian pane in tmux.
// Command: "R: Send Selection or Line to radian" (bound to Ctrl+Enter, Alt+Enter and Ctrl+J in config.json).
// Command: "R: Insert Assignment Operator" (bound to Alt+-).
// Command: "R: View Object in VisiData" (bound to Alt+V). Needs View() from ~/.Rprofile.
// Command: "R: Show Plots in Browser" (bound to Alt+G). Needs plots() from ~/.Rprofile.
//
// Speed: each started process costs about 100 ms in the plugin host. So the send path starts
// NO process: it writes the code to a spool file, and a persistent helper process pastes it
// (see spool()). Fallback: ONE tmux process (set-buffer, paste-buffer and send-keys chained).
// The cursor moves before the send in both paths.
const editor = getEditor();

const BUFFER = "fresh-r-send";

let paneCache: string | null = null;   // radian pane id
let queue: Promise<void> = Promise.resolve();   // keeps sends in order

async function tmux(args: string[]): Promise<{ ok: boolean; out: string }> {
  try {
    const r = await editor.spawnHostProcess("tmux", args).result;
    return { ok: r.exit_code === 0, out: r.stdout.trim() };
  } catch (e) {
    return { ok: false, out: "" };
  }
}

// Radian pane: @r_pane (set by the launcher), else the pane right of this one.
async function findPane(): Promise<string | null> {
  if (!editor.getEnv("TMUX")) return null;
  const stored = await tmux(["show-option", "-wqv", "@r_pane"]);
  if (stored.ok && stored.out) return stored.out;
  const right = await tmux(["display-message", "-p", "-t", "{right-of}", "#{pane_id}"]);
  return right.ok && right.out ? right.out : null;
}

// Net bracket depth of one line, and the index where its comment starts (-1: no comment).
// Skips strings.
function scanLine(line: string): { depth: number; comment: number } {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "#") return { depth, comment: i };
    else if ("([{".includes(c)) depth++;
    else if (")]}".includes(c)) depth--;
  }
  return { depth, comment: -1 };
}

function bracketDepth(line: string): number {
  return scanLine(line).depth;
}

// A line that starts with `else` or a pipe continues the statement above it.
const ELSE_START = /^\s*else\b/;
const PIPE_START = /^(\s*)(\|>|%>%)\s*/;
function startsContinuation(line: string): boolean {
  return ELSE_START.test(line) || PIPE_START.test(line);
}

// R rejects both forms at the console, so rewrite the code before it is sent:
// - a pipe at the start of a line moves to the end of the code line above it.
// - an `else` at the start of a line: the statement is wrapped in { }, where R accepts it.
function fixContinuations(lines: string[]): string {
  const out = lines.slice();
  for (let i = 1; i < out.length; i++) {
    const m = PIPE_START.exec(out[i]);
    if (!m) continue;
    let j = i - 1;
    while (j > 0 && nextCode(out, j) !== j) j--;
    const { comment } = scanLine(out[j]);
    const code = comment < 0 ? out[j] : out[j].slice(0, comment);
    const note = comment < 0 ? "" : "  " + out[j].slice(comment);
    out[j] = code.trimEnd() + " " + m[2] + note;
    out[i] = m[1] + out[i].slice(m[0].length);
  }
  const text = out.join("\n");
  return out.slice(1).some((l) => ELSE_START.test(l)) ? "{\n" + text + "\n}" : text;
}

// True if the line ends with an operator, so the statement continues.
function continues(line: string): boolean {
  const code = line.replace(/#.*$/, "").trimEnd();
  return /(\+|-|\*|\/|\^|,|&|&&|\||\|\||\|>|%[^%]*%|<-|=|~)$/.test(code);
}

// First line at or after `from` that holds code (not blank, not only a comment).
function nextCode(all: string[], from: number): number {
  let n = from;
  while (n < all.length) {
    const t = all[n].trim();
    if (t !== "" && !t.startsWith("#")) break;
    n++;
  }
  return n;
}

// Length of a string in UTF-8 bytes. Fresh positions are byte offsets.
function utf8Len(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) { n += 4; i++; }
    else n += 3;
  }
  return n;
}

function isRBuffer(info: BufferInfo): boolean {
  return info.language.toLowerCase() === "r" || /\.(r|rmd|qmd)$/i.test(info.path);
}

// Fast path: a persistent helper (~/.local/bin/fresh-r-send-helper) watches a spool folder
// with inotify and pastes each file into radian. A send is then one replaceFile call
// (no process start in the plugin host). If the helper cannot run, paste() is the fallback.
const HOME = editor.getEnv("HOME") || "";
const HELPER = HOME + "/.local/bin/fresh-r-send-helper";
const SPOOL = (editor.getEnv("XDG_RUNTIME_DIR") || "/tmp") + "/fresh-r-send-" +
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
let helperId: number | null = null;
let helperBroken = false;
let seq = 0;

function startHelper(): boolean {
  if (helperBroken || !HOME || !editor.fileExists(HELPER)) return false;
  if (helperId !== null && editor.isProcessRunning(helperId)) return true;
  try {
    editor.createDir(SPOOL);
    const h = editor.spawnBackgroundProcess(HELPER, [SPOOL]);
    const id = h.processId;
    helperId = id;
    h.result.then((r) => {
      // Exit soon after start with an error: do not try again, use the fallback.
      if (helperId === id && r.exit_code !== 0 && r.exit_code !== -1) helperBroken = true;
      if (helperId === id) helperId = null;
    }, () => { if (helperId === id) { helperId = null; helperBroken = true; } });
    return true;
  } catch (e) {
    helperBroken = true;
    return false;
  }
}

// Returns true if the helper took the text.
function spool(text: string): boolean {
  if (!startHelper()) return false;
  return editor.replaceFile(SPOOL + "/" + (seq++) + ".R", text);
}

if (editor.getEnv("TMUX")) startHelper();   // warm start, so the first press is fast too

// Fallback: send text to the radian pane with one tmux process.
async function paste(text: string): Promise<void> {
  // tmux treats an argument that ends in ";" as a command separator. "\;" keeps it literal.
  const arg = text.endsWith(";") ? text.slice(0, -1) + "\\;" : text;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!paneCache) paneCache = await findPane();
    if (!paneCache) {
      editor.setStatus("r-tmux-send: no radian pane found (start with r-workspace)");
      return;
    }
    const r = await tmux([
      "set-buffer", "-b", BUFFER, "--", arg, ";",
      // -p: bracketed paste, so multi-line code stays one input. -d: drop the buffer.
      "paste-buffer", "-p", "-d", "-b", BUFFER, "-t", paneCache, ";",
      "send-keys", "-t", paneCache, "Enter",
    ]);
    if (r.ok) return;
    paneCache = null;   // pane gone: look it up again once
  }
  editor.setStatus("r-tmux-send: could not send to the radian pane");
}

registerHandler("r_tmux_send", async function () {
  try {
    const id = editor.getActiveBufferId();
    const info = editor.getBufferInfo(id);
    if (!info) return;
    if (!isRBuffer(info)) {
      editor.setStatus("r-tmux-send: not an R file");
      return;
    }
    if (!editor.getEnv("TMUX")) {
      editor.setStatus("r-tmux-send: not inside tmux (start with r-workspace)");
      return;
    }
    const cur = editor.getPrimaryCursor();
    if (!cur) return;

    let text = "";

    if (cur.selection && cur.selection.start !== cur.selection.end) {
      const a = Math.min(cur.selection.start, cur.selection.end);
      const b = Math.max(cur.selection.start, cur.selection.end);
      text = await editor.getBufferText(id, a, b);
      editor.setBufferCursor(id, b);
    } else if (cur.line !== null) {
      // One read of the buffer. Everything else is plain string work.
      const all = (await editor.getBufferText(id)).split("\n");
      // Byte offset of the start of a line, computed without more editor calls.
      const lineStart = (k: number) => {
        let p = 0;
        for (let i = 0; i < k; i++) p += utf8Len(all[i]) + 1;
        return p;
      };
      // On a blank or comment line: run the next line with code, like RStudio.
      let n = nextCode(all, cur.line);
      if (n >= all.length) {
        editor.setStatus("r-tmux-send: no more code below the cursor");
        return;
      }

      let depth = 0;
      const lines: string[] = [];
      while (n < all.length) {
        const t = all[n].replace(/\r$/, "");
        lines.push(t);
        depth += bracketDepth(t);
        n++;
        // A blank or comment line inside an open statement does not end it.
        if (lines.length > 1 && nextCode(all, n - 1) !== n - 1) continue;
        if (depth <= 0 && !continues(t)) {
          // The next code line may still continue the statement: `else`, `|>` or `%>%`.
          const k = nextCode(all, n);
          if (k < all.length && startsContinuation(all[k])) continue;
          break;
        }
      }
      // Do not send trailing blank or comment lines (reached when the file ends mid-statement).
      while (lines.length > 1 && nextCode(lines, lines.length - 1) !== lines.length - 1) { lines.pop(); n--; }
      text = fixContinuations(lines);
      const endLine = n - 1;

      // Cursor: start of the next line with code (skips blank and comment lines).
      // No code below: the line after the statement, so a further press does not send it again.
      // Last line of the file: end of that line.
      const next = nextCode(all, endLine + 1);
      const pos = next < all.length
        ? lineStart(next)
        : endLine + 1 < all.length
          ? lineStart(endLine + 1)
          : lineStart(endLine) + utf8Len(all[endLine].replace(/\r$/, ""));
      editor.setBufferCursor(id, pos);
    }

    if (text.trim() === "") return;
    sendToR(text);
  } catch (e) {
    editor.setStatus("r-tmux-send error: " + String(e));
  }
});

// Send code to radian: helper first, else one tmux process. Keeps sends in order.
function sendToR(text: string): void {
  if (spool(text)) return;
  // Do not make the cursor wait for tmux.
  queue = queue.then(() => paste(text)).catch((e) => {
    editor.setStatus("r-tmux-send error: " + String(e));
  });
}

// The R expression under the cursor, such as df, df$col, pkg::data or obj@slot.
// With a selection: the selected text.
async function exprAtCursor(id: number): Promise<string> {
  const cur = editor.getPrimaryCursor();
  if (!cur) return "";
  if (cur.selection && cur.selection.start !== cur.selection.end) {
    const a = Math.min(cur.selection.start, cur.selection.end);
    const b = Math.max(cur.selection.start, cur.selection.end);
    return (await editor.getBufferText(id, a, b)).trim();
  }
  if (cur.line === null) return "";
  const ls = await editor.getLineStartPosition(cur.line);
  const le = await editor.getLineEndPosition(cur.line);
  if (ls === null || le === null) return "";
  const line = (await editor.getBufferText(id, ls, le)).replace(/\r?\n$/, "");
  // Cursor byte offset -> JS string index.
  let col = 0;
  for (let bytes = 0; col < line.length && bytes < cur.position - ls; col++) {
    bytes += utf8Len(line[col]);
  }
  const isId = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}._$@:]/u.test(c);
  let a = col, b = col;
  while (isId(line[a - 1])) a--;
  while (isId(line[b])) b++;
  return line.slice(a, b).replace(/^[:$@]+|[:$@]+$/g, "");
}

// Alt+V: open the object under the cursor in VisiData (View() in ~/.Rprofile).
registerHandler("r_view_object", async function () {
  try {
    const id = editor.getActiveBufferId();
    const info = editor.getBufferInfo(id);
    if (!info || !isRBuffer(info)) return;
    const expr = await exprAtCursor(id);
    if (!expr) {
      editor.setStatus("r-view: no object under the cursor");
      return;
    }
    sendToR("View(" + expr + ")");
  } catch (e) {
    editor.setStatus("r-view error: " + String(e));
  }
});

// Alt+G: open the httpgd plot page in the browser (plots() in ~/.Rprofile).
registerHandler("r_show_plots", function () {
  sendToR("plots()");
});

// Alt+-: insert " <- " like RStudio and Positron.
registerHandler("r_insert_assign", async function () {
  try {
    const id = editor.getActiveBufferId();
    const info = editor.getBufferInfo(id);
    if (!info || !isRBuffer(info)) return;
    const cur = editor.getPrimaryCursor();
    if (!cur) return;
    let pos = cur.position;
    if (cur.selection && cur.selection.start !== cur.selection.end) {
      pos = Math.max(cur.selection.start, cur.selection.end);
      editor.setBufferCursor(id, pos);
    }
    let lead = " ";
    if (pos === 0) lead = "";
    else {
      const prev = await editor.getBufferText(id, pos - 1, pos);
      if (/[\s(\[{]/.test(prev) || prev === "") lead = "";
    }
    editor.insertAtCursor(lead + "<- ");
  } catch (e) {
    editor.setStatus("r-insert-assign error: " + String(e));
  }
});

editor.registerCommand(
  "R: Send Selection or Line to radian",
  "Send the selection, or the current statement, to the radian tmux pane",
  "r_tmux_send",
  null,
);

editor.registerCommand(
  "R: View Object in VisiData",
  "Open the object under the cursor, or the selection, in VisiData",
  "r_view_object",
  null,
);

editor.registerCommand(
  "R: Show Plots in Browser",
  "Open the httpgd plot page in the browser",
  "r_show_plots",
  null,
);

editor.registerCommand(
  "R: Insert Assignment Operator",
  "Insert ' <- ' at the cursor",
  "r_insert_assign",
  null,
);
