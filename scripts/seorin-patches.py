"""서린 초상화 조각 만들기.

전체 프레임(눈 감기·입 벌리기 등 nightshift 지시형 편집 결과)을 기본 그림과 비교해, 달라진 곳만 작은 조각(webp)으로 잘라낸다.
화면에서는 기본 그림 위에 눈 조각과 입 조각을 각각 바꿔 끼운다(섞지 않음). 눈을 감은 채 말하는 조합도 된다.

사용: python scripts/seorin-patches.py config.json
config 예:
{"mask": "mask.png", "size": 768,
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
    d = d.filter(ImageFilter.MaxFilter(7))  # 경계를 조금 넓혀 이음매를 없앤다
    if clip:  # 다른 부위 변화는 버린다(예: 입 편집이 눈을 살짝 건드린 것)
        keep = Image.new("L", d.size, 0)
        keep.paste(255, clip)
        d = ImageChops.multiply(d, keep)
    return d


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
        eye_bottom = None
        if spec.get("eyes"):
            eyes = {k: patch(f"{expr}-eyes-{k}", base, load(v), mask, scale) for k, v in spec["eyes"].items()}
            if all(eyes.values()):
                eye_bottom = max(p["box"][3] for p in eyes.values())
                entry["eyes"] = {k: {kk: vv for kk, vv in p.items() if kk != "box"} for k, p in eyes.items()}
        if spec.get("mouth"):
            # 입 조각은 눈 아래만 본다. 눈 조각이 없으면 얼굴 아래쪽 절반 정도부터.
            top = eye_bottom if eye_bottom else base.height * 2 // 5
            clip = (0, top, base.width, base.height)
            mouths = [patch(f"{expr}-mouth-{i}", base, load(v), mask, scale, clip) for i, v in enumerate(spec["mouth"])]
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
