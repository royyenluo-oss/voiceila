from __future__ import annotations
import os
os.environ["FLAGS_use_mkldnn"] = "0"
os.environ["FLAGS_enable_pir_api"] = "0"
os.environ["FLAGS_enable_pir_in_executor"] = "0"
"""
本地 PaddleOCR HTTP 服务，供 Next.js 调用：
  POST http://127.0.0.1:8000/api/ocr  表单字段 file（图片）
  GET  http://127.0.0.1:8000/health

启动（项目根目录）：
  python paddle-ocr-server/server.py
或：
  npm run ocr:serve
"""

import io
import inspect
import os
import sys
from typing import Any

# 关闭 mkldnn(oneDNN)：避免 PIR 算子报 ConvertPirAttribute2RuntimeAttribute not support（腾讯云等 Linux 常见）
os.environ["FLAGS_use_mkldnn"] = "0"
os.environ.setdefault("FLAGS_enable_mkldnn", "0")
os.environ.setdefault("PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK", "True")

# 上传图最大边长（过大易超时）；仅缩小、不放大
MAX_OCR_EDGE = int(os.environ.get("PADDLE_OCR_MAX_EDGE", "1024"))
JPEG_QUALITY = int(os.environ.get("PADDLE_OCR_JPEG_QUALITY", "85"))

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from PIL import Image

HOST = os.environ.get("PADDLE_OCR_HOST", "127.0.0.1")
PORT = int(os.environ.get("PADDLE_OCR_PORT", "8000"))

app = FastAPI(title="Voiceila PaddleOCR", version="1.0.0")
_cors_origins = os.environ.get("PADDLE_OCR_CORS_ORIGINS", "http://127.0.0.1:3000,http://localhost:3000").split(",")
_cors_origins = [o.strip() for o in _cors_origins if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["*"],
)

_ocr_engine: Any | None = None


# 新版 PaddleOCR 已移除的参数，切勿传入（否则会报 Unknown argument: show_log 等）
_BLOCKED_KWARGS = frozenset(
    {
        "show_log",
        "use_gpu",
        "use_mp",
        "ir_optim",
        "gpu_mem",
    }
)

# 强制关闭 MKLDNN，避免 PIR + oneDNN 不兼容（须传入 PaddleOCR 构造函数）
_MKL_DNN_OFF: dict[str, Any] = {"enable_mkldnn": False}


def _merge_init_kwargs(extra: dict[str, Any]) -> dict[str, Any]:
    return {**_MKL_DNN_OFF, **extra}


def _filter_call_kwargs(callable_fn: Any, candidates: dict[str, Any]) -> dict[str, Any]:
    """只传入目标函数签名支持的参数，并屏蔽已知废弃参数。"""
    try:
        params = set(inspect.signature(callable_fn).parameters.keys()) - {"self"}
    except (TypeError, ValueError):
        return {}
    out: dict[str, Any] = {}
    for k, v in candidates.items():
        if k in _BLOCKED_KWARGS:
            continue
        if k in params:
            out[k] = v
    return out


def _paddleocr_major_version() -> int:
    try:
        import paddleocr

        ver = getattr(paddleocr, "__version__", "2.0.0")
        return int(str(ver).split(".")[0])
    except Exception:
        return 2


def get_ocr_engine():
    global _ocr_engine
    if _ocr_engine is not None:
        return _ocr_engine
    try:
        from paddleocr import PaddleOCR
    except ImportError as e:
        raise RuntimeError(
            "未安装 paddleocr。请在命令提示符执行：\n"
            "  pip install paddleocr pillow opencv-python -i https://pypi.tuna.tsinghua.edu.cn/simple"
        ) from e

    major = _paddleocr_major_version()
    if major >= 3:
        # PaddleOCR 3.x：勿传 show_log / use_angle_cls（会进 common_args 报 Unknown argument）
        init_candidates = [
            _merge_init_kwargs(
                {
                    "lang": "ch",
                    "use_doc_orientation_classify": False,
                    "use_doc_unwarping": False,
                    "use_textline_orientation": False,
                }
            ),
            _merge_init_kwargs({"lang": "ch"}),
        ]
    else:
        init_candidates = [
            _merge_init_kwargs({"lang": "ch", "use_angle_cls": True}),
            _merge_init_kwargs({"lang": "ch"}),
        ]

    init_attempts = [_filter_call_kwargs(PaddleOCR, c) for c in init_candidates]
    init_attempts.append(_filter_call_kwargs(PaddleOCR, _merge_init_kwargs({"lang": "ch"})))
    seen: set[tuple[tuple[str, Any], ...]] = set()
    last_err: Exception | None = None
    for attempt in init_attempts:
        kw = dict(attempt)
        if "lang" not in kw:
            kw["lang"] = "ch"
        key = tuple(sorted(kw.items()))
        if key in seen:
            continue
        seen.add(key)
        try:
            _ocr_engine = PaddleOCR(**kw)
            print(f"PaddleOCR 已加载，初始化参数: {kw}", flush=True)
            return _ocr_engine
        except Exception as e:
            last_err = e
            msg = str(e)
            if "Unknown argument" in msg or "unexpected keyword" in msg.lower():
                continue
            raise
    if last_err is not None:
        raise last_err
    _ocr_engine = PaddleOCR(**_filter_call_kwargs(PaddleOCR, _MKL_DNN_OFF))
    print(f"PaddleOCR 已加载（兜底），初始化参数: {_filter_call_kwargs(PaddleOCR, _MKL_DNN_OFF)}", flush=True)
    return _ocr_engine


def resize_max_edge(bgr: np.ndarray, max_edge: int = MAX_OCR_EDGE) -> np.ndarray:
    """长边限制为 max_edge，使用 INTER_AREA 缩小，不放大。"""
    h, w = bgr.shape[:2]
    long_edge = max(h, w)
    if long_edge <= max_edge:
        return bgr
    scale = max_edge / long_edge
    new_w = max(1, int(round(w * scale)))
    new_h = max(1, int(round(h * scale)))
    return cv2.resize(bgr, (new_w, new_h), interpolation=cv2.INTER_AREA)


def bgr_to_jpeg_bytes(bgr: np.ndarray, quality: int = JPEG_QUALITY) -> bytes:
    ok, buf = cv2.imencode(".jpg", bgr, [int(cv2.IMWRITE_JPEG_QUALITY), quality])
    if not ok:
        raise ValueError("JPEG 编码失败")
    return buf.tobytes()


def normalize_upload_image(data: bytes) -> tuple[np.ndarray, dict[str, int]]:
    """解码 → 长边≤1024 → 转 JPG 再解码，降低体积与推理耗时。"""
    bgr = bytes_to_bgr(data)
    oh, ow = bgr.shape[:2]
    resized = resize_max_edge(bgr)
    jpeg = bgr_to_jpeg_bytes(resized)
    out = bytes_to_bgr(jpeg)
    h, w = out.shape[:2]
    meta = {
        "orig_w": ow,
        "orig_h": oh,
        "w": w,
        "h": h,
        "jpeg_kb": max(1, len(jpeg) // 1024),
    }
    print(
        f"[ocr] 预处理 {ow}x{oh} -> {w}x{h}，JPEG≈{meta['jpeg_kb']}KB",
        flush=True,
    )
    return out, meta


def preprocess_for_tag(bgr: np.ndarray) -> np.ndarray:
    """对比度 + 锐化（在已缩小的图上操作，不再放大）"""
    bgr = resize_max_edge(bgr)
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.2, tileGridSize=(8, 8))
    gray = clahe.apply(gray)
    blur = cv2.GaussianBlur(gray, (0, 0), 1.0)
    sharp = cv2.addWeighted(gray, 1.6, blur, -0.6, 0)
    return cv2.cvtColor(sharp, cv2.COLOR_GRAY2BGR)


def bytes_to_bgr(data: bytes) -> np.ndarray:
    if not data:
        raise ValueError("空文件")
    arr = np.frombuffer(data, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is not None:
        return img
    # 少数格式用 Pillow 再转
    with Image.open(io.BytesIO(data)) as im:
        rgb = im.convert("RGB")
        return cv2.cvtColor(np.array(rgb), cv2.COLOR_RGB2BGR)


def _text_from_item(item: Any) -> str | None:
    if item is None:
        return None
    if isinstance(item, str):
        return item.strip() or None
    if isinstance(item, (list, tuple)):
        if len(item) >= 2 and isinstance(item[1], (list, tuple)) and item[1]:
            return str(item[1][0]).strip() or None
        if len(item) >= 2 and isinstance(item[1], str):
            return item[1].strip() or None
    if isinstance(item, dict):
        for key in ("text", "rec_text", "transcription"):
            if key in item and item[key]:
                return str(item[key]).strip()
    return None


def _box_center(box: Any) -> tuple[float, float] | None:
    try:
        if isinstance(box, (list, tuple)) and len(box) >= 4:
            xs = [float(p[0]) for p in box]
            ys = [float(p[1]) for p in box]
            return sum(xs) / len(xs), sum(ys) / len(ys)
    except (TypeError, IndexError, ValueError):
        pass
    return None


def _score_from_rest(rest: Any) -> float | None:
    try:
        if isinstance(rest, (list, tuple)) and len(rest) >= 2:
            return float(rest[1])
    except (TypeError, ValueError):
        pass
    return None


def collect_paddlex_v3_rows(raw: Any) -> list[tuple[float, float, str, float | None]]:
    """PaddleOCR 3.x predict() 返回的 rec_texts / dt_polys 结构"""
    rows: list[tuple[float, float, str, float | None]] = []
    pages = raw if isinstance(raw, list) else [raw]
    for page in pages:
        if page is None:
            continue
        data = page
        if hasattr(page, "json"):
            try:
                data = page.json()
            except Exception:
                data = dict(page) if hasattr(page, "keys") else page
        if not isinstance(data, dict):
            continue
        texts = data.get("rec_texts") or []
        polys = data.get("dt_polys") or []
        scores = data.get("rec_scores") or data.get("rec_score") or []
        for i, text in enumerate(texts):
            t = str(text).strip()
            if not t:
                continue
            sc = None
            if i < len(scores):
                try:
                    sc = float(scores[i])
                except (TypeError, ValueError):
                    sc = None
            y, x = float(i), 0.0
            if i < len(polys):
                c = _box_center(polys[i])
                if c:
                    x, y = c[0], c[1]
            rows.append((y, x, t, sc))
    return rows


def collect_ocr_rows(raw: Any) -> list[tuple[float, float, str, float | None]]:
    """收集 (y, x, text, score) 供排序与逐行输出"""
    if raw is None:
        return []
    v3_rows = collect_paddlex_v3_rows(raw)
    if v3_rows:
        return v3_rows
    rows: list[tuple[float, float, str, float | None]] = []

    def walk(node: Any, depth: int = 0) -> None:
        if node is None:
            return
        if isinstance(node, str):
            t = node.strip()
            if t:
                rows.append((depth * 1000.0, 0.0, t, None))
            return
        if isinstance(node, dict):
            t = _text_from_item(node)
            if t:
                rows.append((0.0, 0.0, t, None))
            for v in node.values():
                walk(v, depth + 1)
            return
        if not isinstance(node, (list, tuple)):
            return

        if len(node) >= 2:
            box, rest = node[0], node[1]
            t = _text_from_item(node) or _text_from_item(rest)
            sc = _score_from_rest(rest)
            if t and isinstance(box, (list, tuple)) and box and isinstance(box[0], (list, tuple, int, float)):
                c = _box_center(box)
                if c:
                    rows.append((c[1], c[0], t, sc))
                    return

        for child in node:
            walk(child, depth + 1)

    walk(raw)
    return rows


def rows_to_text_and_lines(rows: list[tuple[float, float, str, float | None]]) -> tuple[str, list[dict]]:
    if not rows:
        return "", []
    rows_sorted = sorted(rows, key=lambda r: (round(r[0] / 12), r[1]))
    plain_lines: list[str] = []
    last_y: float | None = None
    for y, _x, text, _sc in rows_sorted:
        if last_y is not None and abs(y - last_y) > 25 and plain_lines:
            plain_lines.append("")
        plain_lines.append(text)
        last_y = y
    full_text = "\n".join(plain_lines).strip()
    json_lines: list[dict] = []
    for i, (_y, _x, text, sc) in enumerate(rows_sorted, start=1):
        if not text:
            continue
        item: dict = {"index": i, "text": text}
        if sc is not None:
            item["score"] = round(sc, 4)
        json_lines.append(item)
    return full_text, json_lines


def flatten_ocr_output(raw: Any) -> str:
    text, _ = rows_to_text_and_lines(collect_ocr_rows(raw))
    return text


def _invoke_ocr_engine(ocr: Any, bgr: np.ndarray) -> Any:
    """兼容 PaddleOCR 2.x / 3.x；3.x 只用 predict，勿传 cls/show_log。"""
    last_err: Exception | None = None
    major = _paddleocr_major_version()

    predict = getattr(ocr, "predict", None)
    if callable(predict):
        try:
            return predict(bgr)
        except Exception as e:
            last_err = e
            if "Unknown argument" not in str(e):
                raise

    if major < 3:
        ocr_fn = getattr(ocr, "ocr", None)
        if callable(ocr_fn):
            for extra in ({}, {"cls": True}):
                kw = _filter_call_kwargs(ocr_fn, extra)
                try:
                    return ocr_fn(bgr, **kw) if kw else ocr_fn(bgr)
                except Exception as e:
                    last_err = e
                    if "Unknown argument" in str(e) or "unexpected keyword" in str(e).lower():
                        continue

    if last_err is not None:
        raise last_err
    raise RuntimeError("PaddleOCR 实例无可用 predict/ocr 方法")


def _run_ocr_once_with_lines(bgr: np.ndarray) -> tuple[str, list[dict]]:
    ocr = get_ocr_engine()
    raw: Any = None
    try:
        raw = _invoke_ocr_engine(ocr, bgr)
    except Exception as e:
        raise e
    if isinstance(raw, dict):
        for key in ("rec_text", "text", "result"):
            if key in raw:
                return rows_to_text_and_lines(collect_ocr_rows(raw[key]))
    return rows_to_text_and_lines(collect_ocr_rows(raw))


def run_ocr_on_image(bgr: np.ndarray) -> tuple[str, list[dict]]:
    """先识别缩小后的原图；无文字再试轻度增强，避免重复跑大图。"""
    try:
        text, lines = _run_ocr_once_with_lines(bgr)
        if text.strip():
            return text, lines
    except Exception:
        pass
    try:
        return _run_ocr_once_with_lines(preprocess_for_tag(bgr))
    except Exception:
        return _run_ocr_once_with_lines(bgr)


@app.get("/health")
def health():
    return {"ok": True, "service": "paddle-ocr", "port": PORT}


@app.post("/api/ocr")
async def ocr_upload(file: UploadFile = File(...)):
    try:
        data = await file.read()
        bgr, meta = normalize_upload_image(data)
        text, lines = run_ocr_on_image(bgr)
        if not text:
            return {"text": "", "lines": [], "ok": True, "message": "未识别到文字", "preprocess": meta}
        return {"text": text, "lines": lines, "ok": True, "preprocess": meta}
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e


def main():
    try:
        import uvicorn
    except ImportError:
        print("请先安装：pip install fastapi uvicorn python-multipart", file=sys.stderr)
        sys.exit(1)

    print(f"PaddleOCR 服务启动：http://{HOST}:{PORT}")
    print(f"  健康检查 GET  /health")
    print(f"  识别接口 POST /api/ocr  (表单字段 file)")
    print("首次识别会下载模型，请耐心等待…")
    uvicorn.run(app, host=HOST, port=PORT, log_level="info")


if __name__ == "__main__":
    main()
