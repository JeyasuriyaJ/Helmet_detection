# helmet_detection/detector.py
from pathlib import Path
import cv2
import numpy as np
from ultralytics import YOLO

BASE_DIR = Path(__file__).resolve().parent.parent
MODEL_PATH = BASE_DIR / "models" / "best.pt"

# Lazy-load / single-load YOLO model
try:
    yolo_model = YOLO(str(MODEL_PATH))
    # Force CPU usage to avoid GPU issues
    yolo_model.to('cpu')
    print(f"✅ YOLO model loaded successfully from {MODEL_PATH}")
except Exception as e:
    print(f"❌ Error loading YOLO model: {e}")
    yolo_model = None

# Try to read class names from the model. ultralytics typically exposes `.names`
MODEL_NAMES = getattr(yolo_model, "names", None)
if MODEL_NAMES is None:
    # fallback: produce numeric names
    MODEL_NAMES = {i: str(i) for i in range(100)}

# Default thresholds (adjust if needed)
DEFAULT_CONF = 0.1
DEFAULT_IOU = 0.45

# Colors for annotation (BGR tuples)
COLOR_MAP = {
    "person": (0, 0, 255),      # red
    "helmet": (0, 255, 0),      # green
    "no_helmet": (0, 165, 255), # orange
}

# Generic white fallback
DEFAULT_COLOR = (255, 255, 255)


def _label_for_class_id(cls_id: int) -> str:
    """Return class label string for class index from model.names."""
    # MODEL_NAMES may be a dict {int: name} or list-like; handle both
    if isinstance(MODEL_NAMES, dict):
        return MODEL_NAMES.get(cls_id, str(cls_id))
    try:
        return MODEL_NAMES[cls_id]
    except Exception:
        return str(cls_id)


def run_inference_bgr(
    frame_bgr: np.ndarray,
    conf_thresh: float = DEFAULT_CONF,
    iou_thresh: float = DEFAULT_IOU,
):
    """
    Run YOLO inference on an OpenCV BGR frame and draw annotations.

    Returns:
      - annotated_frame_bgr (np.ndarray)
      - detections: list of dicts {class_id, label, confidence, bbox}
    """

    # IMPORTANT: draw on a COPY
    vis_frame = frame_bgr.copy()

    if yolo_model is None:
        print("❌ YOLO model not loaded, returning empty detections")
        return vis_frame, []

    try:
        results = yolo_model(
            frame_bgr,
            conf=conf_thresh,
            iou=iou_thresh,
            verbose=False,
            device='cpu'  # Force CPU usage
        )[0]
    except Exception as e:
        print(f"❌ Error during inference: {e}")
        return vis_frame, []

    detections = []

    if results.boxes is None:
        return vis_frame, detections

    for box in results.boxes:
        cls_id = int(box.cls.item())
        conf = float(box.conf.item())
        
        # Only process detections with confidence > 0.60
        if conf < 0.60:
            continue
            
        x1, y1, x2, y2 = box.xyxy[0].tolist()

        raw_label = _label_for_class_id(cls_id)

        # 🔧 NORMALIZE LABEL
        label = (
            raw_label
            .lower()
            .replace("-", "_")
            .replace(" ", "_")
        )

        detections.append({
            "class_id": cls_id,
            "label": label,
            "confidence": conf,
            "bbox": [x1, y1, x2, y2],
        })

        color = COLOR_MAP.get(label, DEFAULT_COLOR)

        # Draw bounding box
        cv2.rectangle(
            vis_frame,
            (int(x1), int(y1)),
            (int(x2), int(y2)),
            color,
            3
        )

        # Draw label
        cv2.putText(
            vis_frame,
            f"{label} {conf:.2f}",
            (int(x1), max(int(y1) - 10, 15)),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.7,
            color,
            2,
            lineType=cv2.LINE_AA,
        )

    return vis_frame, detections
