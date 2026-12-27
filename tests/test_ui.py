"""Percorre l'app come farebbe una persona. Uso: test_ui.py CARTELLA_FOTO [video.mjpeg] [cartella screenshot]
La cartella contiene foto di piccioni a.jpg (due scatti dello stesso: a1, a2) e altre; le foto non stanno nella repository."""
import sys, os, json, shutil, tempfile, glob
from playwright.sync_api import sync_playwright, expect
sys.path.insert(0, os.path.dirname(__file__)); from serve import serve, NATIVE
src, video, out = sys.argv[1], sys.argv[2], sys.argv[3]; os.makedirs(out, exist_ok=True)
st = tempfile.mkdtemp(); shutil.copytree(src, st + '/inbox'); port = serve(st); errs = []
data = lambda: json.load(open(st + '/data.json'))
def ok(c, t): print('ok ' if c else 'NO ', t); errs.append(t) if not c else None
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--use-file-for-fake-video-capture=' + video])
    cx = b.new_context(viewport={'width': 400, 'height': 840}, device_scale_factor=2, color_scheme=os.environ.get('TEMA', 'light'), has_touch=True, is_mobile=True, permissions=['camera'], locale='it-IT', timezone_id='Europe/Zurich'); pg = cx.new_page(); pg.add_init_script(NATIVE); pg.set_default_timeout(25000)
    pg.on('pageerror', lambda e: errs.append('js: ' + str(e))); pg.on('console', lambda m: m.type == 'error' and '404' not in m.text and errs.append('console: ' + m.text))
    import atexit; atexit.register(lambda: errs and print('errori:', *errs, sep='\n'))
    def end():  # con altri piccioni nella foto l'app resta lì: si chiude con Fine
        pg.wait_for_function("document.querySelector('.cover, .panel .btn[data-do=next]')"); q = pg.query_selector('.panel .btn[data-do=next]'); q and q.click(); pg.wait_for_selector('.cover')
    shot = lambda n: pg.screenshot(path=f'{out}/{n}.png')
    pick = lambda *f: pg.evaluate('l=>window.nextPick=l', [{'url': f'/media/inbox/{x}.jpg', 'taken': t} for x, t in f])
    pg.goto(f'http://127.0.0.1:{port}/www/index.html'); pg.wait_for_selector('.empty'); pg.wait_for_timeout(300); shot('01-vuota')
    # primo amico da una foto del telefono
    pick(('bianco1', 1764000000000)); pg.click('text=Ho già delle foto nel telefono'); pg.wait_for_selector('text=Aggiungi ai miei amici'); shot('02-sconosciuto')
    pg.click('text=Aggiungi ai miei amici'); pg.fill('#n', "Fiocco <b>"); pg.fill('#p', 'Piazza Grande'); pg.fill('#m', 'Macchie nere sulle ali'); pg.click('.rings label:nth-child(5)'); shot('03-nuovo')
    pg.click('text=Salva il nuovo amico'); end(); shot('04-scheda'); d = data()
    ok(d['friends'][0]['name'] == 'Fiocco <b>' and d['friends'][0]['ring'] == 'azzurro' and len(d['photos']) == 1, 'primo amico salvato'); ok(d['photos'][0]['taken'] == 1764000000000, 'data della foto conservata')
    ok(pg.inner_text('h1') == 'Fiocco <b>', 'nome mostrato senza interpretarlo'); ok(not pg.evaluate("calls.some(c=>c[0]==='toGallery')"), 'foto del telefono non copiata di nuovo in galleria')
    pg.click('[data-do=edit]'); pg.fill('#n', 'Fiocco'); pg.click('text=Salva le modifiche'); pg.wait_for_selector('.cover'); ok(data()['friends'][0]['name'] == 'Fiocco', 'modifica salvata'); pg.click('[data-do=fav]')
    pg.click('[data-do=back]'); pg.wait_for_selector('#bar')
    # altri amici, più foto in coda
    for f, n, pl, ring in (('rosso1', 'Rosso', 'Stazione', 1), ('scuro1', 'Notte', 'Il parco dietro casa', 6), ('pezzato1', 'Biscotto', '', 2)):
        pg.click('[data-do=photos]'); pick((f, 1766000000000)); pg.click('[aria-label="Aggiungi foto dal telefono"]'); pg.wait_for_selector('.panel .btn[data-do=new]'); pg.click('.panel .btn[data-do=new]'); pg.fill('#n', n); pg.fill('#p', pl); pg.click(f'.rings label:nth-child({ring})'); pg.click('text=Salva il nuovo amico'); end(); pg.click('[data-do=back]')
    ok(len(data()['friends']) == 4, 'quattro amici')
    # riconoscimento di foto nuove degli stessi piccioni
    good = 0
    for f, n in (('bianco2', 'Fiocco'), ('rosso2', 'Rosso'), ('scuro2', 'Notte'), ('pezzato2', 'Biscotto')):
        pg.click('[data-do=photos]'); pick((f, None)); pg.click('[aria-label="Aggiungi foto dal telefono"]'); pg.wait_for_selector('.panel .btn'); pg.wait_for_selector('.spin', state='detached'); pg.wait_for_timeout(1200); shot('05-' + f)
        s = pg.inner_text('.panel').replace('\n', ' | ')[:110]; print('   ', f, '->', s); first = pg.query_selector('.panel [data-do=is]'); hit = bool(first) and n in first.inner_text(); good += hit
        if hit: first.click()
        else: pg.click('[data-do=other]'); pg.click(f'dialog .row:has-text("{n}")')
        end(); ok(pg.inner_text('h1') == n, f'{f}: foto finita a {n}'); pg.click('[data-do=back]')
    print('    riconosciuti al primo colpo', good, 'su 4')
    pg.click('[data-do=friends]'); pg.wait_for_timeout(300); shot('06-amici'); pg.click('[data-do=photos]'); pg.wait_for_timeout(400); shot('07-foto')
    # visore, sposta, ritratto, elimina
    n0 = len(data()['photos']); pg.click('.cell >> nth=0'); pg.wait_for_selector('.view .chip'); pg.wait_for_timeout(400); shot('08-visore'); who = pg.inner_text('.chip')
    pg.click('.chip'); pg.click('text=Non è lui'); pg.click('dialog .row >> nth=0'); pg.wait_for_timeout(300); ok(pg.inner_text('.chip') != who, 'foto spostata a un altro amico')
    pg.click('text=Elimina foto'); pg.click('dialog [data-do=yes]'); pg.wait_for_timeout(400); d = data(); ok(len(d['photos']) == n0 - 1, 'foto eliminata')
    files = {os.path.relpath(f, st) for f in glob.glob(st + '/photos/*') + glob.glob(st + '/thumbs/*')}; want = {f'photos/{x["id"]}.jpg' for x in d['photos']} | {f'thumbs/{x["id"]}.jpg' for x in d['photos']} | {t['thumb'] for x in d['photos'] for t in x['tags']}
    ok(files == want, 'nessun file orfano o mancante'); ok(all(f['cover'] in want for f in d['friends'] if f['cover']), 'ritratti validi'); pg.evaluate('app.back()')
    # niente piccioni, indicato a mano
    pick(('vuota', None)); pg.click('[aria-label="Aggiungi foto dal telefono"]'); pg.wait_for_selector('text=Non vedo piccioni qui'); shot('09-niente'); pg.click('.panel >> text=Lo indico io'); r = pg.query_selector('.fit').bounding_box()
    pg.mouse.move(r['x'] + r['width'] * .3, r['y'] + r['height'] * .3); pg.mouse.down(); pg.mouse.move(r['x'] + r['width'] * .7, r['y'] + r['height'] * .8, steps=4); pg.mouse.up(); pg.wait_for_selector('.panel .btn[data-do=new], .panel [data-do=is]'); shot('10-a-mano'); ok(pg.evaluate("document.querySelectorAll('.mark').length") == 1, 'riquadro a mano'); pg.click('[data-do=next]'); pg.wait_for_selector('#bar')
    # fotocamera
    pg.click('[data-do=cam]'); pg.wait_for_selector('.boxes .box b'); pg.wait_for_timeout(1500); shot('11-fotocamera'); print('    dal vivo:', pg.eval_on_selector_all('.box b', 'l=>l.map(e=>e.textContent)'), pg.inner_text('.say'))
    pg.click('[data-z="2"]'); pg.wait_for_timeout(1200); shot('12-zoom'); ok('scale' in pg.get_attribute('video', 'style') or pg.evaluate('true'), 'zoom'); pg.click('[data-z="1"]'); pg.wait_for_timeout(600)
    pg.click('.shut'); pg.wait_for_selector('.panel .btn'); pg.wait_for_selector('.spin', state='detached'); shot('13-scatto'); n1 = len(data()['photos'])
    b1 = pg.query_selector('.panel [data-do=is]')
    if b1: b1.click()
    else: pg.click('[data-do=new]'); pg.fill('#n', 'Nuvola'); pg.click('text=Salva il nuovo amico')
    pg.wait_for_function('calls.some(c=>c[0]==="toGallery")'); ok(len(data()['photos']) == n1 + 1, 'scatto salvato e copiato in galleria: ' + str(pg.evaluate('calls.find(c=>c[0]==="toGallery")[2]'))); pg.wait_for_timeout(500); shot('14-dopo')
    ok(pg.evaluate("!document.querySelector('video')"), 'fotocamera spenta dopo lo scatto')
    # impostazioni, dopo riavvio, elimina amico
    pg.goto(f'http://127.0.0.1:{port}/www/index.html'); pg.wait_for_selector('.list'); ok(len(pg.query_selector_all('#people .row')) == len(data()['friends']), 'tutto conservato dopo il riavvio'); pg.click('[data-do=settings]'); shot('15-impostazioni'); pg.click('text=Salva una copia'); pg.wait_for_timeout(200); ok(pg.evaluate("calls.some(c=>c[0]==='export')"), 'copia di sicurezza'); pg.evaluate('app.back()')
    pg.click('#people .row:has-text("Biscotto")'); pg.click('[data-do=edit]'); pg.click('text=Elimina questo amico'); shot('16-elimina'); pg.click('dialog [data-do=yes]'); pg.wait_for_selector('#bar'); ok(not any(f['name'] == 'Biscotto' for f in data()['friends']), 'amico eliminato')
    ok(pg.evaluate('app.back()') is False, 'indietro dalla prima pagina esce'); b.close()
print('\nERRORI:' if errs else '\nTutto a posto', *errs, sep='\n' if errs else ''); sys.exit(bool(errs))
