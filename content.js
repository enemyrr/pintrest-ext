// Content script for Pinterest Board Image Downloader
// Injected into Pinterest pages to extract pin image URLs

function extractImages() {
  const seen = new Set();
  const results = [];

  const pinElements = document.querySelectorAll('div[data-test-id="pin"]');

  pinElements.forEach((pinEl) => {
    const img = pinEl.querySelector("img");
    if (!img) return; // Skip video pins or pins without images

    let originalUrl = null;
    let thumbUrl = img.src || null;

    // Strategy 1: Parse srcset for the highest resolution (4x / originals)
    if (img.srcset) {
      const srcsetEntries = img.srcset.split(",").map((s) => s.trim());
      for (const entry of srcsetEntries) {
        const [url, descriptor] = entry.split(/\s+/);
        if (descriptor === "4x" || url.includes("/originals/")) {
          originalUrl = url;
          break;
        }
      }
      // If no 4x found, take the highest descriptor available
      if (!originalUrl && srcsetEntries.length > 0) {
        const last = srcsetEntries[srcsetEntries.length - 1];
        originalUrl = last.split(/\s+/)[0];
      }
    }

    // Strategy 2: Rewrite src URL to use /originals/
    if (!originalUrl && img.src) {
      originalUrl = img.src.replace(
        /\/(236x|474x|736x)\//,
        "/originals/"
      );
    }

    if (!originalUrl) return;

    // Deduplicate by URL
    if (seen.has(originalUrl)) return;
    seen.add(originalUrl);

    // Extract a pin ID from the closest link or generate from URL
    let pinId = null;
    const link = pinEl.querySelector("a[href*='/pin/']");
    if (link) {
      const match = link.href.match(/\/pin\/(\d+)/);
      if (match) pinId = match[1];
    }
    if (!pinId) {
      // Derive an ID from the URL hash
      pinId = originalUrl.split("/").pop().split(".")[0];
    }

    results.push({
      pinId,
      url: originalUrl,
      thumbUrl: thumbUrl || originalUrl,
    });
  });

  return results;
}

// Listen for messages from the popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "extractImages") {
    const images = extractImages();
    sendResponse({ images });
  }
  return true; // Keep the message channel open for async response
});
