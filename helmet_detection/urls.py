from django.urls import path
from . import views

app_name = "core"

urlpatterns = [
    path("", views.index, name="index"),
    path("dashboard/", views.dashboard_page, name="dashboard"),
    path("upload/", views.upload_page, name="upload"),
    path("webcam/", views.webcam_page, name="webcam"),
    path("home/", views.home_page, name="home"),

    path("login/", views.login_view, name="login"),
    path("logout/", views.logout_view, name="logout"),

    path("api/dashboard/", views.dashboard_stats),
    path("api/logs/", views.logs_api),
    path("api/detect-image/", views.detect_from_image),
    path("api/detect-video/", views.detect_from_video),
    path("api/detect-live/", views.detect_live),

    path("api/webcam/start/", views.start_webcam),
    path("api/webcam/stop/", views.stop_webcam),
    path("webcam/stream/", views.webcam_stream_view),
]
