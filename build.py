"""אורז את המשחק לקובץ HTML אחד שאפשר לשלוח לחברים.  שימוש: python3 build.py [קובץ-יעד]"""
import base64, pathlib, re, sys
root = pathlib.Path(__file__).parent
read = lambda p: (root / p).read_text(encoding='utf-8')
data = lambda f: 'data:' + ('font/woff2' if f.startswith('fonts') else 'image/webp') + ';base64,' + base64.b64encode((root / f).read_bytes()).decode()
css = re.sub(r'url\(((?:fonts|img)/[^)]+)\)', lambda m: 'url(' + data(m[1]) + ')', read('style.css'))
html = read('index.html').replace('<link rel="stylesheet" href="style.css">', '<style>' + css + '</style>')
html = re.sub(r'<script src="([^"]+)"></script>', lambda m: '<script>' + re.sub(r"'(img/[^']+)'", lambda i: "'" + data(i[1]) + "'", read(m[1])).replace('</script', '<\\/script') + '</script>', html)
out = pathlib.Path(sys.argv[1] if len(sys.argv) > 1 else 'dist/escape-ohad.html')
out.parent.mkdir(parents=True, exist_ok=True); out.write_text(html, encoding='utf-8'); print(out, len(html) // 1024, 'KB')
