// Popup logic for Pinterest Board Image Downloader

let allImages = [];

const grid = document.getElementById("grid");
const imageCount = document.getElementById("imageCount");
const controls = document.getElementById("controls");
const selectAll = document.getElementById("selectAll");
const downloadBtn = document.getElementById("downloadBtn");
const zipBtn = document.getElementById("zipBtn");
const rescanBtn = document.getElementById("rescanBtn");
const errorMsg = document.getElementById("errorMsg");
const scrollHint = document.getElementById("scrollHint");
const progressContainer = document.getElementById("progressContainer");
const progressFill = document.getElementById("progressFill");
const progressText = document.getElementById("progressText");

function showError(msg) {
  errorMsg.innerHTML = msg;
  errorMsg.hidden = false;
  controls.hidden = true;
  grid.innerHTML = "";
  scrollHint.hidden = true;
}

function getSelectedCount() {
  return document.querySelectorAll('.grid-item input[type="checkbox"]:checked').length;
}

function updateDownloadButton() {
  const count = getSelectedCount();
  downloadBtn.textContent = `Download (${count})`;
  downloadBtn.disabled = count === 0;
  zipBtn.textContent = `ZIP (${count})`;
  zipBtn.disabled = count === 0;
}

function getSelectedImages() {
  const checkboxes = document.querySelectorAll('.grid-item input[type="checkbox"]:checked');
  return Array.from(checkboxes).map((cb) => {
    const idx = parseInt(cb.closest(".grid-item").dataset.index);
    return allImages[idx];
  });
}

function getFilename(img) {
  const ext = img.url.match(/\.(jpe?g|png|gif|webp)/i)?.[1] || "jpg";
  const hash = img.url.split("/").pop().split(".")[0].slice(0, 12);
  return `pin-${img.pinId}-${hash}.${ext}`;
}

function renderGrid(images) {
  allImages = images;
  grid.innerHTML = "";

  if (images.length === 0) {
    showError("No pin images found on this page. Make sure you're on a Pinterest board.");
    return;
  }

  errorMsg.hidden = true;
  controls.hidden = false;
  scrollHint.hidden = false;
  imageCount.textContent = `${images.length} image${images.length !== 1 ? "s" : ""}`;
  selectAll.checked = true;

  images.forEach((img, i) => {
    const item = document.createElement("div");
    item.className = "grid-item";
    item.dataset.index = i;

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = true;
    checkbox.addEventListener("change", () => {
      item.classList.toggle("deselected", !checkbox.checked);
      updateSelectAllState();
      updateDownloadButton();
    });

    const overlay = document.createElement("div");
    overlay.className = "checkbox-overlay";
    overlay.appendChild(checkbox);

    const thumb = document.createElement("img");
    thumb.src = img.thumbUrl;
    thumb.alt = `Pin ${img.pinId}`;
    thumb.loading = "lazy";

    item.addEventListener("click", (e) => {
      if (e.target === checkbox) return;
      checkbox.checked = !checkbox.checked;
      item.classList.toggle("deselected", !checkbox.checked);
      updateSelectAllState();
      updateDownloadButton();
    });

    item.appendChild(overlay);
    item.appendChild(thumb);
    grid.appendChild(item);
  });

  updateDownloadButton();
}

function updateSelectAllState() {
  const checkboxes = document.querySelectorAll('.grid-item input[type="checkbox"]');
  const allChecked = Array.from(checkboxes).every((cb) => cb.checked);
  const noneChecked = Array.from(checkboxes).every((cb) => !cb.checked);
  selectAll.checked = allChecked;
  selectAll.indeterminate = !allChecked && !noneChecked;
}

selectAll.addEventListener("change", () => {
  const checked = selectAll.checked;
  document.querySelectorAll('.grid-item input[type="checkbox"]').forEach((cb) => {
    cb.checked = checked;
    cb.closest(".grid-item").classList.toggle("deselected", !checked);
  });
  updateDownloadButton();
});

function extractFromTab() {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    if (!tab) {
      showError("No active tab found.");
      return;
    }

    if (!tab.url || !tab.url.includes("pinterest")) {
      showError("This doesn't look like a Pinterest page.<br>Navigate to a Pinterest board and try again.");
      return;
    }

    chrome.tabs.sendMessage(tab.id, { action: "extractImages" }, (response) => {
      if (chrome.runtime.lastError) {
        showError(
          "Could not connect to the page.<br>Try <strong>refreshing the Pinterest page</strong> and reopening this popup."
        );
        return;
      }

      if (response && response.images) {
        renderGrid(response.images);
      } else {
        showError("No images returned. Try refreshing the page.");
      }
    });
  });
}

rescanBtn.addEventListener("click", () => {
  rescanBtn.disabled = true;
  rescanBtn.textContent = "Scanning...";
  setTimeout(() => {
    extractFromTab();
    rescanBtn.disabled = false;
    rescanBtn.textContent = "Re-scan";
  }, 300);
});

function setButtonsDisabled(disabled) {
  downloadBtn.disabled = disabled;
  zipBtn.disabled = disabled;
  rescanBtn.disabled = disabled;
}

function showProgress(completed, total) {
  progressContainer.hidden = false;
  const pct = Math.round((completed / total) * 100);
  progressFill.style.width = `${pct}%`;
  progressText.textContent = `${completed} / ${total}`;
}

downloadBtn.addEventListener("click", async () => {
  const selected = getSelectedImages();
  if (selected.length === 0) return;

  setButtonsDisabled(true);
  const total = selected.length;
  let completed = 0;
  showProgress(0, total);

  for (const img of selected) {
    const filename = `pinterest/${getFilename(img)}`;
    try {
      chrome.downloads.download({
        url: img.url,
        filename: filename,
        conflictAction: "uniquify",
      });
    } catch (e) {
      console.error("Download failed for", img.url, e);
    }

    completed++;
    showProgress(completed, total);

    if (completed < total) {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }

  setButtonsDisabled(false);
  downloadBtn.textContent = "Done!";
  setTimeout(() => updateDownloadButton(), 2000);
});

zipBtn.addEventListener("click", async () => {
  const selected = getSelectedImages();
  if (selected.length === 0) return;

  setButtonsDisabled(true);
  const total = selected.length;
  let completed = 0;
  showProgress(0, total);
  zipBtn.textContent = "Building ZIP...";

  const zip = new ZipBuilder();

  for (const img of selected) {
    try {
      const response = await fetch(img.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = await response.arrayBuffer();
      zip.addFile(getFilename(img), new Uint8Array(buffer));
    } catch (e) {
      console.error("Failed to fetch", img.url, e);
    }

    completed++;
    showProgress(completed, total);
  }

  const zipData = zip.build();
  const blob = new Blob([zipData], { type: "application/zip" });
  const url = URL.createObjectURL(blob);

  chrome.downloads.download({
    url: url,
    filename: "pinterest/pinterest-images.zip",
    conflictAction: "uniquify",
  }, () => {
    // Revoke after a short delay to ensure download starts
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  });

  setButtonsDisabled(false);
  zipBtn.textContent = "Done!";
  setTimeout(() => updateDownloadButton(), 2000);
});

// Initial extraction on popup open
extractFromTab();
