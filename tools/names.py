"""Turn the lettering (Ms Madi, OFL) into pen strokes the spear can fly along.

    python tools/names.py <dir with g_piper.png g_amp.png g_donovan.png> <out.json>

Way-points give the writing order; the path between them follows the letter's
centreline, then gets smoothed so it moves like a hand.
"""
import json
import sys
from pathlib import Path

import cv2
import numpy as np
from scipy.ndimage import gaussian_filter1d
from skimage.graph import route_through_array
from skimage.morphology import skeletonize

src, dst = Path(sys.argv[1]), Path(sys.argv[2])
OFF = {'piper': (0, 442), 'amp': (347.5, 400), 'donovan': (635.5, 489)}
STROKES = {
    'piper': [
        [(137, 98), (180, 45), (300, 14), (405, 75), (330, 148), (210, 159)],
        [(282, 31), (215, 115), (165, 215), (176, 240)],
        [(419, 134), (383, 200), (402, 224), (459, 170)],
        [(479, 126), (485, 168), (478, 187), (480, 200), (470, 231), (430, 305), (393, 332), (420, 262), (476, 188), (486, 168), (543, 131), (558, 160), (545, 200), (500, 233), (470, 231),
         (480, 200), (520, 182), (556, 171), (590, 166), (597, 184), (640, 176), (661, 145), (650, 125), (612, 150), (597, 184), (595, 205), (618, 228), (665, 200), (707, 142), (715, 122), (707, 142), (735, 156), (715, 195), (707, 215), (718, 229), (776, 170)],
        [(435, 95), (452, 85)],
    ],
    'amp': [[(292, 612), (264, 586), (230, 545), (218, 518), (218, 506), (208, 468), (210, 455), (215, 415), (262, 363), (281, 385), (250, 425), (212, 455), (208, 468), (165, 520), (147, 565), (190, 620), (264, 586), (302, 505), (275, 468), (240, 482), (218, 506), (218, 518), (208, 553)]],
    'donovan': [
        [(337, 649), (322, 658), (280, 715), (232, 800), (228, 806), (237, 835)],
        [(167, 778), (142, 735), (200, 672), (322, 657), (334, 657), (420, 720), (330, 830), (210, 859), (172, 848), (228, 804), (232, 800), (290, 794), (318, 801)],
        [(464, 752), (456, 755), (440, 800), (433, 822), (452, 843), (482, 825), (493, 823), (515, 768), (495, 731), (458, 742), (456, 755), (440, 800), (460, 820), (482, 825), (493, 823), (530, 803), (585, 742), (595, 755), (587, 789), (561, 835),
         (587, 789), (596, 786), (640, 750), (670, 740), (668, 754), (640, 790), (628, 820), (638, 834), (684, 800), (695, 796), (712, 756), (721, 753)],
        [(721, 753), (712, 756), (695, 798), (691, 822), (709, 843), (739, 825), (750, 823), (773, 764), (748, 732), (716, 743), (712, 756), (695, 798), (715, 819), (739, 825), (750, 823), (785, 815), (803, 786), (812, 781), (834, 741)],
        [(834, 741), (812, 781), (807, 831), (811, 834), (818, 832), (850, 788), (911, 736)],
        [(985, 768), (988, 756), (965, 733), (925, 753), (894, 822), (906, 837), (950, 806), (961, 802), (974, 781)],
        [(974, 781), (961, 802), (959, 826), (970, 837), (980, 836), (1025, 773), (1056, 742), (1066, 755), (1058, 789), (1030, 837),
         (1058, 789), (1067, 786), (1100, 756), (1142, 740), (1139, 755), (1097, 822), (1109, 834), (1166, 783)],
    ],
}
out = {}
for name, strokes in STROKES.items():
    a = cv2.imread(str(src / f'g_{name}.png'), 0) > 127
    sk = skeletonize(a)
    pts = np.argwhere(sk)
    cost = np.where(sk, 1.0, np.where(cv2.dilate(sk.astype(np.uint8), np.ones((5, 5))) > 0, 12.0, 400.0))
    oy, fy = OFF[name]
    res = []
    for st in strokes:
        P = [pts[np.argmin(((pts - ((y - oy) * 2 + fy, x * 2)) ** 2).sum(1))] for x, y in st]
        path = []
        for p, q in zip(P[:-1], P[1:]):
            seg, _ = route_through_array(cost, p, q, fully_connected=True, geometric=True)
            path += seg if not path else seg[1:]
        path = np.array(path, float)[:, ::-1]
        d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(path, axis=0).T))])
        n = max(6, int(d[-1] / 3))
        t = np.linspace(0, d[-1], n)
        u = np.stack([np.interp(t, d, path[:, i]) for i in (0, 1)], 1)
        s = 5.0 if len(st) > 2 else 1.0
        u = gaussian_filter1d(u, s, axis=0, mode='nearest')
        d = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(u, axis=0).T))])
        t = np.linspace(0, d[-1], max(4, int(d[-1] / 9)))
        res.append(np.stack([np.interp(t, d, u[:, i]) for i in (0, 1)], 1))
    ys, xs = np.nonzero(a)
    # 1 unit = 1000 px of the 640 px type; baseline at 0, y up
    out[name] = dict(x0=round(xs.min() / 1000 - .26, 4), x1=round(xs.max() / 1000 - .26, 4),
                     strokes=[[round(float(v), 4) for p in s for v in (p[0] / 1000 - .26, .9 - p[1] / 1000)] for s in res])
    print(name, [len(s) for s in res])
json.dump(out, open(dst, 'w'), separators=(',', ':'))
