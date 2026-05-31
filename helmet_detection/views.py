import cv2
import numpy as np
import os
import tempfile
from datetime import timedelta


from django.conf import settings
from django.contrib.auth.decorators import login_required
from django.core.files.base import ContentFile
from django.db.models import Sum
from django.http import JsonResponse, StreamingHttpResponse, HttpResponseBadRequest
from django.shortcuts import render, redirect
from django.utils import timezone
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST

from .detector import run_inference_bgr
from .models import DetectionLog

from django.contrib.auth import authenticate, login, logout
from django.shortcuts import redirect


# =========================
# PAGE VIEWS
# =========================

def index(request):
    return render(request, "helmet_detection/index.html")


@login_required(login_url="/login/")
def home_page(request):
    return render(request, "helmet_detection/home.html")


@login_required(login_url="/login/")
def dashboard_page(request):
    return render(request, "helmet_detection/dashboard.html")


@login_required(login_url="/login/")
def upload_page(request):
    return render(request, "helmet_detection/upload.html")


@login_required(login_url="/login/")
def webcam_page(request):
    return render(request, "helmet_detection/webcam.html")


# =========================
# DASHBOARD STATS API
# =========================

@csrf_exempt
def dashboard_stats(request):
    total_detections = DetectionLog.objects.count()
    total_violations = DetectionLog.objects.filter(has_violation=True).count()

    total_helmet = DetectionLog.objects.aggregate(
        total=Sum("num_helmet")
    )["total"] or 0

    total_no_helmet = DetectionLog.objects.aggregate(
        total=Sum("num_no_helmet")
    )["total"] or 0

    total_person = total_helmet + total_no_helmet

    print(f"Dashboard Stats: detections={total_detections}, violations={total_violations}")
    
    return JsonResponse({
        "total_detections": total_detections,
        "total_violations": total_violations,
        "total_person": total_person,
        "total_helmet": total_helmet,
        "total_no_helmet": total_no_helmet,
    })


# =========================
# IMAGE DETECTION API
# =========================

@csrf_exempt
@require_POST
def detect_from_image(request):
    try:
        image_file = request.FILES.get("image")
        if not image_file:
            return HttpResponseBadRequest("No image uploaded.")

        file_bytes = np.asarray(bytearray(image_file.read()), dtype=np.uint8)
        frame = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)
        if frame is None:
            return HttpResponseBadRequest("Invalid image.")

        print(f"Processing image with shape: {frame.shape}")
        vis_frame, detections = run_inference_bgr(frame, conf_thresh=0.2)
        print(f"Found {len(detections)} detections")

        num_persons = sum(1 for d in detections if d["label"] == "person")
        num_helmet = sum(1 for d in detections if d["label"] == "helmet")
        num_no_helmet = sum(1 for d in detections if d["label"] == "no_helmet")

        has_violation = num_no_helmet > 0

        _, buffer = cv2.imencode(".jpg", vis_frame)
        image_content = ContentFile(buffer.tobytes())

        log = DetectionLog.objects.create(
            image=image_content,
            num_persons=num_persons,
            num_helmet=num_helmet,
            num_no_helmet=num_no_helmet,
            has_violation=has_violation,
            raw_detections=detections,
        )
        log.image.name = f"violations/{log.id}.jpg"
        log.save()

        return JsonResponse({
            "image_url": log.image.url,
            "detections": detections,
            "num_persons": num_persons,
            "num_helmet": num_helmet,
            "num_no_helmet": num_no_helmet,
            "has_violation": has_violation,
        })
    except Exception as e:
        print(f"Error in detect_from_image: {str(e)}")
        import traceback
        traceback.print_exc()
        return JsonResponse({"error": str(e)}, status=500)


# =========================
# VIDEO DETECTION API
# =========================

@csrf_exempt
@require_POST
def detect_from_video(request):
    video_file = request.FILES.get("video")
    if not video_file:
        return HttpResponseBadRequest("No video uploaded.")

    tmp_fd, tmp_path = tempfile.mkstemp(suffix=".mp4")
    with os.fdopen(tmp_fd, "wb") as f:
        for chunk in video_file.chunks():
            f.write(chunk)

    cap = cv2.VideoCapture(tmp_path)
    if not cap.isOpened():
        os.remove(tmp_path)
        return HttpResponseBadRequest("Cannot read video.")

    fps = cap.get(cv2.CAP_PROP_FPS)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH))
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))

    output_dir = os.path.join(settings.MEDIA_ROOT, "processed_videos")
    os.makedirs(output_dir, exist_ok=True)

    filename = f"annotated_{int(timezone.now().timestamp())}.mp4"
    output_path = os.path.join(output_dir, filename)

    out = cv2.VideoWriter(
        output_path,
        cv2.VideoWriter_fourcc(*"mp4v"),
        fps,
        (width, height),
    )

    stats = {"total_person": 0, "helmet": 0, "no_helmet": 0}
    violation_logged = False
    frame_number = 0

    while True:
        ret, frame = cap.read()
        if not ret:
            print("✅ Video processing finished")
            break

        frame_number += 1

        vis_frame, detections = run_inference_bgr(frame, conf_thresh=0.05)

        # --- Frame-wise counts ---
        frame_person = 0
        frame_helmet = 0
        frame_no_helmet = 0

        for d in detections:
            label = d["label"].lower().replace("-", "_").replace(" ", "_")
            if label == "person":
                frame_person += 1
                stats["total_person"] += 1
            elif label == "helmet":
                frame_helmet += 1
                stats["helmet"] += 1
            elif label in ["no_helmet", "nohelmet"]:
                frame_no_helmet += 1
                stats["no_helmet"] += 1

        print(
            f"Frame {frame_number:05d} | "
            f"Person: {frame_person} | "
            f"Helmet: {frame_helmet} | "
            f"No Helmet: {frame_no_helmet}"
        )

        if not violation_logged and any(d["label"] == "no_helmet" for d in detections):
            _, buffer = cv2.imencode(".jpg", vis_frame)
            image_content = ContentFile(buffer.tobytes())

            log = DetectionLog.objects.create(
                image=image_content,
                num_persons=stats["total_person"],
                num_helmet=stats["helmet"],
                num_no_helmet=stats["no_helmet"],
                has_violation=True,
                raw_detections=detections,
            )
            log.image.name = f"violations/video_{log.id}.jpg"
            log.save()
            violation_logged = True

        out.write(vis_frame)

    cap.release()
    out.release()
    os.remove(tmp_path)

    #video_url = "/processed_videos/" + filename
    video_url = settings.MEDIA_URL + "processed_videos/" + filename


    return JsonResponse({
        "video_url": video_url,
        "download_url": video_url,
        "stats": stats,
        "violation_logged": violation_logged,
    })


# =========================
# WEBCAM STREAM (START / STOP)
# =========================

webcam_active = False


@require_POST
def start_webcam(request):
    global webcam_active
    webcam_active = True
    return JsonResponse({"status": "started"})


@require_POST
def stop_webcam(request):
    global webcam_active
    webcam_active = False
    return JsonResponse({"status": "stopped"})


def gen_webcam_stream():
    global webcam_active
    cap = cv2.VideoCapture(0)

    while webcam_active:
        ret, frame = cap.read()
        if not ret:
            break

        vis_frame, detections = run_inference_bgr(frame, conf_thresh=0.05)
        
        has_violation = any(d["label"] == "no_helmet" for d in detections)

        if has_violation:
            cv2.putText(vis_frame, "ALERT",
                (20, 40),
                cv2.FONT_HERSHEY_SIMPLEX,
                1.2,
                (0, 0, 255),
                3)
        else:
            cv2.putText(vis_frame, "SAFE",
                (20, 40),
                cv2.FONT_HERSHEY_SIMPLEX,
                1.2,
                (0, 255, 0),
                3)
        
        # Add live detection counts
        person_count = sum(1 for d in detections if d["label"] == "person")
        helmet_count = sum(1 for d in detections if d["label"] == "helmet")
        no_helmet_count = sum(1 for d in detections if d["label"] == "no_helmet")
        
        cv2.putText(vis_frame, f"Persons: {person_count}",
            (20, 80), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (255, 255, 255), 2)
        cv2.putText(vis_frame, f"Helmets: {helmet_count}",
            (20, 110), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 255, 0), 2)
        cv2.putText(vis_frame, f"No Helmets: {no_helmet_count}",
            (20, 140), cv2.FONT_HERSHEY_SIMPLEX, 0.7, (0, 0, 255), 2)


        _, buffer = cv2.imencode(".jpg", vis_frame)
        yield (
            b"--frame\r\n"
            b"Content-Type: image/jpeg\r\n\r\n" +
            buffer.tobytes() +
            b"\r\n"
        )

    cap.release()


def webcam_stream_view(request):
    return StreamingHttpResponse(
        gen_webcam_stream(),
        content_type="multipart/x-mixed-replace; boundary=frame",
    )


# =========================
# LOGS API
# =========================

@login_required(login_url="/login/")
def logs_api(request):
    logs = DetectionLog.objects.order_by("-timestamp")[:50]

    return JsonResponse([
        {
            "time": log.timestamp.isoformat(),
            "persons": log.num_persons,
            "helmet": log.num_helmet,
            "no_helmet": log.num_no_helmet,
            "violation": log.has_violation,
            "image": log.image.url if log.image else "",
        }
        for log in logs
    ], safe=False)

def login_view(request):
    if request.method == "POST":
        form_type = request.POST.get("form_type")
        
        if form_type == "register":
            username = request.POST.get("username")
            email = request.POST.get("email")
            password = request.POST.get("password")
            confirm_password = request.POST.get("confirm_password")
            
            if password != confirm_password:
                return render(request, "helmet_detection/login.html", {
                    "error": "Passwords do not match"
                })
            
            from django.contrib.auth.models import User
            if User.objects.filter(username=username).exists():
                return render(request, "helmet_detection/login.html", {
                    "error": "Username already exists"
                })
            
            user = User.objects.create_user(username=username, email=email, password=password)
            return render(request, "helmet_detection/login.html", {
                "success": "Account created successfully! Please login."
            })
        
        else:  # login
            username = request.POST.get("username")
            password = request.POST.get("password")

            user = authenticate(request, username=username, password=password)
            if user is not None:
                login(request, user)
                return redirect("/home/")
            else:
                return render(request, "helmet_detection/login.html", {
                    "error": "Invalid username or password"
                })

    return render(request, "helmet_detection/login.html")


def logout_view(request):
    logout(request)
    return redirect("/login/")


@csrf_exempt
@require_POST
def detect_live(request):
    try:
        image_file = request.FILES.get("image")
        if not image_file:
            return HttpResponseBadRequest("No image uploaded.")

        file_bytes = np.asarray(bytearray(image_file.read()), dtype=np.uint8)
        frame = cv2.imdecode(file_bytes, cv2.IMREAD_COLOR)
        if frame is None:
            return HttpResponseBadRequest("Invalid image.")

        # Run inference using the loaded YOLO model (using 0.60 threshold as defined in detector)
        vis_frame, detections = run_inference_bgr(frame, conf_thresh=0.20)

        # Simply return the detections without database logging
        return JsonResponse({
            "detections": detections,
        })
    except Exception as e:
        print(f"Error in detect_live: {str(e)}")
        return JsonResponse({"error": str(e)}, status=500)


