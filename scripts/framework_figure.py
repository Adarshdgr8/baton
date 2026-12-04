"""Integrated framework figure generated from the codebook (constructs -> hypotheses -> rules)."""
import sys
from pathlib import Path

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import FancyBboxPatch

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from baton.config import load_config  # noqa: E402

cfg = load_config()
INK, MUTED, LINE, ACC = "#1d1d1b", "#6b6b66", "#b9b5ab", "#7a3e1d"
fig, ax = plt.subplots(figsize=(10, 6.4), dpi=200)
ax.set_xlim(0, 10); ax.set_ylim(0, 10); ax.axis("off")
plt.rcParams["font.family"] = "serif"


def box(x, y, w, h, title, sub, color=INK):
    ax.add_patch(FancyBboxPatch((x, y), w, h, boxstyle="round,pad=0.02,rounding_size=0.12",
                                fc="white", ec=color, lw=1.2))
    ax.text(x + 0.12, y + h - 0.22, title, fontsize=8.5, weight="bold", color=color, va="top")
    if sub:
        ax.text(x + 0.12, y + h - 0.47, sub, fontsize=7, color=MUTED, va="top", wrap=True)


cons = {"F1": "Life-cycle stage\nSTAGE", "F2": "Structure and control\nC, P, D", "F3": "Change process\nR, S",
        "K": "Founder-centrality of voice\nV"}
cy = {"F1": 8.3, "F2": 6.0, "F3": 3.7, "K": 1.4}
for k, label in cons.items():
    t, s = label.split("\n")
    box(0.1, cy[k] - 0.5, 2.6, 1.0, k, f"{t}\ndimensions {s}")

hy = list(cfg["hypotheses"])
hpos = {h: 9.0 - i * 1.12 for i, h in enumerate(hy)}
for h in hy:
    box(3.45, hpos[h] - 0.38, 3.85, 0.76, h, cfg["hypotheses"][h]["label"], ACC)
    for link in cfg["hypotheses"][h]["links"]:
        ax.annotate("", xy=(3.45, hpos[h]), xytext=(2.7, cy[link]),
                    arrowprops=dict(arrowstyle="-|>", color=LINE, lw=0.7, shrinkA=0, shrinkB=2))

rules = list(cfg["rules"])
rpos = {r: 9.1 - i * 1.0 for i, r in enumerate(rules)}
for r in rules:
    box(7.95, rpos[r] - 0.4, 2.0, 0.8, r, cfg["rules"][r]["name"], INK)
for h in hy:
    for r in cfg["hypotheses"][h]["rules"]:
        ax.annotate("", xy=(7.95, rpos[r]), xytext=(7.3, hpos[h]),
                    arrowprops=dict(arrowstyle="-|>", color=ACC, lw=0.7, alpha=0.7, shrinkA=0, shrinkB=2))
ax.text(1.4, 9.75, "Constructs", ha="center", fontsize=9, color=MUTED)
ax.text(5.3, 9.75, "Hypotheses", ha="center", fontsize=9, color=MUTED)
ax.text(8.9, 9.75, "Rules", ha="center", fontsize=9, color=MUTED)
out = Path(sys.argv[1] if len(sys.argv) > 1 else "report/framework.png")
fig.savefig(out, bbox_inches="tight", facecolor="white")
print("wrote", out)
