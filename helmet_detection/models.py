from django.db import models


class DetectionLog(models.Model):
    """
    Stores each detection result (especially violations).
    """
    image = models.ImageField(upload_to="violations/")
    timestamp = models.DateTimeField(auto_now_add=True)

    num_persons = models.PositiveIntegerField(default=0)
    num_helmet = models.PositiveIntegerField(default=0)
    num_no_helmet = models.PositiveIntegerField(default=0)

    has_violation = models.BooleanField(default=False)

    raw_detections = models.JSONField(default=list, blank=True)

    def __str__(self):
        return f"{self.timestamp} | persons={self.num_persons}, no_helmet={self.num_no_helmet}"
