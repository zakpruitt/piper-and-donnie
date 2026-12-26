"""Packs src/ into index.html, the one file that is the whole page.

    python tools/build.py            after any change in src/ or assets/world/
    python tools/build.py --check    only says whether that has been done

GitHub Pages has browsers keep every file for ten minutes, each on its own clock. When the code was in seven files,
a phone that had been here before an update could end up with some old and some new, and the page never started.
One file is all old or all new.
"""
import hashlib
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
IMPORT = re.compile(r"^import (.+) from '\./(\w+)\.js';$", re.M)
EXPORT = re.compile(r'^export ((?:async )?function|const) (\w+)', re.M)


def read(path):
    return (ROOT / path).read_text('utf-8').replace('\r\n', '\n')


def swap(text, old, new):
    if text.count(old) != 1:
        sys.exit(f'expected to find this once, found it {text.count(old)} times: {old}')
    return text.replace(old, new)


def pack(name, done):
    """Turn a module into a function that returns what it exports, after the ones it imports."""
    src, exports = read(f'src/{name}.js'), []

    def link(m):
        what, other = m.groups()
        if other not in done:
            pack(other, done)
        if what.startswith('* as '):
            return f'const {what[5:]} = _{other};'
        for wanted in re.findall(r'(\w+)(?: as \w+)?', what):
            if wanted not in done[other][1]:
                sys.exit(f"src/{name}.js imports {wanted}, which src/{other}.js doesn't export")
        return f"const {what.replace(' as ', ': ')} = _{other};"

    def export(m):
        exports.append(m[2])
        return f'{m[1]} {m[2]}'

    src = EXPORT.sub(export, IMPORT.sub(link, src)).rstrip()
    odd = re.search(r'^\s*(import|export)\b.*|.*import\.meta.*|.*<(/?script|!--).*', src, re.M)
    if odd:
        sys.exit(f"src/{name}.js has a line this can't pack: {odd[0].strip()}")
    done[name] = f"const _{name} = (() => {{\n{src}\nreturn {{ {', '.join(exports)} }};\n}})();", exports


def build():
    done = {}
    pack('main', done)
    code = '\n\n'.join(f'// ── src/{name}.js ──\n{text}' for name, (text, _) in done.items())
    world = hashlib.sha1()
    for f in sorted((ROOT / 'assets/world').iterdir()):
        world.update(f.name.encode() + f.read_bytes())
    code = swap(code, "const STAMP = 'dev';", f"const STAMP = '{world.hexdigest()[:8]}';")
    page = read('src/index.html')
    page = swap(page, '<!DOCTYPE html>\n', '<!DOCTYPE html>\n<!-- Packed from src/ by tools/build.py. Change the files in there, not this one. -->\n')
    page = swap(page, '<link rel="stylesheet" href="style.css">', f"<style>\n{read('src/style.css').rstrip()}\n</style>")
    return swap(page, '<script type="module" src="main.js"></script>', f'<script type="module">\n{code}\n</script>'), done


page, done = build()
if '--check' in sys.argv:
    same = read('index.html') == page
    print('index.html is up to date' if same else 'index.html is out of date: run python tools/build.py')
    sys.exit(not same)
(ROOT / 'index.html').write_text(page, 'utf-8', newline='\n')
print(f"index.html: {', '.join(done)} ({len(page.encode()) // 1024} KB)")
