"""서린 초상화 조각 만들기.

전체 프레임(눈 감기·입 벌리기 등 nightshift 지시형 편집 결과)을 기본 그림과 비교해, 달라진 곳만 작은 조각(webp)으로 잘라낸다.
화면에서는 기본 그림 위에 눈 조각과 입 조각을 각각 바꿔 끼운다(섞지 않음). 눈을 감은 채 말하는 조합도 된다.

사용: python scripts/seorin-patches.py config.json
config 예(eye_box·mouth_box는 원본 1024 좌표, 그 밖의 변화는 버린다 — 편집이 다른 부위를 건드려도 조각끼리 안 겹치게):
{"mask": "mask.png", "size": 768, "eye_box": [300,200,800,462], "mouth_box": [360,462,700,620],
 "expressions": {"neutral": {"base": "base.png", "eyes": {"half": "h.png", "closed": "c.png"}, "mouth": ["a.png", "o.png"]}}}
결과: public/mascot/seorin/<표정>*.webp 와 src/game/guide/seorinFrames.json
"""
import json
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "mascot" / "seorin"
SNAP = 4  # 1024 → 768 축소에서 정수 좌표가 되도록 4의 배수로 맞춘다


def changed(base, frame, clip=None):
    d = ImageChops.difference(base, frame).convert("L").point(lambda v: 255 if v > 14 else 0)
    # 편집이 머리카락 선을 살짝 옮긴 가는 변화는 버리고(열기: 줄였다 다시 넓힘) 눈·입 덩어리만 남긴다
    d = d.filter(ImageFilter.MinFilter(5)).filter(ImageFilter.MaxFilter(15))
    if clip:  # 다른 부위 변화는 버린다(예: 입 편집이 눈을 살짝 건드린 것)
        keep = Image.new("L", d.size, 0)
        keep.paste(255, clip)
        d = ImageChops.multiply(d, keep)
    return d.filter(ImageFilter.GaussianBlur(2))  # 가장자리 2px만 부드럽게(프레임 섞기가 아니라 이음매 감추기)


def snap_box(box, size):
    x0, y0, x1, y1 = box
    x0, y0 = x0 // SNAP * SNAP, y0 // SNAP * SNAP
    x1, y1 = min(size[0], -(-x1 // SNAP) * SNAP), min(size[1], -(-y1 // SNAP) * SNAP)
    return x0, y0, x1, y1


def patch(name, base, frame, mask, scale, clip=None):
    region = changed(base, frame, clip)
    box = region.getbbox()
    if not box:
        return None
    box = snap_box(box, base.size)
    alpha = ImageChops.multiply(region, mask)  # 달라진 곳만, 원래 투명도대로
    piece = frame.convert("RGBA")
    piece.putalpha(alpha)
    piece = piece.crop(box)
    w, h = round(piece.width * scale), round(piece.height * scale)
    piece.resize((w, h), Image.LANCZOS).save(OUT / f"{name}.webp", quality=92, method=6)
    W, H = base.size
    pct = lambda v, t: round(v / t * 100, 4)
    return {"src": f"/mascot/seorin/{name}.webp", "x": pct(box[0], W), "y": pct(box[1], H),
            "w": pct(box[2] - box[0], W), "h": pct(box[3] - box[1], H), "box": box}


def main(config_path):
    cfg = json.loads(Path(config_path).read_text(encoding="utf-8"))
    here = Path(config_path).parent
    load = lambda p: Image.open(here / p).convert("RGB")
    mask = Image.open(here / cfg["mask"]).convert("L")
    OUT.mkdir(parents=True, exist_ok=True)
    result = {}
    for expr, spec in cfg["expressions"].items():
        base = load(spec["base"])
        scale = cfg.get("size", 768) / base.width
        full = base.convert("RGBA")
        full.putalpha(mask)
        full.resize((cfg.get("size", 768),) * 2, Image.LANCZOS).save(OUT / f"{expr}.webp", quality=90, method=6)
        entry = {"base": f"/mascot/seorin/{expr}.webp"}
        eye_box = tuple(cfg["eye_box"]) if cfg.get("eye_box") else None
        mouth_box = tuple(cfg["mouth_box"]) if cfg.get("mouth_box") else (0, base.height * 2 // 5, base.width, base.height)
        if spec.get("eyes"):
            eyes = {k: patch(f"{expr}-eyes-{k}", base, load(v), mask, scale, eye_box) for k, v in spec["eyes"].items()}
            if all(eyes.values()):
                entry["eyes"] = {k: {kk: vv for kk, vv in p.items() if kk != "box"} for k, p in eyes.items()}
        if spec.get("mouth"):
            mouths = [patch(f"{expr}-mouth-{i}", base, load(v), mask, scale, mouth_box) for i, v in enumerate(spec["mouth"])]
            mouths = [{k: v for k, v in m.items() if k != "box"} for m in mouths if m]
            if mouths:
                entry["mouth"] = mouths
        result[expr] = entry
        print(expr, {k: (len(v) if isinstance(v, (list, dict)) else v) for k, v in entry.items()})
    target = ROOT / "src" / "game" / "guide" / "seorinFrames.json"
    target.write_text(json.dumps(result, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print("wrote", target)


if __name__ == "__main__":
    main(sys.argv[1])
