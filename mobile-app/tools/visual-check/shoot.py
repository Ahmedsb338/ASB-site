"""Renders the harness bundle in headless Chromium at phone / tablet / desktop widths and reports horizontal overflow. Usage: python3 shoot.py <outdir>"""
import sys, json, pathlib
from playwright.sync_api import sync_playwright
here = pathlib.Path(__file__).parent; out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
html = here / 'out' / 'index.html'
html.write_text('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><div id="root"></div><script src="bundle.js"></script></body></html>')
sizes = {'phone': (360, 1500), 'tablet': (820, 1300), 'desktop': (1366, 1000)}
jobs = json.loads(sys.argv[2]) if len(sys.argv) > 2 else []
report = []
with sync_playwright() as p:
    b = p.chromium.launch()
    for j in jobs:
        w, h = sizes[j['size']]
        pg = b.new_page(viewport={'width': w, 'height': h})
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:160]))
        pg.goto(f"file://{html}?page={j['page']}&lang={j['lang']}&theme={j['theme']}&role={j.get('role','master')}")
        pg.wait_for_timeout(500)
        if j.get('click'):
            try: pg.get_by_text(j['click'], exact=True).first.click(timeout=2000); pg.wait_for_timeout(400)
            except Exception as e: errs.append('click failed: ' + str(e)[:80])
        over = pg.evaluate("""() => { const W = window.innerWidth; let m = 0, who = '';
          for (const e of document.querySelectorAll('#root *')) { const r = e.getBoundingClientRect(); if (r.width === 0) continue; const o = Math.max(r.right - W, -r.left); if (o > m + 0.5) { m = o; who = (e.textContent || e.tagName).slice(0, 30); } }
          const sc = [...document.querySelectorAll('#root *')].filter((e) => e.tagName !== 'INPUT' && e.tagName !== 'TEXTAREA' && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== 'visible' && getComputedStyle(e).whiteSpace !== 'nowrap').length;
          return Math.round(m) + (sc ? 1000 : 0); }""")
        name = f"{j['page']}_{j['size']}_{j['lang']}_{j['theme']}.png"
        pg.screenshot(path=str(out / name), full_page=True)
        report.append({'file': name, 'h_overflow_px': over, 'errors': errs}); pg.close()
    b.close()
print(json.dumps(report, indent=1))
