"""
Builds the upload package for a normal web host (e.g. Hostinger), no Python needed there.

    python build_web.py

Output:
    deploy/fqxi_web/       the game, ready to upload (index.html at its top)
    deploy/fqxi_web.zip    the same folder as one zip

The working folder uses absolute paths (/fqxi/...) for serve.py. The package rewrites
them to relative paths, so the game runs from any folder on the server
(public_html/, public_html/fqxi/, public_html/games/cat/ ...).
Only files the game uses are copied: no backups, patch scripts, PSDs, zips or dev server.
Run it again after every change to the game.
"""
import re, shutil, zipfile
from pathlib import Path

ROOT = Path(__file__).parent
OUT = ROOT / "deploy" / "fqxi_web"
ZIP = ROOT / "deploy" / "fqxi_web.zip"

# Code and style files at the top of the package: "/fqxi/x" -> "x" (relative to index.html)
TOP_FILES = ["index.html", "app.js", "dev-tools.js", "level-access.js", "timer-tick.js",
             "physics-hud.js", "physics-hud.css", "tooltip-unifier.js", "index.css",
             "mobile-app.js", "manifest.webmanifest", "touch-controls.js",
             "intro-screen.css", "sfx.js"]
# Files in sub folders. JS/HTML resolve against the page, CSS against its own folder.
SUB_FILES = {"perf/baked-shadows.js": "", "popups/end-popup.js": "", "popups/end-popup.html": "",
             "popups/end-popup.css": "../", "styles/game-scene.css": "../", "styles/tailwind.css": "../"}
# Asset files the game loads are found by scanning the code; these are added on top.
EXTRA_ASSETS = ["assets/music/Timer Ticking Clock.wav"]
WHOLE_FOLDERS = ["assets/static", "assets/icons"]          # small images, some loaded from CSS/HTML
SKIP = re.compile(r"\.(psd|zip)$|- Copy", re.I)


def rewrite(text, prefix):
    return text.replace("/fqxi/", prefix)


def main():
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    code = ""
    for name in TOP_FILES:
        src = (ROOT / name).read_text(encoding="utf-8")
        code += src
        (OUT / name).write_text(rewrite(src, ""), encoding="utf-8")
    for name, prefix in SUB_FILES.items():
        src = (ROOT / name).read_text(encoding="utf-8")
        code += src
        (OUT / name).parent.mkdir(parents=True, exist_ok=True)
        (OUT / name).write_text(rewrite(src, prefix), encoding="utf-8")

    assets = set(re.findall(r"/fqxi/(assets/[^\"'`)]+?\.(?:png|jpe?g|svg|gif|webp|mp3|wav|ogg))", code))
    assets.update(EXTRA_ASSETS)
    for folder in WHOLE_FOLDERS:
        assets.update(p.relative_to(ROOT).as_posix() for p in (ROOT / folder).rglob("*") if p.is_file())
    missing = []
    for a in sorted(assets):
        src = ROOT / a
        if SKIP.search(a):
            continue
        if not src.exists():
            missing.append(a)
            continue
        (OUT / a).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, OUT / a)

    cache_bust()

    leftover = [f for f in ["app.js", "index.html"] if "/fqxi/" in (OUT / f).read_text(encoding="utf-8")]
    if ZIP.exists():
        ZIP.unlink()
    with zipfile.ZipFile(ZIP, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(OUT.rglob("*")):
            if p.is_file():
                z.write(p, p.relative_to(OUT).as_posix())

    size = sum(p.stat().st_size for p in OUT.rglob("*") if p.is_file())
    print(f"Package: {OUT}  ({size/1048576:.1f} MB, {sum(1 for p in OUT.rglob('*') if p.is_file())} files)")
    print(f"Zip:     {ZIP}  ({ZIP.stat().st_size/1048576:.1f} MB)")
    if missing:
        print("Referenced but missing (game will show these as not found):", *missing, sep="\n  ")
    if leftover:
        print("WARNING: absolute /fqxi/ paths left in", leftover)


def cache_bust():
    """Add ?v=<build time> to the game's own files, so phones and browsers load the new
    version right after an upload instead of an old cached copy."""
    import time, datetime
    try:
        from zoneinfo import ZoneInfo
        now = datetime.datetime.now(ZoneInfo("Europe/Warsaw"))
    except Exception:
        now = datetime.datetime.now()
    v = now.strftime("%Y%m%d%H%M%S")
    label = now.strftime("v %Y-%m-%d %H:%M")
    own = r'((?:src|href)="(?!https?:|data:)[^"?]+\.(?:js|css|webmanifest))"'
    page = OUT / "index.html"
    html = re.sub(own, r'\1?v=' + v + '"', page.read_text(encoding="utf-8"))
    # Small build stamp in the bottom-right corner, so you can tell which upload is live.
    stamp = ('<div id="build-version" style="position:fixed;right:max(6px,env(safe-area-inset-right));'
             'bottom:max(2px,env(safe-area-inset-bottom));z-index:9999;pointer-events:none;'
             'font:500 9px/1.2 Poppins,sans-serif;color:#fff;opacity:.55;text-shadow:0 0 2px #000">'
             + label + '</div>')
    html = html.replace("</body>", stamp + "\n</body>", 1)
    page.write_text(html, encoding="utf-8")
    js = OUT / "popups/end-popup.js"
    js.write_text(js.read_text(encoding="utf-8").replace('end-popup.html"', 'end-popup.html?v=' + v + '"'), encoding="utf-8")
    for css in OUT.rglob("*.css"):
        t = css.read_text(encoding="utf-8")
        css.write_text(re.sub(r'url\(([^)?"\']+\.(?:png|jpe?g|svg|webp))\)', r'url(\1?v=' + v + ')', t), encoding="utf-8")


if __name__ == "__main__":
    main()
