# 标题只用到二十来个字，所以带一份子集字体。改了标题文字后重新生成：
#   pip install fonttools brotli && python scripts/font.py NotoSerifSC-Bold.otf
import sys
from fontTools import subset
from fontTools.ttLib import TTFont

font = TTFont(sys.argv[1])
s = subset.Subsetter()
s.populate(text='鱼光画布使用添加编辑便签名称画布空了出了点问题')
s.subset(font)
names = {1: 'Yu Canvas SC', 3: 'YuCanvasSC:2026', 4: 'Yu Canvas SC Bold', 6: 'YuCanvasSC-Bold', 16: 'Yu Canvas SC'}
for r in font['name'].names:
    if r.nameID in names:
        r.string = names[r.nameID].encode(r.getEncoding())
font.flavor = 'woff2'
font.save('static/canvas/yu-canvas.woff2')
