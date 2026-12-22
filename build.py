# Bundles the app into one HTML file that runs straight from disk (double-click to open).
import json, pathlib
d = pathlib.Path(__file__).parent
html = (d/'index.html').read_text()
css = (d/'style.css').read_text(); js = (d/'app.js').read_text()
sites = json.loads((d/'sites.json').read_text())['sites']
icon = (d/'icon.svg').read_text().replace('"', "'").replace('#', '%23')
html = html.replace('<link rel="stylesheet" href="style.css">', f'<style>\n{css}\n</style>')
html = html.replace('<link rel="manifest" href="manifest.webmanifest">\n', '')
html = html.replace('<link rel="icon" href="icon.svg">', f'<link rel="icon" href="data:image/svg+xml,{icon}">')
data = json.dumps(sites, ensure_ascii=False).replace('</', '<\\/')
sky = (d/'skygrid.js').read_text()
html = html.replace('<script src="skygrid.js"></script>', f'<script>\n{sky}\n</script>')
camps = (d/'data'/'campsites-uk.json').read_text()
heritage = (d/'data'/'heritage-uk.json').read_text()
resv = (d/'data'/'reservoirs-uk.json').read_text().replace('</', '<\\/')
hotels = (d/'data'/'hotels-uk.json').read_text().replace('</', '<\\/')
cparks = (d/'data'/'countryparks-uk.json').read_text().replace('</', '<\\/')
airf = (d/'data'/'airfields-uk.json').read_text().replace('</', '<\\/')
stays = (d/'data'/'stays-uk.json').read_text().replace('</', '<\\/')
html = html.replace('<script src="app.js"></script>', f'<script>window.EMBEDDED_SITES = {data};</script>\n<script>window.EMBEDDED_CAMPS = {camps};</script>\n<script>window.EMBEDDED_HERITAGE = {heritage};</script>\n<script>window.EMBEDDED_STAYS = {stays};</script>\n<script>window.EMBEDDED_AIRF = {airf};</script>\n<script>window.EMBEDDED_CPARKS = {cparks};</script>\n<script>window.EMBEDDED_HOTELS = {hotels};</script>\n<script>window.EMBEDDED_RESV = {resv};</script>\n<script>\n{js}\n</script>')
(d/'dist').mkdir(exist_ok=True)
(d/'dist'/'Dark Sites.html').write_text(html)
print('built', len(html))
