#!/usr/bin/env python3
"""Usage: empty.py PICTURE... : how much of the first screen (1440x900) is blank: the share below the last mark, and the largest blank rectangle."""
import sys, numpy as np
from PIL import Image
for f in sys.argv[1:]:
    im=Image.open(f).convert('RGB'); s=im.width/1440
    im=im.crop((0,0,im.width,int(900*s))).resize((720,450),Image.BILINEAR)
    a=np.asarray(im).astype(int); bg=a[449,2]; ink=(abs(a-bg).sum(2)>24)
    rows=np.where(ink.any(1))[0]; last=(rows[-1]+1)/450 if len(rows) else 0
    # largest blank rectangle on a 10 px grid
    g=ink.reshape(45,10,72,10).any((1,3)); h=np.zeros(72,int); best=(0,0,0)
    for y in range(45):
        h=np.where(g[y],0,h+1)
        for x in range(72):
            m=99
            for w in range(x,72):
                m=min(m,h[w])
                if not m: break
                if m*(w-x+1)>best[0]: best=(m*(w-x+1),(w-x+1)*20,m*20)
    print(f"{100*(1-last):4.0f}% below  {100*best[0]/3240:4.0f}% largest blank {best[1]}x{best[2]}  {f.split('/p9/')[-1]}")
