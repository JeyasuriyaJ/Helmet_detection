// Safeguard AI Media Upload and Inference Controller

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

// ------------------------------
// DRAG AND DROP SETUP UTILITIES
// ------------------------------
function setupDropzone(dropzoneId, inputId, previewId, detailsId, infoId, contentId, callback) {
  const dropzone = document.getElementById(dropzoneId);
  const input = document.getElementById(inputId);
  const preview = document.getElementById(previewId);
  const details = document.getElementById(detailsId);
  const info = document.getElementById(infoId);
  const content = document.getElementById(contentId);
  
  if (!dropzone || !input) return;

  // Click to browse trigger
  dropzone.addEventListener('click', (e) => {
    if (e.target !== input && !e.target.closest('img') && !e.target.closest('video')) {
      input.click();
    }
  });

  // Drag over states
  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('dragover');
  });

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const file = e.dataTransfer.files[0];
      input.files = e.dataTransfer.files; // assign to input
      handleSelectedFile(file, preview, details, info, content, callback);
    }
  });

  // Classic file selection input trigger
  input.addEventListener('change', (e) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      handleSelectedFile(file, preview, details, info, content, callback);
    }
  });
}

// Common file preview display orchestrator
function handleSelectedFile(file, preview, details, info, content, callback) {
  if (!file) return;

  // Set visual preview source
  preview.src = URL.createObjectURL(file);
  preview.style.display = "block";
  if (content) content.style.display = "none";
  
  if (preview.tagName.toLowerCase() === 'video') {
    preview.load();
  }

  // Format meta descriptions
  const sizeMb = (file.size / (1024 * 1024)).toFixed(2);
  info.textContent = `${file.name} (${sizeMb} MB)`;
  
  if (details) details.style.display = "block";
  
  // Custom page callback hooks
  if (callback) callback(file);
}

// ------------------------------
// 1. IMAGE UPLOAD & COMPLIANCE INFERENCE
// ------------------------------
let imageFile = null;

setupDropzone(
  'imageDropzone', 
  'imageInput', 
  'imagePreview', 
  'imageDetailsPanel', 
  'imageInfo', 
  'imageDropzoneContent',
  (file) => {
    imageFile = file;
    // Hide previous results if choosing a new file
    document.getElementById('imageResultsPanel').style.display = 'none';
    document.getElementById('imageProgressWrapper').style.display = 'none';
    document.getElementById('imageInferenceDetails').innerHTML = '';
    document.getElementById('annotatedImageContainer').style.display = 'none';
    document.getElementById('annotatedImage').src = '';
  }
);

document.getElementById("uploadImageBtn").onclick = async () => {
  if (!imageFile) return alert("Please drag or select an image file first.");
  
  const uploadBtn = document.getElementById("uploadImageBtn");
  const progressWrapper = document.getElementById("imageProgressWrapper");
  const progressBar = document.getElementById("imageProgress");
  const progressText = document.getElementById("imageProgressText");
  const resultsPanel = document.getElementById("imageResultsPanel");
  const resultsList = document.getElementById("imageResults");
  const detailsContainer = document.getElementById("imageInferenceDetails");
  
  const formData = new FormData();
  formData.append("image", imageFile);
  
  const csrfToken = getCSRFToken();
  if (csrfToken) {
    formData.append('csrfmiddlewaretoken', csrfToken);
  }

  // Lock trigger actions
  uploadBtn.disabled = true;
  uploadBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Processing frame...`;
  
  progressWrapper.style.display = "block";
  progressBar.style.width = "0%";
  progressText.textContent = "0%";
  
  resultsPanel.style.display = "none";
  detailsContainer.innerHTML = "";

  try {
    // Simulate upload and inference progress increments
    let progress = 0;
    const progressInterval = setInterval(() => {
      progress += Math.floor(Math.random() * 15) + 5;
      if (progress > 90) progress = 90;
      progressBar.style.width = progress + "%";
      progressText.textContent = progress + "%";
    }, 250);

    const response = await fetch("/api/detect-image/", {
      method: "POST",
      body: formData,
      headers: {
        'X-CSRFToken': csrfToken || ''
      }
    });

    clearInterval(progressInterval);
    
    if (!response.ok) throw new Error('AI compliance server error.');
    
    const data = await response.json();
    
    progressBar.style.width = "100%";
    progressText.textContent = "100%";
    
    setTimeout(() => {
      progressWrapper.style.display = "none";
      resultsPanel.style.display = "block";
      
      // Inject AI-annotated frame
      if (data.image_url) {
        const annotatedImg = document.getElementById("annotatedImage");
        const annotatedContainer = document.getElementById("annotatedImageContainer");
        annotatedImg.src = data.image_url;
        annotatedContainer.style.display = "block";
      }
      
      // Inject classification metrics
      resultsList.innerHTML = "";
      
      // Add summary flags
      const summaryLi = document.createElement("li");
      if (data.has_violation) {
        summaryLi.className = "violation-flag";
        summaryLi.innerHTML = `<span>Compliance Status</span><strong><i class="fa-solid fa-circle-exclamation"></i> VIOLATION</strong>`;
      } else {
        summaryLi.className = "compliant-flag";
        summaryLi.innerHTML = `<span>Compliance Status</span><strong><i class="fa-solid fa-circle-check"></i> ALL SECURE</strong>`;
      }
      resultsList.appendChild(summaryLi);
      
      const workersLi = document.createElement("li");
      workersLi.innerHTML = `<span>Total Workers</span><strong>${data.num_persons || 0} Detected</strong>`;
      resultsList.appendChild(workersLi);
      
      const helmetLi = document.createElement("li");
      helmetLi.innerHTML = `<span>With Helmet</span><strong style="color: var(--success);">${data.num_helmet || 0} Safe</strong>`;
      resultsList.appendChild(helmetLi);
      
      const noHelmetLi = document.createElement("li");
      noHelmetLi.innerHTML = `<span>No Helmet</span><strong style="color: ${data.num_no_helmet > 0 ? 'var(--danger)' : 'var(--text-muted)'}">${data.num_no_helmet || 0} Alerts</strong>`;
      resultsList.appendChild(noHelmetLi);
      
      // Classic detections listings below summary
      if (data.detections && data.detections.length > 0) {
        const coordsHtml = data.detections.map(d => {
          const confidence = Math.round((d.confidence || d.score || 0) * 100);
          const badgeClass = d.label === 'helmet' ? 'success' : (d.label === 'person' ? 'primary' : 'danger');
          const icon = d.label === 'helmet' ? 'fa-shield-halved' : (d.label === 'person' ? 'fa-user' : 'fa-triangle-exclamation');
          return `
            <div style="display:flex; justify-content:space-between; align-items:center; background:rgba(255,255,255,0.02); border:1px solid var(--border-color); padding:8px 12px; border-radius:var(--radius-sm); margin-top:8px; font-size:12px;">
              <span style="font-weight:700; color:var(--text-primary); display:flex; align-items:center; gap:6px;">
                <i class="fa-solid ${icon}" style="color: var(--${badgeClass});"></i> ${d.label.toUpperCase()}
              </span>
              <span class="badge ${badgeClass}" style="font-size:10px;">${confidence}% Confidence</span>
            </div>`;
        }).join('');
        
        detailsContainer.innerHTML = `
          <div style="font-size: 11px; font-weight:700; text-transform:uppercase; color:var(--text-muted); margin-top:16px; margin-bottom:8px; letter-spacing:0.5px;">Inference Details</div>
          <div id="imageDetailDetections">${coordsHtml}</div>
        `;
      }
      
    }, 400);

  } catch (error) {
    console.error('Image Detection Error:', error);
    progressBar.style.backgroundColor = "var(--danger)";
    progressText.textContent = "Error";
    resultsPanel.style.display = "block";
    resultsList.innerHTML = `<li class="violation-flag"><span>Error</span><strong>${error.message}</strong></li>`;
  } finally {
    uploadBtn.disabled = false;
    uploadBtn.innerHTML = `<i class="fa-solid fa-magnifying-glass"></i> Analyze Compliance`;
  }
};

// ------------------------------
// 2. VIDEO UPLOAD & BATCH RENDERING
// ------------------------------
setupDropzone(
  'videoDropzone', 
  'videoInput', 
  'videoPreview', 
  'videoDetailsPanel', 
  'videoInfo', 
  'videoDropzoneContent',
  (file) => {
    videoFile = file;
    // Hide previous results if choosing a new file
    document.getElementById('videoResultsPanel').style.display = 'none';
    document.getElementById('videoProgressWrapper').style.display = 'none';
    document.getElementById('videoDownloadTrigger').innerHTML = '';
    document.getElementById('annotatedVideoContainer').style.display = 'none';
    document.getElementById('annotatedVideo').src = '';
  }
);

document.getElementById("uploadVideoBtn").onclick = async () => {
  if (!videoFile) return alert("Please drag or select a video file first.");
  
  const uploadBtn = document.getElementById("uploadVideoBtn");
  const progressWrapper = document.getElementById("videoProgressWrapper");
  const progressBar = document.getElementById("videoProgress");
  const progressText = document.getElementById("videoProgressText");
  const progressLabel = document.getElementById("videoProgressLabel");
  const resultsPanel = document.getElementById("videoResultsPanel");
  const resultsList = document.getElementById("videoResults");
  const dlContainer = document.getElementById("videoDownloadTrigger");
  
  const formData = new FormData();
  formData.append("video", videoFile);
  
  const csrfToken = getCSRFToken();
  if (csrfToken) {
    formData.append('csrfmiddlewaretoken', csrfToken);
  }

  // Lock buttons
  uploadBtn.disabled = true;
  uploadBtn.innerHTML = `<i class="fa-solid fa-spinner fa-spin"></i> Processing streams...`;
  
  progressWrapper.style.display = "block";
  progressBar.style.width = "0%";
  progressText.textContent = "0%";
  progressLabel.textContent = "Uploading video payload to Safeguard server...";
  
  resultsPanel.style.display = "none";
  dlContainer.innerHTML = "";

  try {
    // Simulate multi-phase progress intervals since video inference is resource heavy
    let progress = 0;
    const progressInterval = setInterval(() => {
      progress += Math.floor(Math.random() * 6) + 2;
      
      if (progress < 30) {
        progressLabel.textContent = "Uploading video payload to Safeguard server...";
      } else if (progress < 70) {
        progressLabel.textContent = "Analyzing compliance frame-by-frame using YOLOv8...";
      } else {
        progressLabel.textContent = "Annotating video files and packaging mp4 wrapper...";
      }
      
      if (progress > 94) progress = 94;
      progressBar.style.width = progress + "%";
      progressText.textContent = progress + "%";
    }, 400);

    const response = await fetch("/api/detect-video/", {
      method: "POST",
      body: formData,
      headers: {
        'X-CSRFToken': csrfToken || ''
      }
    });

    clearInterval(progressInterval);
    
    if (!response.ok) throw new Error('Video compliance engine error.');
    
    const data = await response.json();
    
    progressBar.style.width = "100%";
    progressText.textContent = "100%";
    progressLabel.textContent = "Video fully processed!";
    
    setTimeout(() => {
      progressWrapper.style.display = "none";
      resultsPanel.style.display = "block";
      
      // Inject AI-annotated video file
      if (data.video_url) {
        const annotatedVideo = document.getElementById("annotatedVideo");
        const annotatedContainer = document.getElementById("annotatedVideoContainer");
        annotatedVideo.src = data.video_url;
        annotatedContainer.style.display = "block";
        annotatedVideo.load();
      }
      
      // Inject details
      resultsList.innerHTML = "";
      
      // Status Summary
      const summaryLi = document.createElement("li");
      if (data.violation_logged) {
        summaryLi.className = "violation-flag";
        summaryLi.innerHTML = `<span>Compliance Status</span><strong><i class="fa-solid fa-circle-exclamation"></i> VIOLATION DETECTED</strong>`;
      } else {
        summaryLi.className = "compliant-flag";
        summaryLi.innerHTML = `<span>Compliance Status</span><strong><i class="fa-solid fa-circle-check"></i> ALL SECURE</strong>`;
      }
      resultsList.appendChild(summaryLi);

      if (data.stats) {
        const stats = data.stats;
        
        const workersLi = document.createElement("li");
        workersLi.innerHTML = `<span>Total Workers Checked</span><strong>${stats.total_person || 0} Logs</strong>`;
        resultsList.appendChild(workersLi);
        
        const helmetLi = document.createElement("li");
        helmetLi.innerHTML = `<span>Helmet Detections</span><strong style="color: var(--success);">${stats.helmet || 0} Safe</strong>`;
        resultsList.appendChild(helmetLi);
        
        const noHelmetLi = document.createElement("li");
        noHelmetLi.innerHTML = `<span>Violation Alerts</span><strong style="color: ${stats.no_helmet > 0 ? 'var(--danger)' : 'var(--text-muted)'}">${stats.no_helmet || 0} Alerts</strong>`;
        resultsList.appendChild(noHelmetLi);
      }
      
      // Inject download capability link
      if (data.download_url) {
        dlContainer.innerHTML = `
          <a href="${data.download_url}" download class="btn ghost" style="width: 100%; display: flex; align-items:center; justify-content:center; gap:8px;">
            <i class="fa-solid fa-cloud-arrow-down"></i> Download Annotated Video File
          </a>`;
      }
      
    }, 400);

  } catch (error) {
    console.error('Video Detection Error:', error);
    progressBar.style.backgroundColor = "var(--danger)";
    progressText.textContent = "Error";
    resultsPanel.style.display = "block";
    resultsList.innerHTML = `<li class="violation-flag"><span>Error</span><strong>${error.message}</strong></li>`;
  } finally {
    uploadBtn.disabled = false;
    uploadBtn.innerHTML = `<i class="fa-solid fa-film"></i> Annotate Video Streams`;
  }
};

// ------------------------------
// RESET OPERATIONS (UPLOAD ANOTHER CAPABILITY)
// ------------------------------
document.getElementById("resetImageBtn").onclick = () => {
  imageFile = null;
  document.getElementById("imageInput").value = "";
  
  // Reset preview and dropzone states
  document.getElementById("imagePreview").style.display = "none";
  document.getElementById("imagePreview").src = "";
  document.getElementById("imageDropzoneContent").style.display = "flex";
  
  // Hide details and result sections
  document.getElementById("imageDetailsPanel").style.display = "none";
  document.getElementById("imageResultsPanel").style.display = "none";
  document.getElementById("imageProgressWrapper").style.display = "none";
  document.getElementById("imageInferenceDetails").innerHTML = "";
  document.getElementById("annotatedImageContainer").style.display = "none";
  document.getElementById("annotatedImage").src = "";
  
  // Remove details detections if present
  const detailedDetections = document.getElementById("imageDetailDetections");
  if (detailedDetections) detailedDetections.remove();
};

document.getElementById("resetVideoBtn").onclick = () => {
  videoFile = null;
  document.getElementById("videoInput").value = "";
  
  // Reset preview and dropzone states
  const videoPreview = document.getElementById("videoPreview");
  videoPreview.style.display = "none";
  videoPreview.src = "";
  document.getElementById("videoDropzoneContent").style.display = "flex";
  
  // Hide details and result sections
  document.getElementById("videoDetailsPanel").style.display = "none";
  document.getElementById("videoResultsPanel").style.display = "none";
  document.getElementById("videoProgressWrapper").style.display = "none";
  document.getElementById("videoDownloadTrigger").innerHTML = "";
  document.getElementById("annotatedVideoContainer").style.display = "none";
  document.getElementById("annotatedVideo").src = "";
};