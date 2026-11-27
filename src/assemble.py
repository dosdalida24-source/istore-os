import re, pathlib
src = pathlib.Path('original_v6.html').read_text(encoding='utf-8').split('\n')
def L(a, b): return '\n'.join(src[a-1:b])
P = lambda n: pathlib.Path('parts/'+n).read_text(encoding='utf-8')
html_slices = {
 'sales': L(354, 470), 'tradein': L(618, 654), 'stock': L(656, 684), 'history': L(686, 731),
 'banks': L(733, 811), 'employees': L(813, 822), 'audit': L(824, 843), 'studio': L(845, 927),
 'modals': L(933, 1182),
}
shell = P('03_shell.html')
for k, v in html_slices.items():
    if k == 'modals': continue
    shell = shell.replace(f'<!--ORIG:{k}-->', v)
modals = P('04_modals.html').replace('<!--ORIG:modals-->', html_slices['modals'])
js_orig = '\n'.join([
  L(2247, 2481), L(2482, 2828), L(2829, 3169), L(3170, 3324), L(3325, 3390), L(3391, 3457), L(3458, 3555), L(3556, 3610),
  L(3611, 3611), L(3613, 3959),
])
out = P('01_head.html') + P('02_public.html') + shell + modals + P('05_core.js') + P('06_storefront.js') + P('07_intake.js') + P('08_dashboard.js') + '\n    // ====== МОДУЛИ: СКЛАД, КАССА, ОТЧЁТЫ, БАНКИ, СОТРУДНИКИ, ЖУРНАЛ, СТУДИЯ, ПЕЧАТЬ, ЦЕННИКИ, TRADE-IN ======\n' + js_orig + P('09_init.js')
assert '<!--ORIG' not in out
pathlib.Path('index.src.html').write_text(out, encoding='utf-8')
print(len(out.split('\n')), 'lines')
