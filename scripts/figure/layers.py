"""Splits the renders into a plain figure and one see-through layer per muscle group."""
from PIL import Image, ImageFilter; import numpy as np, glob, os, sys
os.makedirs('web',exist_ok=True); tot=0
def crop_box(ims):
    a=np.max([np.array(i)[...,3] for i in ims],0); ys,xs=np.where(a>8); return xs.min(),ys.min(),xs.max()+1,ys.max()+1
W,H=760,1640
for tone in ('light','dark'):
    for view in ('front','back'):
        fs=sorted(glob.glob(f'set/{tone}-{view}-*.png')); 
        if not fs: continue
        base=Image.open(f'set/{tone}-{view}-base.png').convert('RGBA'); B=np.array(base).astype(float)
        for f in fs:
            g=f.split('-')[-1][:-4]
            if g=='base': im=base
            else:
                L=np.array(Image.open(f).convert('RGBA')).astype(float); d=np.abs(L[...,:3]-B[...,:3]).max(-1); a=np.clip((d-9)/38,0,1); a=np.array(Image.fromarray((a*255).astype('uint8')).filter(ImageFilter.GaussianBlur(.8)))
                L[...,3]=np.minimum(a,L[...,3]); im=Image.fromarray(L.astype('uint8'))
                arr=np.array(im); arr[arr[...,3]==0]=0; im=Image.fromarray(arr)
            out=f'web/{tone}-{view}-{"figure" if g=="base" else g}.webp'; im.resize((W//2*1,H//2),Image.LANCZOS).save(out,quality=84,method=6,alpha_quality=85) if len(sys.argv)>1 else im.save(out,quality=80,method=6,alpha_quality=80)
            tot+=os.path.getsize(out); print(out,os.path.getsize(out)//1024,'kB')
print('total',tot//1024)
