"""Finge la parte Android: serve l'app e tiene i file come fa Store.java."""
import http.server, json, base64, os, re, sys, threading, urllib.parse
WWW = os.path.join(os.path.dirname(__file__), '..', 'app', 'www')
MIME = {'html': 'text/html', 'js': 'text/javascript', 'mjs': 'text/javascript', 'css': 'text/css', 'svg': 'image/svg+xml', 'wasm': 'application/wasm', 'jpg': 'image/jpeg', 'png': 'image/png', 'woff2': 'font/woff2'}
OKPATH = re.compile(r'(data\.json|(photos|thumbs|inbox)/[a-z0-9-]+\.jpg)$')
NATIVE = """window.calls=[];window.Native={
 load(){const x=new XMLHttpRequest();x.open('GET','/media/data.json',false);x.send();return x.status===200?x.responseText:''},
 save(p,b){const x=new XMLHttpRequest();x.open('POST','/_save/'+p,false);x.send(b);return x.status===200},
 remove(p){const x=new XMLHttpRequest();x.open('POST','/_remove/'+p,false);x.send()},
 toGallery(p,n){calls.push(['toGallery',p,n])},pick(){calls.push(['pick']);setTimeout(()=>app.picked(window.nextPick||[]),50)},
 exportBackup(n){calls.push(['export',n]);setTimeout(()=>app.backup('export',true),20)},importBackup(){calls.push(['import'])},openSettings(){calls.push(['settings'])},clearInbox(){},awake(){},hasGallery(){return true}};"""
def serve(store, port=0):
    class H(http.server.BaseHTTPRequestHandler):
        def log_message(s, *a): pass
        def out(s, code, body=b'', mime='text/plain'):
            s.send_response(code); s.send_header('Content-Type', mime); s.send_header('Content-Length', str(len(body))); s.end_headers(); s.wfile.write(body)
        def do_GET(s):
            p = urllib.parse.unquote(s.path.split('?')[0]); base, rel = (store, p[7:]) if p.startswith('/media/') else (WWW, p[5:] if p.startswith('/www/') else p[1:])
            f = os.path.normpath(os.path.join(base, rel))
            if not f.startswith(os.path.normpath(base)) or not os.path.isfile(f): return s.out(404)
            s.out(200, open(f, 'rb').read(), MIME.get(f.rsplit('.', 1)[-1], 'application/octet-stream'))
        def do_POST(s):
            b = s.rfile.read(int(s.headers.get('Content-Length', 0))); _, op, rel = s.path.split('/', 2)
            if not OKPATH.match(rel): return s.out(400)
            f = os.path.join(store, rel); os.makedirs(os.path.dirname(f), exist_ok=True)
            if op == '_save': open(f, 'wb').write(base64.b64decode(b))
            elif os.path.exists(f): os.remove(f)
            s.out(200)
    h = http.server.ThreadingHTTPServer(('127.0.0.1', port), H); threading.Thread(target=h.serve_forever, daemon=True).start(); return h.server_address[1]
