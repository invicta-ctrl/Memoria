import sys
from PIL import Image
for n in ['rhythm','rhythmDone','rhythmSheet','rhythmStats','focus','focusSheet','focusStats']:
    a,b=[Image.open(f'out/{n}-{t}.png').convert('RGB') for t in ('light','dark')]
    H=max(a.height,b.height); c=Image.new('RGB',(a.width*2+40*3,H+80),(128,128,130))
    c.paste(a,(40,40)); c.paste(b,(80+a.width,40)); c.save(f'out/pair-{n}.png')
