// Safeguard AI CCTV Surveillance Console Controller

// Get CSRF Token
function getCSRFToken() {
  return document.querySelector('[name=csrfmiddlewaretoken]')?.value || 
         document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') ||
         getCookie('csrftoken');
}

function getCookie(name) {
  let cookieValue = null;
  if (document.cookie && document.cookie !== '') {
    const cookies = document.cookie.split(';');
    for (let i = 0; i < cookies.length; i++) {
      const cookie = cookies[i].trim();
      if (cookie.substring(0, name.length + 1) === (name + '=')) {
        cookieValue = decodeURIComponent(cookie.substring(name.length + 1));
        break;
      }
    }
  }
  return cookieValue;
}

// Detect image helper
async function detectImage(file) {
  const fd = new FormData();
  fd.append("image", file);
  
  const csrfToken = getCSRFToken();
  if (csrfToken) {
    fd.append('csrfmiddlewaretoken', csrfToken);
  }

  const res = await fetch("/api/detect-image/", {
    method: "POST",
    body: fd,
    headers: {
      'X-CSRFToken': csrfToken || ''
    }
  });

  if (!res.ok) throw new Error("Compliance detection failed");
  return res.json();
}

// Detect live helper (lightweight, skips database logs)
async function detectLive(file) {
  const fd = new FormData();
  fd.append("image", file);
  
  const csrfToken = getCSRFToken();
  if (csrfToken) {
    fd.append('csrfmiddlewaretoken', csrfToken);
  }

  const res = await fetch("/api/detect-live/", {
    method: "POST",
    body: fd,
    headers: {
      'X-CSRFToken': csrfToken || ''
    }
  });

  if (!res.ok) throw new Error("Live compliance detection failed");
  return res.json();
}

// Global drawing utility for webcam overlay canvas
function drawBoxes(img, canvas, detections) {
  const ctx = canvas.getContext("2d");
  canvas.width = img.videoWidth || img.naturalWidth || 640;
  canvas.height = img.videoHeight || img.naturalHeight || 480;

  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.lineWidth = 3;
  ctx.shadowBlur = 4;

  detections.forEach((d, i) => {
    if (!d.bbox || d.bbox.length < 4) return;
    
    // Bbox absolute coordinates from YOLOv8: [x1, y1, x2, y2]
    const x = d.bbox[0];
    const y = d.bbox[1];
    const w = d.bbox[2] - d.bbox[0];
    const h = d.bbox[3] - d.bbox[1];

    // Set colors: Green for helmet, Red for no_helmet, Blue/Cyan for person
    let strokeColor = "rgb(0, 229, 255)"; // default cyan
    let shadowColor = "rgba(0, 229, 255, 0.4)";
    
    if (d.label === "helmet") {
      strokeColor = "rgb(16, 185, 129)"; // emerald green
      shadowColor = "rgba(16, 185, 129, 0.4)";
    } else if (d.label === "no_helmet") {
      strokeColor = "rgb(239, 68, 68)"; // crimson red
      shadowColor = "rgba(239, 68, 68, 0.5)";
    }

    ctx.strokeStyle = strokeColor;
    ctx.shadowColor = shadowColor;
    ctx.strokeRect(x, y, w, h);

    // Label tag
    ctx.fillStyle = "rgba(17, 24, 39, 0.85)";
    const label = `${d.label.toUpperCase()} (${Math.round((d.confidence || d.score || 0.8) * 100)}%)`;
    
    ctx.font = "bold 11px 'Outfit', sans-serif";
    const textWidth = ctx.measureText(label).width;
    
    ctx.fillRect(x, y - 22, textWidth + 12, 22);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, x + 6, y - 7);
  });
  
  // Reset shadows
  ctx.shadowBlur = 0;
}

function clearCanvas(canvas) {
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0, 0, canvas.width, canvas.height);
}

// BIND DOM ELEMENTS
const startBtn = document.getElementById("startBtn");
const snapBtn = document.getElementById("snapBtn");
const stopBtn = document.getElementById("stopBtn");
const video = document.getElementById("video");
const overlay = document.getElementById("videoOverlay");
const placeholder = document.getElementById("viewfinderPlaceholder");
const hudTopPanel = document.getElementById("hudTopPanel");
const statusBanner = document.getElementById("surveillanceStatusBanner");
const telemetryDeck = document.getElementById("telemetryDeck");
const deckEmptyState = document.getElementById("deckEmptyState");
const snapshotCountBadge = document.getElementById("snapshotCount");

let stream = null;
let snapshotCount = 0;
let liveDetectionActive = false;

// Real-time loop that continuously captures frames and draws bounding boxes
async function runLiveDetectionLoop() {
  if (!liveDetectionActive || !stream) return;

  const c = document.createElement("canvas");
  c.width = video.videoWidth || 640;
  c.height = video.videoHeight || 480;
  
  const ctx = c.getContext("2d");
  try {
    ctx.drawImage(video, 0, 0, c.width, c.height);
    // Compress frame to JPEG 50% to optimize file size and localhost transmission speed
    const blob = await new Promise(res => c.toBlob(res, "image/jpeg", 0.5));
    const data = await detectLive(blob);

    if (liveDetectionActive && stream) {
      overlay.width = video.videoWidth;
      overlay.height = video.videoHeight;

      let isViolation = false;
      if (data.detections && data.detections.length > 0) {
        drawBoxes(video, overlay, data.detections);
        isViolation = data.detections.some(d => d.label === "no_helmet");
      } else {
        clearCanvas(overlay);
      }

      updateStatusBanner(isViolation ? 'violation' : 'safe');
    }
  } catch (error) {
    console.error("Live camera frame dropped:", error);
  }

  // Trigger next frame after 30ms for maximum possible fluid frame rate tracking
  if (liveDetectionActive) {
    setTimeout(runLiveDetectionLoop, 30);
  }
}

// Update status banner utility
function updateStatusBanner(state) {
  if (!statusBanner) return;
  
  if (state === 'offline') {
    statusBanner.className = "cctv-status-banner offline";
    statusBanner.innerHTML = `<i class="fa-solid fa-power-off"></i> <span>CONSOLE OFFLINE</span>`;
  } else if (state === 'safe') {
    statusBanner.className = "cctv-status-banner safe";
    statusBanner.innerHTML = `<i class="fa-solid fa-shield-halved" style="animation: pulse-dot 1.5s infinite;"></i> <span>STATUS: SECURE</span>`;
  } else if (state === 'violation') {
    statusBanner.className = "cctv-status-banner violation";
    statusBanner.innerHTML = `<i class="fa-solid fa-triangle-exclamation" style="animation: pulse-dot 0.8s infinite;"></i> <span>STATUS: VIOLATION DETECTED</span>`;
  }
}

// START MONITORING
startBtn.onclick = async () => {
  try {
    startBtn.disabled = true;
    startBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Establishing...`;
    
    stream = await navigator.mediaDevices.getUserMedia({ 
      video: { 
        width: { ideal: 1280 },
        height: { ideal: 720 }
      } 
    });
    
    video.srcObject = stream;
    video.style.display = "block";
    
    if (placeholder) placeholder.style.display = "none";
    if (hudTopPanel) hudTopPanel.style.display = "flex";
    
    updateStatusBanner('safe');
    
    // Kickstart real-time live box detection
    liveDetectionActive = true;
    runLiveDetectionLoop();
    
    // Send start signal to backend compliance
    const csrfToken = getCSRFToken();
    await fetch("/api/webcam/start/", {
      method: "POST",
      headers: {
        'X-CSRFToken': csrfToken || '',
        'Content-Type': 'application/json'
      }
    });
    
    startBtn.innerHTML = `<i class="fa-solid fa-network-wired"></i> Connection Active`;
    
    // Enable other controls
    stopBtn.disabled = false;
    stopBtn.style.opacity = "1";
    stopBtn.style.cursor = "pointer";
    
    snapBtn.disabled = false;
    snapBtn.style.opacity = "1";
    snapBtn.style.cursor = "pointer";
    
  } catch (error) {
    console.error('Error starting surveillance stream:', error);
    alert('Failed to establish hardware camera stream: ' + error.message);
    startBtn.disabled = false;
    startBtn.innerHTML = `<i class="fa-solid fa-power-off"></i> Connect Stream`;
    updateStatusBanner('offline');
  }
};

// STOP MONITORING
stopBtn.onclick = async () => {
  // Gracefully stop the background live loops first
  liveDetectionActive = false;
  
  if (stream) {
    stream.getTracks().forEach(t => t.stop());
    stream = null;
  }
  
  video.style.display = "none";
  if (placeholder) placeholder.style.display = "flex";
  if (hudTopPanel) hudTopPanel.style.display = "none";
  
  clearCanvas(overlay);
  updateStatusBanner('offline');
  
  // Disable controls
  stopBtn.disabled = true;
  stopBtn.style.opacity = "0.5";
  stopBtn.style.cursor = "not-allowed";
  
  snapBtn.disabled = true;
  snapBtn.style.opacity = "0.5";
  snapBtn.style.cursor = "not-allowed";
  
  startBtn.disabled = false;
  startBtn.innerHTML = `<i class="fa-solid fa-power-off"></i> Connect Stream`;
  
  // Send stop signal to backend compliance
  try {
    const csrfToken = getCSRFToken();
    await fetch("/api/webcam/stop/", {
      method: "POST",
      headers: {
        'X-CSRFToken': csrfToken || '',
        'Content-Type': 'application/json'
      }
    });
  } catch (error) {
    console.error('Error stopping backend camera stream:', error);
  }
};

// CAPTURE COMPLIANCE TELEMETRY
snapBtn.onclick = async () => {
  if (!stream) return alert("Camera connection is currently offline.");

  const prevText = snapBtn.innerHTML;
  snapBtn.disabled = true;
  snapBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Processing...`;

  // Draw frame on canvas to compile blob
  const c = document.createElement("canvas");
  c.width = video.videoWidth || 640;
  c.height = video.videoHeight || 480;
  
  const ctx = c.getContext("2d");
  ctx.drawImage(video, 0, 0, c.width, c.height);

  const dataUrl = c.toDataURL("image/png");
  const blob = await new Promise(res => c.toBlob(res, "image/png"));

  try {
    const data = await detectImage(blob);
    
    // Resize overlay canvas to perfectly map viewport coordinates
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
    
    // Reset banner status to Safe before checking details
    let isViolation = false;
    let personCount = 0;
    let helmetCount = 0;
    let noHelmetCount = 0;

    if (data.detections && data.detections.length > 0) {
      // Draw standard bounding boxes on viewfinder overlay
      drawBoxes(video, overlay, data.detections);
      
      // Calculate specific counts
      data.detections.forEach(d => {
        if (d.label === "person") personCount++;
        else if (d.label === "helmet") helmetCount++;
        else if (d.label === "no_helmet") {
          noHelmetCount++;
          isViolation = true;
        }
      });
    } else {
      clearCanvas(overlay);
    }

    // Set CCTV status indicators
    updateStatusBanner(isViolation ? 'violation' : 'safe');

    // Remove empty state if logging first entry
    if (deckEmptyState) {
      deckEmptyState.style.display = "none";
    }

    // Dynamic logging cards
    snapshotCount++;
    if (snapshotCountBadge) {
      snapshotCountBadge.textContent = `${snapshotCount} Snapshot${snapshotCount > 1 ? 's' : ''}`;
    }

    const logCard = document.createElement('div');
    logCard.className = 'telemetry-card-item';
    
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    
    // Construct tag elements
    let tagsHtml = `
      <span class="telemetry-tag persons">${personCount} Workers</span>
      <span class="telemetry-tag helmet">${helmetCount} Safe</span>
    `;
    
    if (noHelmetCount > 0) {
      tagsHtml += `<span class="telemetry-tag danger">${noHelmetCount} Alert</span>`;
    }

    // Use the official server-side annotated image URL (which contains the bounding boxes drawn by python)
    const finalImgUrl = data.image_url || dataUrl;

    logCard.innerHTML = `
      <img src="${finalImgUrl}" class="telemetry-item-thumb" onclick="openLightbox('${finalImgUrl}')" title="Zoom captured frame" />
      <div class="telemetry-item-details">
        <div class="telemetry-item-time">
          <i class="fa-regular fa-clock" style="margin-right: 4px; color: var(--primary);"></i>${timeStr}
        </div>
        <div class="telemetry-item-badges">
          ${tagsHtml}
        </div>
      </div>
    `;

    // Append as first item in the reel deck
    if (telemetryDeck) {
      telemetryDeck.insertBefore(logCard, telemetryDeck.firstChild);
      telemetryDeck.scrollTop = 0; // scroll to top to see new entry
    }

  } catch (error) {
    console.error('Surveillance Capture Error:', error);
    alert('Compliance inference failed: ' + error.message);
  } finally {
    snapBtn.disabled = false;
    snapBtn.innerHTML = prevText;
  }
};