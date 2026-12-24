"""Build the portable single-file version. Python 3 standard library only."""
from pathlib import Path
import json, base64, mimetypes, sys
root=Path(__file__).resolve().parent
def data(path):
    p=root/path
    mime={'.mp3':'audio/mpeg','.jpg':'image/jpeg','.ttf':'font/ttf','.png':'image/png','.m4a':'audio/mp4','.webp':'image/webp','.wav':'audio/wav'}.get(p.suffix.lower()) or mimetypes.guess_type(p.name)[0] or 'application/octet-stream'
    return f'data:{mime};base64,'+base64.b64encode(p.read_bytes()).decode('ascii')
config=json.loads((root/'chapters.json').read_text())
config.setdefault('editionId','chronicle-2026-v1')
for k in ['background','hero']:
    if not config[k].startswith('data:'):config[k]=data(config[k])
for c in config['chapters']:
    for k in ['music','photo']:
        if not c[k].startswith('data:'):c[k]=data(c[k])
style=(root/'style.css').read_text().replace('__SERIF__',data('assets/serif.ttf')).replace('__SANS__',data('assets/sans.ttf'))
html=(root/'template.html').read_text().replace('__STYLE__',style).replace('__CONFIG__',json.dumps(config,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')).replace('__SCRIPT__',(root/'app.js').read_text())
license_text=(root/'FONT_LICENSE.txt').read_text(errors='replace').replace('</script','<\\/script')
html=html.replace('</head>', '<script type="text/plain" id="font-license">'+license_text+'</script>\n</head>')
out=Path(sys.argv[1]) if len(sys.argv)>1 else root/'knight_chronicles.html'
out.write_text(html,encoding='utf-8')
print(out, out.stat().st_size)
