"""Research-only browser comparison: Python Playwright, Chromium, Node >=22.
Run: python tools/experiments/proof-optimizer-preview-browser.py
Optional PREVIEW_DATA points to the JSON output of proof-optimizer-preview-data.mjs.
"""
import json, os, subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
CASES = json.loads(Path(os.environ['PREVIEW_DATA']).read_text() if 'PREVIEW_DATA' in os.environ else subprocess.check_output(['node', str(ROOT / 'tools/experiments/proof-optimizer-preview-data.mjs')], cwd=ROOT))
PICKS = os.environ.get('PREVIEW_PICKS', 'top95-7:22,hardest-2:6,Easter Monster:4').split(',')

BUNDLE = subprocess.check_output(['node', str(ROOT / 'tools/experiments/proof-optimizer-preview-bundle.cjs')], cwd=ROOT, text=True)
CSS = ''.join((ROOT / 'css' / (name + '.css')).read_text() for name in ['tokens','base','controls','components','game','print'])

def load_page(page, name):
    import re
    html = (ROOT / name).read_text()
    html = re.sub(r'<link\b[^>]*>', '', html)
    html = re.sub(r'<script\b[^>]*>.*?</script>', '', html, flags=re.S)
    html = html.replace('</head>', '<style>' + CSS + '</style></head>')
    page.set_content(html)
    page.evaluate("() => {" + BUNDLE + "}")

def marks(visual):
    result = {}
    for m in visual['cands']:
        result.setdefault((m['cell'], m['digit']), m['role'])
    return sorted([c, d, r] for (c, d), r in result.items())
DOM_MARKS = '''el => [...el.querySelectorAll('.hint-candidates .mark')].map(m => [Number(m.parentElement.dataset.cell), Number(m.dataset.digit), [...m.classList].find(c => c.startsWith('mark-')).slice(5)]).sort((a,b) => a[0]-b[0] || a[1]-b[1] || a[2].localeCompare(b[2]))'''
GRID_ERRORS = '''board => {
 const layer = board.querySelector(':scope > .hint-overlay');
 if (!layer || getComputedStyle(layer).display !== 'contents') return ['layer'];
 const cells = [...board.querySelectorAll(':scope > .cell')];
 return [...layer.children].flatMap(mark => {
  const [r,c,rs,cs] = mark.style.gridArea.split('/').map(p=>Number(p.trim().split(' ').at(-1)));
  const first=cells[(r-1)*9+c-1], last=cells[(r+rs-2)*9+c+cs-2];
  if(!first || !last) return ['invalid area'];
  const a=first.getBoundingClientRect(), b=last.getBoundingClientRect(), m=mark.getBoundingClientRect();
  return Math.max(Math.abs(a.x-m.x),Math.abs(a.y-m.y),Math.abs(b.right-m.right),Math.abs(b.bottom-m.bottom)) <= 1 ? [] : [mark.className];
 });
}'''

def no_overflow(page):
    issue = page.evaluate("""() => document.documentElement.scrollWidth > innerWidth + 1 ? {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,overflow:[...document.querySelectorAll('body *')].map(e=>({element:e.tagName,id:e.id,cls:typeof e.className==='string'?e.className:'svg',right:e.getBoundingClientRect().right,left:e.getBoundingClientRect().left})).filter(x=>x.right>innerWidth+1).sort((a,b)=>b.right-a.right).slice(0,4)} : null""")
    if issue: page._overflow.append(issue)

def check_frame(page, frame, i, n):
    actual = page.evaluate("""() => ({dots:document.querySelector('#hint-dots').textContent, text:document.querySelector('#hint-text p').innerText, marks:(%s)(document.querySelector('#board')), gridErrors:(%s)(document.querySelector('#board')), enabled:!document.querySelector('#hint-apply').disabled, now:document.querySelector('.hint-timeline').getAttribute('aria-valuenow'), max:document.querySelector('.hint-timeline').getAttribute('aria-valuemax')})""" % (DOM_MARKS,GRID_ERRORS))
    assert actual == {'dots':f'{i+1}/{n}', 'text':frame['text'], 'marks':marks(frame['visual']), 'gridErrors':[], 'enabled':i==n-1, 'now':str(i+1), 'max':str(n)}, (i,n,actual)
    no_overflow(page)

def current(page):
    return page.evaluate("globalThis.getGameState()")

def board_state(saved):
    return saved['board'], saved['notes']

def run_game(browser, base, f, index, variant, viewport):
    context = browser.new_context(viewport=viewport, locale='ko-KR'); page = context.new_page(); errors = []; page._overflow = []
    page.on('pageerror', lambda e: errors.append(str(e)))
    load_page(page, 'index.html')
    page.evaluate('''({f,variant}) => {
      const { restoreGame, serializeGame } = loadLocal('js/core/game.js');
      const { findNextStep } = loadLocal('js/core/hint.js');
      const { normalizeSettings, applyPad, applyScheme } = loadLocal('js/app/settings.js');
      const g = restoreGame(f.saved, ['master']);
      let settings = normalizeSettings({hintDetail:'full',scheme:'light',pad:'show'});
      const client = loadLocal('js/app/generate-client.js');
      client.requestHint = async (kind, target) => {
        if (kind !== 'step') throw Error('unexpected hint kind');
        const original = findNextStep(target);
        if (original.kind !== 'next' || JSON.stringify(original.scene) !== JSON.stringify(f.variants[0].scene)) throw Error('fixture mismatch');
        return variant ? {...original,scene:f.variants[1].scene} : original;
      };
      document.body.dataset.screen='play'; applyPad(settings.pad); applyScheme(settings.scheme);
      loadLocal('js/ui/icons.js').hydrateIcons();
      const api=loadLocal('js/ui/game.js').mountGame({getSettings:()=>settings,onChange:()=>{},onAutoCandidates:on=>{settings.autoCandidates=on},onHintDetail:detail=>{settings.hintDetail=detail},onWin:()=>{throw Error('unexpected win')},onHome:()=>{},onNext:()=>{},onCustom:()=>{},announce:()=>{}});
      api.start(g); globalThis.getGameState=()=>serializeGame(g);
    }''', {'f':f,'variant':variant})
    page.locator('#hint-step').click()
    page.locator('#hint-card').wait_for(state='visible', timeout=20000)
    v = f['variants'][variant]; full, brief = v['full'], v['brief']
    check_frame(page, full[0], 0, len(full)); initial = board_state(current(page))
    next_btn = page.get_by_role('button', name='다음 장면', exact=True)
    for i in range(1, len(full)):
        next_btn.evaluate('b=>b.click()'); check_frame(page, full[i], i, len(full))
    assert board_state(current(page)) == initial
    page.locator('#hint-detail-toggle').click(); check_frame(page, brief[-1], 1, 2)
    page.get_by_role('button', name='이전 장면', exact=True).click(); check_frame(page, brief[0], 0, 2)
    page.locator('#hint-detail-toggle').click(); check_frame(page, full[0], 0, len(full))
    timeline = page.locator(".hint-timeline")
    timeline.press('End'); check_frame(page, full[-1], len(full)-1, len(full))
    timeline.press('Home'); check_frame(page, full[0], 0, len(full))
    page.get_by_role('button', name='결과로 건너뛰기').click(); check_frame(page, full[-1], len(full)-1, len(full))
    page.locator('#hint-apply').click(); assert not page.locator('#hint-card').is_visible()
    expected = (v['applied']['board'], v['applied']['notes'])
    assert board_state(current(page)) == expected; assert len(current(page)['history']) == 1
    page.locator('#undo').click(); assert board_state(current(page)) == initial
    page.locator('#redo').click(); assert board_state(current(page)) == expected
    assert not errors, errors; context.close()
    return {'id': f['id'], 'variant': variant, 'viewport': viewport, 'full': len(full), 'brief': 2, 'applyUndoRedo': True, 'overflow': page._overflow}

def run_preview(browser, base, f, index, variant, viewport):
    context = browser.new_context(viewport=viewport, locale='ko-KR'); page = context.new_page(); errors = []; page._overflow = []
    page.on('pageerror', lambda e: errors.append(str(e))); v = f['variants'][variant]
    load_page(page, 'hint-preview.html')
    page.evaluate('''({f,scene})=>{ globalThis.previewFixture={game:{board:f.values,notes:f.cands},scene}; loadLocal('js/hint-preview/main.js'); }''', {'f':f,'scene':v['scene']})
    articles = page.locator('#preview .preview-scene'); articles.first.wait_for()
    assert articles.count() == len(v['full'])
    rendered = articles.evaluate_all('''els => els.map(el=>({text:el.querySelector('.hint-text p').textContent,marks:(%s)(el.querySelector('.board'))}))''' % DOM_MARKS)
    assert rendered == [{'text': x['text'], 'marks': marks(x['visual'])} for x in v['full']]
    no_overflow(page)
    page.get_by_text('결과만', exact=True).first.click()
    assert articles.last.locator('.board').evaluate(DOM_MARKS) == marks({'cands': [m for m in v['full'][-1]['visual']['cands'] if m['role'] in ('off','place')]})
    assert articles.count() == len(v['full']); assert not errors, errors; context.close()
    return {'id': f['id'], 'variant': variant, 'viewport': viewport, 'previewFrames': len(v['full']), 'overflow': page._overflow}

if __name__ == '__main__':
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=os.environ.get('CHROMIUM', '/usr/bin/chromium'), args=['--no-sandbox'])
        print(json.dumps({'chromium': browser.version, 'nodeCases': len(CASES), 'mode': 'offline inline modules, requestHint test adapter'}), flush=True)
        for ident in PICKS:
            i = next(i for i, f in enumerate(CASES) if f['id'] == ident)
            for viewport in [{'width': 1280, 'height': 900}, {'width': 390, 'height': 844}]:
                for variant in (0, 1):
                    for fn in (run_preview, run_game):
                        print(json.dumps(fn(browser, None, CASES[i], i, variant, viewport)), flush=True)
        browser.close()
