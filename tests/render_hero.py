"""Renders docs/src/hero.html to docs/hero.png (run tests/screenshots.py first)."""
import os
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
with sync_playwright() as p:
    b = p.chromium.launch()
    pg = b.new_page(viewport={"width": 1600, "height": 980}, device_scale_factor=1.5)
    pg.goto("file://" + ROOT + "/docs/src/hero.html")
    pg.wait_for_load_state("networkidle")
    pg.screenshot(path=ROOT + "/docs/hero.png")
    b.close()
print("saved docs/hero.png")
