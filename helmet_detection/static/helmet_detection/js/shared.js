const API_BASE = "";


// Get CSRF token from Django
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

async function detectImage(file){
  const fd = new FormData();
  fd.append("image", file);
  
  const csrfToken = getCSRFToken();
  if (csrfToken) {
    fd.append('csrfmiddlewaretoken', csrfToken);
  }

  const res = await fetch(`${API_BASE}/api/detect-image/`, {
    method: "POST",
    body: fd,
    headers: {
      'X-CSRFToken': csrfToken || ''
    }
  });

  if(!res.ok) throw new Error("Detection failed");
  return res.json();
}

function drawBoxes(img, canvas, boxes){
  const ctx = canvas.getContext("2d");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;

  ctx.lineWidth = 3;

  boxes.forEach((b,i)=>{
    if (!b.bbox || b.bbox.length < 4) return;
    const x = b.bbox[0];
    const y = b.bbox[1];
    const w = b.bbox[2] - b.bbox[0];
    const h = b.bbox[3] - b.bbox[1];

    ctx.strokeStyle = ["red","yellow","green","blue"][i % 4];
    ctx.strokeRect(x,y,w,h);

    ctx.fillStyle = "rgba(0,0,0,0.6)";
    const label = `${b.label} (${Math.round(b.score*100)}%)`;
    ctx.fillRect(x, y-20, ctx.measureText(label).width+10, 20);
    ctx.fillStyle="#fff";
    ctx.fillText(label, x+4, y-6);
  });
}

function clearCanvas(canvas){
  const ctx = canvas.getContext("2d");
  ctx.clearRect(0,0,canvas.width,canvas.height);
}