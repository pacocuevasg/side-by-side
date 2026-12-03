"""Package the extension for every browser.

    python3 scripts/build.py            # dist/side-by-side-chrome.zip and dist/side-by-side-firefox.zip
    python3 scripts/build.py --safari   # also builds the Safari app (macOS + Xcode) into dist/

Chrome, Edge, Brave and Opera use the same zip (it's also what you upload to the Edge Add-ons store).
"""
import json, os, shutil, subprocess, sys, zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EXT = os.path.join(ROOT, "extension")
DIST = os.path.join(ROOT, "dist")
GECKO_ID = "side-by-side@pacocuevasg.github.io"


def files():
    for base, _, names in os.walk(EXT):
        for n in sorted(names):
            if n.startswith("."):
                continue
            full = os.path.join(base, n)
            yield full, os.path.relpath(full, EXT)


def write_zip(path, manifest):
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as z:
        for full, rel in files():
            if rel == "manifest.json":
                z.writestr(rel, json.dumps(manifest, indent=2, ensure_ascii=False) + "\n")
            else:
                z.write(full, rel)
    print("  ", os.path.relpath(path, ROOT))


def firefox_manifest(m):
    m = json.loads(json.dumps(m))
    m["background"] = {"scripts": ["background.js"]}
    m["browser_specific_settings"] = {
        "gecko": {
            "id": GECKO_ID,
            "strict_min_version": "140.0",
            # Side by Side collects nothing (the sync server relays messages and keeps nothing).
            "data_collection_permissions": {"required": ["none"]},
        }
    }
    return m


def build_safari():
    proj = os.path.join(ROOT, "safari", "Side by Side", "Side by Side.xcodeproj")
    build = os.path.join(ROOT, "safari", "build")
    # The Xcode project keeps its own copy of the extension: refresh it from extension/ first.
    res = os.path.join(ROOT, "safari", "Side by Side", "Side by Side Extension", "Resources")
    shutil.rmtree(res)
    shutil.copytree(EXT, res, ignore=shutil.ignore_patterns(".*"))
    subprocess.run([
        "xcodebuild", "-project", proj, "-scheme", "Side by Side", "-configuration", "Release",
        "-derivedDataPath", build, "CODE_SIGN_IDENTITY=-", "CODE_SIGN_STYLE=Manual", "DEVELOPMENT_TEAM=",
        "-quiet", "build",
    ], check=True)
    app = os.path.join(build, "Build", "Products", "Release", "Side by Side.app")
    out = os.path.join(DIST, "side-by-side-safari-macos.zip")
    if os.path.exists(out):
        os.remove(out)
    # ditto keeps the app bundle's symlinks and signature intact.
    subprocess.run(["ditto", "-c", "-k", "--keepParent", app, out], check=True)
    print("  ", os.path.relpath(out, ROOT))


def main():
    os.makedirs(DIST, exist_ok=True)
    with open(os.path.join(EXT, "manifest.json"), encoding="utf-8") as f:
        manifest = json.load(f)
    print(f"Side by Side {manifest['version']}")
    write_zip(os.path.join(DIST, "side-by-side-chrome.zip"), manifest)
    write_zip(os.path.join(DIST, "side-by-side-firefox.zip"), firefox_manifest(manifest))
    if "--safari" in sys.argv:
        build_safari()


if __name__ == "__main__":
    main()
