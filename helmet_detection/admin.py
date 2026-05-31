from django.contrib import admin
from .models import DetectionLog


@admin.register(DetectionLog)
class DetectionLogAdmin(admin.ModelAdmin):
    list_display = ("timestamp", "num_persons", "num_helmet", "num_no_helmet", "has_violation")
    list_filter = ("has_violation", "timestamp")
    ordering = ("-timestamp",)
