"""Merge this setup's settings into a user's config files. Used by install.sh.

  merge_config.py block SRC DST [--dry-run] [--backup-suffix SUFFIX]
      Put the contents of SRC into DST as a marked block:
          # >>> freshadian >>>
          ...
          # <<< freshadian <<<
      DST has a block:     replace only the text between the markers.
      DST has no block:    add the block at the end. Lines outside the block stay as they are.
      DST is a full copy from an earlier version of this setup (no markers, and its first
      line is the first line of SRC): replace the whole file with the block.
      Works for R and Python files ("#" comments).

  merge_config.py fresh-json SNIPPET DST HOME [--theme NAME [--keep-theme]] [--dry-run]
                  [--backup-suffix SUFFIX]
      Merge the keys in SNIPPET into Fresh's config.json. Other keys stay as they are.
      The theme keys ("theme", "editor.use_terminal_bg") are merged only with --theme.
      --theme NAME sets "theme" to NAME. With --keep-theme, a theme that DST has stays.

A file is written only if its content changes. Before a write, the old file is copied to
DST + SUFFIX. Prints one line per file: "same", "would ..." (dry run) or what it did.
"""
import json
import os
import re
import shutil
import sys

BEGIN = "# >>> freshadian >>>"
END = "# <<< freshadian <<<"
NOTE = "# This block is managed by freshadian/install.sh. Edits inside it are replaced on the next install."


def read(path):
    with open(path, encoding="utf-8") as fp:
        return fp.read()


def write(path, text, dry, suffix, action):
    if os.path.exists(path) and read(path) == text:
        print(f"  same       {path}")
        return
    if dry:
        print(f"  would {action} {path}")
        return
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    if os.path.exists(path):
        shutil.copy2(path, path + suffix)
        print(f"  backup     {path} -> {path}{suffix}")
    with open(path, "w", encoding="utf-8") as fp:
        fp.write(text)
    print(f"  {action:<10} {path}")


def merge_block(src, dst, dry, suffix):
    body = read(src).rstrip("\n")
    block = f"{BEGIN}\n{NOTE}\n{body}\n{END}\n"
    if not os.path.exists(dst):
        return write(dst, block, dry, suffix, "add")
    old = read(dst)
    pattern = re.compile(re.escape(BEGIN) + r".*?" + re.escape(END) + r"\n?", re.S)
    if pattern.search(old):
        new = pattern.sub(lambda _m: block, old, count=1)
        return write(dst, new, dry, suffix, "update")
    first_src = body.split("\n", 1)[0]
    first_dst = old.split("\n", 1)[0]
    if first_src.startswith("#") and first_dst == first_src:
        # A full copy written by an earlier version of install.sh: replace it.
        return write(dst, block, dry, suffix, "replace")
    sep = "" if old.endswith("\n") or not old else "\n"
    return write(dst, old + sep + "\n" + block, dry, suffix, "add")


THEME_EDITOR_KEYS = ("use_terminal_bg",)
# Bindings that an earlier version of this setup added. The merge removes them.
OLD_BINDINGS = [{"key": "Enter", "modifiers": ["alt"], "action": "r_tmux_send"}]


def merge_fresh_json(snippet, dst, home, dry, suffix, theme, keep_theme):
    """theme: the theme name, or None for no theme keys."""
    snip = json.loads(read(snippet).replace("{{HOME}}", home))
    cfg = json.loads(read(dst)) if os.path.exists(dst) else {"version": 4}
    editor = dict(snip.get("editor", {}))
    if theme and keep_theme and cfg.get("theme"):
        print(f"  theme      keep \"{cfg['theme']}\"")
    elif theme:
        cfg["theme"] = theme
        print(f"  theme      set \"{theme}\"")
    else:
        for k in THEME_EDITOR_KEYS:
            editor.pop(k, None)
    # Keybindings: replace any binding on the same key and modifiers, keep the rest.
    keys = {(b["key"], tuple(sorted(b.get("modifiers", [])))) for b in snip["keybindings"]}
    kept = [b for b in cfg.get("keybindings", [])
            if (b.get("key"), tuple(sorted(b.get("modifiers", [])))) not in keys and b not in OLD_BINDINGS]
    cfg["keybindings"] = kept + snip["keybindings"]
    cfg.setdefault("languages", {}).setdefault("r", {}).update(snip["languages"]["r"])
    lsp_r = cfg.setdefault("lsp", {}).setdefault("r", {})
    # Server command: Fresh's default uses R --vanilla, which skips ~/.Renviron and its library paths.
    for k in ("command", "args"):
        if k in snip["lsp"]["r"]:
            lsp_r[k] = snip["lsp"]["r"][k]
    ex = lsp_r.setdefault("except_features", [])
    for f in snip["lsp"]["r"]["except_features"]:
        if f not in ex:
            ex.append(f)
    cfg.setdefault("editor", {}).update(editor)
    text = json.dumps(cfg, indent=2) + "\n"
    if os.path.exists(dst) and json.loads(read(dst)) == cfg:
        print(f"  same       {dst}")
        return
    write(dst, text, dry, suffix, "merge" if os.path.exists(dst) else "add")


def main(argv):
    dry = "--dry-run" in argv
    keep_theme = "--keep-theme" in argv
    suffix = ".bak"
    theme = None
    if "--backup-suffix" in argv:
        suffix = argv[argv.index("--backup-suffix") + 1]
    if "--theme" in argv:
        theme = argv[argv.index("--theme") + 1]
    args = [a for i, a in enumerate(argv)
            if a not in ("--dry-run", "--keep-theme", "--theme", "--backup-suffix")
            and (i == 0 or argv[i - 1] not in ("--backup-suffix", "--theme"))]
    if args[:1] == ["block"] and len(args) == 3:
        merge_block(args[1], args[2], dry, suffix)
    elif args[:1] == ["fresh-json"] and len(args) == 4:
        merge_fresh_json(args[1], args[2], args[3], dry, suffix, theme, keep_theme)
    else:
        sys.exit(__doc__)


if __name__ == "__main__":
    main(sys.argv[1:])
