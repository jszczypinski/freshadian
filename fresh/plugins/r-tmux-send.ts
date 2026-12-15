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
// An awaited editor call costs up to about 50 ms, so the text and its scan are cached (see readDoc()).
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
  return right.ok && right.out && right.out !== editor.getEnv("TMUX_PANE") ? right.out : null;
}

// ---------------------------------------------------------------------------
// Statement finder for Ctrl+Enter. It scans each line once per version of the text. It knows
// strings (also raw strings and strings over several lines), comments, brackets, all R operators,
// and the keywords that need a body (function, \(x), if, for, while, repeat, else).
// A newline ends a statement only at statement level (top level or directly inside { }), and
// only when the statement is complete: no open bracket, no operator or keyword at its end.

interface Stmt {
  startLine: number;
  endLine: number;
  block: number;     // id of the { } block that holds the statement (0: top level)
  valid: boolean;    // false: shares a line with the { or the } of its block
}
// code[k]: line k holds code. The scan stops after line `scanned`, so later lines have no entry.
interface Scan {
  stmts: Stmt[]; code: boolean[]; lineStart: number[]; scanned: number;
  scanTo: (stop: number) => void;   // continues the scan, if line `stop` needs it
}
interface Frame {
  ch: string; header: boolean; id: number; openLine: number;
  cur: Stmt | null; lastLine: number; members: Stmt[];
}

const OPS = ["<<-", "->>", ":::", "|>", "||", "&&", "<=", ">=", "==", "!=", "<-", "->", ":=", "::", "**", "=>"];
const OP1 = "+-*/^<>!&|~?:$@=,\\";
const HEADER_KW = new Set(["function", "if", "for", "while"]);
// A character of a name: a letter, a digit, "." or "_". ASCII first, because a regex test per
// character is slow in the plugin host.
function isIdChar(c: string | undefined): boolean {
  if (c === undefined) return false;
  const k = c.charCodeAt(0);
  if (k < 128) return (k >= 97 && k <= 122) || (k >= 65 && k <= 90) || (k >= 48 && k <= 57) || k === 46 || k === 95;
  return /[\p{L}\p{N}]/u.test(c);
}

// The scan starts at line 1, because a string or a bracket can open on any line above the cursor.
// scanTo(stop) stops after the top-level statement that holds line `stop`. If that line has no code,
// it stops after the first top-level statement that starts below it. A later call continues from there, so a press further down does not scan the top again.
function scanR(src: string): Scan {
  const lineStart = [0];
  for (let i = 0; i < src.length; i++) if (src[i] === "\n") lineStart.push(i + 1);
  const code: boolean[] = new Array(lineStart.length).fill(false);
  const stmts: Stmt[] = [];
  const top: Frame = { ch: "{", header: false, id: 0, openLine: -1, cur: null, lastLine: 0, members: [] };
  const stack: Frame[] = [top];
  let nextId = 1;
  let line = 0;
  let pending = false;   // the last token needs more code: an operator, a keyword, or a header's ( )
  let prev = "";         // text of the last token
  let topStart = -1;     // first and last line of the last finished top-level statement
  let topEnd = -1;

  const block = (): Frame => {
    for (let k = stack.length - 1; k > 0; k--) if (stack[k].ch === "{") return stack[k];
    return top;
  };
  const finish = (f: Frame) => {
    if (!f.cur) return;
    f.cur.endLine = f.lastLine;
    if (f === top) { topStart = f.cur.startLine; topEnd = f.lastLine; }
    f.cur = null;
  };
  const token = (fromLine: number, text: string, needsMore: boolean) => {
    for (let k = fromLine; k <= line; k++) code[k] = true;
    const f = block();
    if (!f.cur) {
      f.cur = { startLine: fromLine, endLine: line, block: f.id, valid: true };
      stmts.push(f.cur);
      f.members.push(f.cur);
    }
    f.lastLine = line;
    pending = needsMore;
    prev = text;
  };
  // Index after a string that starts at i. Counts the newlines inside it.
  const skipString = (i: number): number => {
    const q = src[i];
    for (let j = i + 1; j < src.length; j++) {
      if (src[j] === "\\") j++;
      else if (src[j] === q) return j + 1;
      else if (src[j] === "\n") line++;
    }
    return src.length;
  };
  // Raw string r"(...)", R'[...]', r"--{...}--": index after it, or -1 if it is not one.
  const skipRaw = (i: number): number => {
    const q = src[i];
    let k = i + 1;
    while (src[k] === "-") k++;
    const open = "([{".indexOf(src[k]);
    if (open < 0) return -1;
    const term = ")]}"[open] + "-".repeat(k - i - 1) + q;
    const at = src.indexOf(term, k + 1);
    const end = at < 0 ? src.length : at + term.length;
    for (let j = i; j < end; j++) if (src[j] === "\n") line++;
    return end;
  };
  const closeBlock = (f: Frame, closeLine: number) => {
    finish(f);
    for (const m of f.members) m.valid = m.startLine > f.openLine && m.endLine < closeLine;
  };

  let i = 0;
  const scan: Scan = { stmts, code, lineStart, scanned: -1, scanTo };
  return scan;

  function scanTo(stop: number): void {
    const found = () => code[stop] ? topEnd >= stop : topStart > stop;
    if (scan.scanned === lineStart.length - 1 || (scan.scanned >= stop && found())) return;
    while (i < src.length) {
      const c = src[i];
      const from = line;
      if (c === "\n") {
        const f = stack[stack.length - 1];
        if (f.ch === "{" && !pending) finish(f);
        if (stack.length === 1 && !top.cur && line >= stop && found()) { scan.scanned = line; return; }
        line++;
        i++;
      } else if (" \t\r\f".includes(c)) {
        i++;
      } else if (c === "#") {
        while (i < src.length && src[i] !== "\n") i++;
      } else if (c === '"' || c === "'" || c === "`") {
        i = skipString(i);
        token(from, "str", false);
      } else if (isIdChar(c)) {
        let j = i;
        while (j < src.length && isIdChar(src[j])) j++;
        const w = src.slice(i, j);
        const raw = (w === "r" || w === "R") && (src[j] === '"' || src[j] === "'") ? skipRaw(j) : -1;
        if (raw > 0) {
          i = raw;
          token(from, "str", false);
        } else {
          i = j;
          token(from, w, HEADER_KW.has(w) || w === "repeat" || w === "else");
        }
      } else if ("([{".includes(c)) {
        const header = c === "(" && (HEADER_KW.has(prev) || prev === "\\");
        token(from, c, false);
        stack.push({ ch: c, header, id: nextId++, openLine: line, cur: null, lastLine: line, members: [] });
        i++;
      } else if (")]}".includes(c)) {
        let header = false;
        if (stack.length > 1) {
          const f = stack.pop() as Frame;
          header = f.header;
          if (f.ch === "{") closeBlock(f, line);
        }
        token(from, c, header);
        i++;
      } else if (c === ";") {
        const f = stack[stack.length - 1];
        if (f.ch === "{") finish(f);
        pending = false;
        prev = ";";
        i++;
      } else {
        let op = "";
        if (c === "%") {
          const k = src.indexOf("%", i + 1);
          const nl = src.indexOf("\n", i + 1);
          op = k > 0 && (nl < 0 || k < nl) ? src.slice(i, k + 1) : "%";
        } else {
          op = OPS.find((o) => src.startsWith(o, i)) ?? (OP1.includes(c) ? c : "");
        }
        i += op.length || 1;
        token(from, op || c, op !== "");
      }
    }
    // End of the buffer: close every open block. A block without its } has no close line.
    for (let k = stack.length - 1; k >= 0; k--) if (stack[k].ch === "{") closeBlock(stack[k], Infinity);
    scan.scanned = lineStart.length - 1;
  }
}

// Statement to send for a cursor on line `cur`: the smallest statement that holds the line.
// On a blank or comment line: the next statement below. Statements of the same block that share
// a line are sent together, because the plugin sends whole lines.
function pickStatement(sc: Scan, cur: number): { from: number; to: number } | null {
  const size = (s: Stmt) => s.endLine - s.startLine;
  let best: Stmt | null = null;
  for (const s of sc.stmts) {
    if (!s.valid) continue;
    if (sc.code[cur]) {
      if (s.startLine <= cur && cur <= s.endLine && (!best || size(s) < size(best))) best = s;
    } else if (s.startLine > cur && (!best || s.startLine < best.startLine ||
               (s.startLine === best.startLine && size(s) > size(best)))) {
      best = s;
    }
  }
  if (!best) return null;
  let from = best.startLine, to = best.endLine;
  for (let changed = true; changed;) {
    changed = false;
    for (const s of sc.stmts) {
      if (s.block !== best.block || !s.valid || s.startLine > to || s.endLine < from) continue;
      if (s.startLine < from || s.endLine > to) {
        from = Math.min(from, s.startLine);
        to = Math.max(to, s.endLine);
        changed = true;
      }
    }
  }
  return { from, to };
}

// Text of lines from..to, without carriage returns.
function statementText(src: string, sc: Scan, from: number, to: number): string {
  const a = sc.lineStart[from];
  const b = to + 1 < sc.lineStart.length ? sc.lineStart[to + 1] - 1 : src.length;
  return src.slice(a, b).replace(/\r$/gm, "");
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

// A part of the buffer that holds only R code: an R chunk of an .Rmd or .qmd file, or a whole R file.
// Each one has its own scan, so prose and an open bracket in another chunk have no effect.
interface Chunk { from: number; src: string; lineCount: number; scan: Scan | null }

// Cache of the last buffer read: its text as lines, its R chunks and the byte offsets of its lines.
// Any edit of the buffer drops it, so a press without an edit before it awaits nothing.
interface Doc { id: number; length: number; lines: string[]; chunks: Chunk[]; byteStart: number[] }
let doc: Doc | null = null;
let edits = 0;   // a read that overlaps an edit is not cached

// after_insert and after_delete miss bulk edits and undo. buffer_modified has them all, but it
// can come late. The length check in readDoc() is a second guard.
registerHandler("r_drop_doc", function (e: { buffer_id: number }) {
  edits++;
  if (doc && doc.id === e.buffer_id) doc = null;
});
for (const ev of ["after_insert", "after_delete", "buffer_modified", "after_file_revert", "buffer_closed"]) {
  editor.on(ev, "r_drop_doc");
}

// The R chunks of an R Markdown or Quarto file: the lines between ```{r ...} and its closing fence.
// Other fenced blocks are skipped, so a ```{r} shown inside a longer fence is not a chunk.
function findChunks(lines: string[]): Chunk[] {
  const chunks: Chunk[] = [];
  for (let k = 0; k < lines.length; k++) {
    const open = /^\s*(`{3,}|~{3,})\s*(.*)$/.exec(lines[k].trimEnd());
    if (!open || (open[1][0] === "`" && open[2].includes("`"))) continue;   // ```x``` is inline code
    const from = k + 1;
    const isClose = (s: string) => s.length >= open[1].length && s === open[1][0].repeat(s.length);
    for (k = from; k < lines.length && !isClose(lines[k].trim());) k++;
    if (/^\{\s*r\s*[\s,}]/i.test(open[2])) {
      chunks.push({ from, src: lines.slice(from, k).join("\n"), lineCount: k - from, scan: null });
    }
  }
  return chunks;
}

async function readDoc(info: BufferInfo): Promise<Doc> {
  if (doc && doc.id === info.id && doc.length === info.length) return doc;
  const at = edits;
  const src = await editor.getBufferText(info.id);
  const lines = src.split("\n");
  const chunks = /\.(rmd|qmd)$/i.test(info.path)
    ? findChunks(lines)
    : [{ from: 0, src, lineCount: lines.length, scan: null }];
  const d: Doc = { id: info.id, length: info.length, lines, chunks, byteStart: [0] };
  if (at === edits) doc = d;
  return d;
}

// Byte offset of the start of line k, computed without editor calls.
function lineByte(d: Doc, k: number): number {
  for (let i = d.byteStart.length; i <= k; i++) d.byteStart.push(d.byteStart[i - 1] + utf8Len(d.lines[i - 1]) + 1);
  return d.byteStart[k];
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

// One press at a time, so a press during a read cannot overtake the one before it.
// A very fast second press can still see the old cursor position and send the same statement.
let press: Promise<void> = Promise.resolve();
registerHandler("r_tmux_send", function () {
  press = press.then(sendAtCursor);
  return press;
});

async function sendAtCursor(): Promise<void> {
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
      const d = await readDoc(info);
      const all = d.lines;
      // The chunk that holds the cursor, else the first one below it that has code.
      let at = d.chunks.findIndex((c) => cur.line! < c.from + c.lineCount);
      let pick: { from: number; to: number } | null = null;
      for (; at >= 0 && at < d.chunks.length; at++) {
        const c = d.chunks[at];
        const line = Math.max(cur.line - c.from, -1);   // -1: the cursor is above the chunk
        c.scan ??= scanR(c.src);
        c.scan.scanTo(line);
        pick = pickStatement(c.scan, line);
        if (pick) break;
      }
      if (!pick) {
        editor.setStatus("r-tmux-send: no more code below the cursor");
        return;
      }
      const c = d.chunks[at];
      const sc = c.scan!;
      text = statementText(c.src, sc, pick.from, pick.to);
      const endLine = c.from + pick.to;

      // Cursor: start of the next line with code (skips blank lines, comment lines and prose).
      // No code below: the line after the statement, so a further press does not send it again.
      // Last line of the file: end of that line.
      const hasCode = (k: number) => k - c.from <= sc.scanned ? sc.code[k - c.from] : !/^\s*(#|$)/.test(all[k]);
      let next = -1;
      for (let j = at; j < d.chunks.length && next < 0; j++) {
        const { from, lineCount } = d.chunks[j];
        for (let k = j === at ? endLine + 1 : from; k < from + lineCount && next < 0; k++) if (hasCode(k)) next = k;
      }
      const pos = next >= 0
        ? lineByte(d, next)
        : endLine + 1 < all.length
          ? lineByte(d, endLine + 1)
          : lineByte(d, endLine) + utf8Len(all[endLine].replace(/\r$/, ""));
      editor.setBufferCursor(id, pos);
    }

    if (text.trim() === "") return;
    sendToR(text);
  } catch (e) {
    editor.setStatus("r-tmux-send error: " + String(e));
  }
}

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
async function exprAtCursor(info: BufferInfo): Promise<string> {
  const cur = editor.getPrimaryCursor();
  if (!cur) return "";
  if (cur.selection && cur.selection.start !== cur.selection.end) {
    const a = Math.min(cur.selection.start, cur.selection.end);
    const b = Math.max(cur.selection.start, cur.selection.end);
    return (await editor.getBufferText(info.id, a, b)).trim();
  }
  if (cur.line === null) return "";
  const d = await readDoc(info);
  const ls = lineByte(d, cur.line);
  const line = (d.lines[cur.line] ?? "").replace(/\r$/, "");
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
    const expr = await exprAtCursor(info);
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
