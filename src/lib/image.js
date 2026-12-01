// ─────────────────────────────────────────────────────────────────────────────
// Client-side image compression — downscales to a bounding box and re-encodes
// as WebP (PNG fallback) with iterative quality reduction. Standardizing on
// WebP/PNG end-to-end because the production server's GD cannot decode JPEG
// (verified: gd_info claims JPEG support but imagecreatefromstring fails on
// even a minimal JPEG — PNG and WebP decode correctly).
// ─────────────────────────────────────────────────────────────────────────────

export async function compressImage(file, { maxW = 1920, maxH = 1920, quality = 0.85, minQuality = 0.5, maxBytes = 2 * 1024 * 1024, forcePng = false } = {}) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error("Could not decode image"));
      i.src = url;
    });
    let width = img.naturalWidth || img.width;
    let height = img.naturalHeight || img.height;
    const scale = Math.min(1, maxW / width, maxH / height);
    width = Math.round(width * scale);
    height = Math.round(height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d").drawImage(img, 0, 0, width, height);

    let q = quality;
    let blob = forcePng
      ? await new Promise((r) => canvas.toBlob(r, "image/png"))
      : await new Promise((r) => canvas.toBlob(r, "image/webp", q));
    let type = forcePng ? "image/png" : "image/webp";
    if (!blob) {
      blob = await new Promise((r) => canvas.toBlob(r, "image/png"));
      type = "image/png";
    }
    // Size iteration only applies to WebP (PNG is already compact after downscale)
    while (blob && blob.size > maxBytes && q > minQuality && type === "image/webp") {
      q -= 0.15;
      const smaller = await new Promise((r) => canvas.toBlob(r, "image/webp", q));
      if (!smaller) break;
      blob = smaller;
    }
    if (!blob) throw new Error("Compression failed");
    const name = (file.name || "photo").replace(/\.[^.]+$/, "") + (type === "image/webp" ? ".webp" : ".png");
    return new File([blob], name, { type, lastModified: Date.now() });
  } finally {
    URL.revokeObjectURL(url);
  }
}
