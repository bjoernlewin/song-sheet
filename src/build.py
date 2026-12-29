# © 2026 Björn Lewin (SpielbarEasyScores) – https://github.com/bjoernlewin/song-sheet
"""Baut aus src/app: öffentliche Seite (/), Kursseite (/kurs/) und in dist/ die Offline-Datei und das SCORM-Paket.
Aufruf im Repo-Ordner: python3 src/build.py   (anderer Ausgabeordner: LIEDBLATT_DIST=/pfad python3 src/build.py)"""
import re, os, json, shutil, zipfile
GH = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
APP = os.path.join(GH, 'src', 'app')
DIST = os.environ.get('LIEDBLATT_DIST', os.path.join(GH, 'dist'))
os.makedirs(os.path.join(DIST, 'Liedblatt Schule'), exist_ok=True)
src = open(f'{APP}/index.html', encoding='utf-8').read()
def inline(m):
    js = open(f'{APP}/{m.group(1)}', encoding='utf-8').read()
    assert '</script' not in js.lower()
    return '<script>' + js + '</script>'
off = re.sub(r'<script src="([^"]+)"></script>', inline, src)
assert all(f'<script src="{n}"></script>' not in off for n in ('jspdf.umd.min.js', 'fonts.js', 'i18n.js', 'engine.js'))
open(f'{DIST}/Liedblatt offline.html', 'w', encoding='utf-8').write(off)

def sub(s, rep):
    for a, b in rep:
        assert s.count(a) == 1, a
        s = s.replace(a, b)
    return s
FIRST = "if (!Object.keys(state.songs).length) { for (const f of START_LIEDER) { const c = f(); if (c.sub && I18.sub[LANG]) for (const k of Object.keys(I18.sub[LANG]).sort((a, b) => b.length - a.length)) c.sub = c.sub.split(k).join(I18.sub[LANG][k]); state.songs[c.id] = c; if (!state.cur) state.cur = c.id; } }"
FIRST_NEW = "if (!Object.keys(state.songs).length) { const a = blank(); a.title = T('Mein erstes Lied'); a.minor = 'm'; if (LANG !== 'de') a.notation = 'en'; state.songs[a.id] = a; state.cur = a.id; }"
SCORM = """<script>
/* SCORM 1.2: nur als abgeschlossen melden, sonst wird nichts uebertragen */
(function(){try{var w=window,api=null,n=0;while(w&&!api&&n<10){if(w.API)api=w.API;else if(w.opener&&w.opener.API)api=w.opener.API;w=(w.parent&&w.parent!==w)?w.parent:null;n++;}
if(api){api.LMSInitialize('');api.LMSSetValue('cmi.core.lesson_status','completed');api.LMSCommit('');window.addEventListener('pagehide',function(){try{api.LMSFinish('');}catch(e){}});}}catch(e){}})();
</script>"""
def add_end(s, block):
    i = s.rindex('</script>') + len('</script>')
    return s[:i] + '\n' + block + s[i:]
def pwa(s, up, title):
    head = (f'<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" type="image/png" href="{up}favicon-32.png">\n'
            f'<link rel="apple-touch-icon" href="{up}apple-touch-icon.png">\n<meta name="theme-color" content="#2c3d4f">\n'
            f'<meta name="apple-mobile-web-app-capable" content="yes">\n<meta name="mobile-web-app-capable" content="yes">\n'
            f'<meta name="apple-mobile-web-app-title" content="{title}">\n')
    s = sub(s, [('</head>', head + '</head>')])
    reg = ("<script>\n/* Web-App: offline verfügbar */\nif ('serviceWorker' in navigator && location.protocol === 'https:') "
           f"navigator.serviceWorker.register('{up}sw.js', {{ scope: '{up}' }}).catch(function () {{ }});\n</script>")
    return add_end(s, reg)

# Kursfassung (Bandkurs): Kursliste, Speicher der Schulfassung, Easy
kurs = sub(off, [("const KEY = 'liedblatt.v1';", "const KEY = 'liedblatt.schule.v1';"), (FIRST, FIRST_NEW), ("DEFAULT_MODE = 'plus';", "DEFAULT_MODE = 'easy';")])
kurs = add_end(kurs, SCORM)

# SCORM-Fassung für itslearning: Farben passend zur Oberfläche dort (nur Farben, kein Logo), Weihnachtslook aus.
# Eingebettet bleibt die Kopfzeile weiß, weil itslearning die eigene schon zeigt; im eigenen Tab ist sie violett.
ITS_CSS = """/* Farben passend zu itslearning */
html.its{--bg:light-dark(#f2f2f2,#1d1a20);--panel:light-dark(#ffffff,#2a262e);--ink:light-dark(#333333,#efecf1);--mut:light-dark(#616161,#b3abb9);--line:light-dark(#d6d6d6,#47404d);--acc:light-dark(#5d4a68,#cbb9d6);--go:light-dark(#008859,#5fd0a4)}
html.its body{background:var(--bg)}html.its #pv{background:light-dark(#e6e6e6,#141216)}
html.its:not(.xmas) button.pri{background:var(--go);border-color:var(--go)}
html.its:not(.xmas) #songs li:hover:not(.on){background:light-dark(#efeaf2,#38323d)}
html.its a{color:light-dark(#00458f,#8fc1f5)}
html.its button:focus-visible,html.its select:focus-visible,html.its input:focus-visible,html.its textarea:focus-visible{outline-color:light-dark(#00458f,#8fc1f5)}
html.its.solo:not(.xmas) header{background:#5d4a68;border-bottom-color:#42354a}
html.its.solo:not(.xmas) header h1,html.its.solo:not(.xmas) header #status,html.its.solo:not(.xmas) header .shop,html.its.solo:not(.xmas) header #popout{color:#fff!important}
html.its.solo:not(.xmas) header .seg button.on,html.its.solo:not(.xmas) header #bPv.on,html.its.solo:not(.xmas) header #bList.on{background:light-dark(#dad2df,#cbb9d6);color:#2b2230;border-color:#dad2df}
"""
scorm = sub(kurs, [("/* Weihnachtslook: nur Oberfläche", ITS_CSS + "/* Weihnachtslook: nur Oberfläche"),
                   ("const XMAS_DEFAULT = true, XMAS_KEY = 'liedblatt.xmas';", "const XMAS_DEFAULT = false, XMAS_KEY = 'liedblatt.its.xmas';\ndocument.documentElement.classList.add('its'); if (window.self === window.top) document.documentElement.classList.add('solo');")])
open(f'{DIST}/Liedblatt Schule/index.html', 'w', encoding='utf-8').write(scorm)
# Gleiche Fassung im Netz (/itslearning/), weil dort nur ein Link eingetragen werden kann; Kursliste kommt aus /kurs/
os.makedirs(f'{GH}/itslearning', exist_ok=True)
hosted = sub(scorm, [("fetch('kursliste.json', { cache", "fetch('../kurs/kursliste.json', { cache"),
                     ("</head>", '<link rel="icon" type="image/png" href="../favicon-32.png">\n<link rel="apple-touch-icon" href="../apple-touch-icon.png">\n</head>')])
open(f'{GH}/itslearning/index.html', 'w', encoding='utf-8').write(hosted)
shutil.copy(f'{GH}/kurs/imsmanifest.xml', f'{GH}/itslearning/imsmanifest.xml')
os.makedirs(f'{GH}/kurs', exist_ok=True)
open(f'{GH}/kurs/index.html', 'w', encoding='utf-8').write(pwa(kurs, '../', 'Bandkurs'))

# Öffentliche Fassung: ohne Kursliste, eigener Speicher, Easy
FIRST_PUB = "if (!Object.keys(state.songs).length) { for (const f of START_LIEDER) { const c = f(); if (c.sub && I18.sub[LANG]) for (const k of Object.keys(I18.sub[LANG]).sort((a, b) => b.length - a.length)) c.sub = c.sub.split(k).join(I18.sub[LANG][k]); state.songs[c.id] = c; if (!state.cur) state.cur = c.id; } }"
pub = sub(off, [("const KEY = 'liedblatt.v1';", "const KEY = 'liedblatt.public.v1';"), (FIRST, FIRST_PUB), ("DEFAULT_MODE = 'plus';", "DEFAULT_MODE = 'easy';"),
                ("if (/^https?:/.test(location.protocol) && !/claude/.test(location.hostname)) {", "if (false) {"),
                ("body.easy .plus{display:none!important}", "body.easy .plus{display:none!important}.kurs{display:none!important}")])
open(f'{GH}/index.html', 'w', encoding='utf-8').write(pwa(pub, '', 'Liedblatt'))

# Manifeste
icons = lambda up: [{"src": f"{up}icon-192.png", "sizes": "192x192", "type": "image/png", "purpose": "any maskable"},
                    {"src": f"{up}icon-512.png", "sizes": "512x512", "type": "image/png", "purpose": "any maskable"}]
base = {"start_url": "./", "scope": "./", "display": "standalone", "background_color": "#eceae6", "theme_color": "#2c3d4f", "lang": "de"}
json.dump({"name": "Liedblatt – Akkord- und Textblätter", "short_name": "Liedblatt", "description": "Akkord- und Textblätter mit Griffbildern, Transponieren und PDF – kostenlos, von Björn Lewin (SpielbarEasyScores), entwickelt mit Claude.", **base, "icons": icons('')},
          open(f'{GH}/manifest.webmanifest', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
json.dump({"name": "Liedblatt – Bandkurs", "short_name": "Bandkurs", "description": "Liedblatt mit der Kurs-Liederliste des Bandkurses.", **base, "icons": icons('../')},
          open(f'{GH}/kurs/manifest.webmanifest', 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
with zipfile.ZipFile(f'{DIST}/Liedblatt Schule/Liedblatt SCORM.zip', 'w', zipfile.ZIP_DEFLATED) as z:
    z.write(f'{GH}/kurs/imsmanifest.xml', 'imsmanifest.xml'); z.write(f'{DIST}/Liedblatt Schule/index.html', 'index.html')
print('offline', len(off), 'kurs', len(kurs), 'public', len(pub))

# Testfassung (mehrsprachig): eigener Ordner, eigener Speicher, ohne Web-App-Anteil
test = sub(off, [("const KEY = 'liedblatt.v1';", "const KEY = 'liedblatt.test.v1';"), ("DEFAULT_MODE = 'plus';", "DEFAULT_MODE = 'easy';"),
                 ("if (/^https?:/.test(location.protocol) && !/claude/.test(location.hostname)) {", "if (false) {"),
                 ("body.easy .plus{display:none!important}", "body.easy .plus{display:none!important}.kurs{display:none!important}")])
os.makedirs(f'{GH}/test', exist_ok=True)
open(f'{GH}/test/index.html', 'w', encoding='utf-8').write(test.replace('<title>', '<title>TEST · ', 1))
