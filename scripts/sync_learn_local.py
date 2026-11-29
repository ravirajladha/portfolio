"""Copy the Learn tracks (LLD, HLD, ...) into the ai-ml study repo as plain Markdown, for offline reading.

    python scripts/sync_learn_local.py                      # -> C:/dev/ai-ml/system-design (or ~/dev/ai-ml on WSL)
    python scripts/sync_learn_local.py --dest D:/notes/design

Writes <dest>/<track>/<NN-section>/<NN-lesson>.md, a README.md per track and one top-level README.md index.
Site links like /learn/lld/02-solid/01-single-responsibility become relative links between the copied files.
The site (src/content/learn) is the source of truth: edit there, then re-run this script.
"""

import argparse
import re
import shutil
from pathlib import Path

SRC = Path(__file__).resolve().parent.parent / "src" / "content" / "learn"


def default_dest() -> Path:
    for root in (Path("C:/dev/ai-ml"), Path.home() / "dev" / "ai-ml"):
        if root.exists():
            return root / "system-design"
    raise SystemExit("ai-ml repo not found; pass --dest")


def front(text: str) -> tuple[dict[str, str], str]:
    m = re.match(r"^---\r?\n(.*?)\r?\n---\r?\n?(.*)$", text, re.S)
    if not m:
        return {}, text
    meta = {}
    for line in m.group(1).splitlines():
        if ":" in line:
            k, v = line.split(":", 1)
            meta[k.strip()] = re.sub(r"\s+#.*$", "", v).strip()
    return meta, m.group(2)


def relink(body: str, here: Path, dest: Path) -> str:
    def fix(m: re.Match) -> str:
        target = dest / (m.group(1) + ".md")
        rel = Path(*([".."] * len(here.relative_to(dest).parts))) / target.relative_to(dest)
        return f"]({rel.as_posix()})"
    return re.sub(r"\]\(/learn/([^)#\s]+)\)", fix, body)


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--dest", type=Path, default=None)
    dest = (ap.parse_args().dest or default_dest()).resolve()
    tracks_index = ["# System design notes", "", "Offline copy of the Learn tracks from my site. Edit the originals in the portfolio repo (`src/content/learn`), then re-run `scripts/sync_learn_local.py`.", ""]
    count = 0
    for track_dir in sorted(p for p in SRC.iterdir() if p.is_dir()):
        tmeta, _ = front((track_dir / "_track.md").read_text(encoding="utf-8"))
        out_track = dest / track_dir.name
        if out_track.exists():
            shutil.rmtree(out_track)
        lines = [f"# {tmeta.get('title', track_dir.name)}", "", tmeta.get("summary", ""), ""]
        n = 0
        for sec_dir in sorted(p for p in track_dir.iterdir() if p.is_dir()):
            cmeta, _ = front((sec_dir / "_category.md").read_text(encoding="utf-8")) if (sec_dir / "_category.md").exists() else ({}, "")
            lessons = sorted(p for p in sec_dir.glob("*.md") if not p.name.startswith("_"))
            if not lessons:
                continue
            lines += [f"## {cmeta.get('title', sec_dir.name)}", "", cmeta.get("summary", ""), ""]
            for lesson in lessons:
                meta, body = front(lesson.read_text(encoding="utf-8"))
                out = out_track / sec_dir.name / lesson.name
                out.parent.mkdir(parents=True, exist_ok=True)
                head = f"# {meta.get('title', lesson.stem)}\n\n*{meta.get('level', '')} · {meta.get('minutes', '?')} min · {meta.get('summary', '')}*\n\n"
                out.write_text(head + relink(body, out.parent, dest), encoding="utf-8")
                lines.append(f"- [ ] [{meta.get('title', lesson.stem)}]({sec_dir.name}/{lesson.name}) · {meta.get('minutes', '?')} min")
                n += 1
            lines.append("")
        (out_track / "README.md").write_text("\n".join(lines), encoding="utf-8")
        tracks_index.append(f"- [{tmeta.get('title', track_dir.name)}]({track_dir.name}/README.md): {n} lessons")
        count += n
    (dest / "README.md").write_text("\n".join(tracks_index) + "\n", encoding="utf-8")
    print(f"{count} lessons -> {dest}")


if __name__ == "__main__":
    main()
