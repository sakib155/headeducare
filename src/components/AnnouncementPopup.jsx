import { useState, useEffect, useRef } from "react";
import { api } from "../lib/apiClient";

// ─────────────────────────────────────────────────────────────────────────────
// Announcement Pop-Up (visitor-facing)
// Fetches the currently active banner from /api/popup.php and shows it ONCE
// per browser session (sessionStorage). Closes via the ✕ button, the dark
// backdrop, or the Esc key. Banner clicks open the admin-configured redirect
// URL in a new tab.
// ─────────────────────────────────────────────────────────────────────────────

const SHOW_DELAY_MS = 900;

export default function AnnouncementPopup() {
  const [banner, setBanner] = useState(null);
  const [ready, setReady] = useState(false); // banner image fully preloaded
  const [dims, setDims] = useState(null); // natural image ratio for the frame
  const [open, setOpen] = useState(false);
  const closeRef = useRef(null);

  // Fetch once per page load; session gate decides whether to actually show.
  // NEVER run during prerendering: the static snapshot must not bake the open
  // modal or the body scroll-lock into the generated HTML (doing so caused a
  // double-flash on load + a permanently frozen page after close).
  useEffect(() => {
    if (window.__HEAD_EDUCARE_PRERENDER__) return undefined;
    // Defensive: stale prerendered HTML may carry a baked-in body scroll-lock
    // (the old bug). React wipes the baked modal from #root on mount but can't
    // touch <body> attributes — clear the leftover lock so the page never
    // starts frozen.
    if (!document.querySelector('[aria-label="Announcement"]')) {
      document.body.style.overflow = "";
    }
    let cancelled = false;
    api.fetchActivePopup().then((data) => {
      if (cancelled || !data?.id || !data.image_path) return;
      const seenKey = `he_popup_seen_${data.id}`;
      try {
        if (sessionStorage.getItem(seenKey)) return;
      } catch { /* private-mode storage errors → still show, just won't persist */ }
      setBanner(data);
    });
    return () => { cancelled = true; };
  }, []);

  // Preload the banner image: the modal mounts only after the image has fully
  // downloaded and decoded, so the ✕ button / frame can never flash before the
  // picture is visible. Records the natural ratio to lock the frame shape.
  useEffect(() => {
    if (!banner) return undefined;
    let cancelled = false;
    const img = new Image();
    img.onload = () => {
      if (cancelled) return;
      setDims({ w: img.naturalWidth || 1, h: img.naturalHeight || 1 });
      setReady(true);
    };
    img.onerror = () => { if (!cancelled) setReady(true); }; // still show; <img> retries
    img.src = banner.image_path;
    return () => { cancelled = true; };
  }, [banner]);

  // Open once: session gate passed (banner set) + image ready + show delay
  useEffect(() => {
    if (!banner || !ready) return undefined;
    const timer = setTimeout(() => setOpen(true), SHOW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [banner, ready]);

  const close = () => {
    setOpen(false);
    // Synchronous un-stick: guarantee the scroll lock is released even if a
    // stale-cached page or odd effect ordering would leave it behind
    document.body.style.overflow = "";
    if (banner?.id) {
      try { sessionStorage.setItem(`he_popup_seen_${banner.id}`, "1"); } catch { /* incognito */ }
    }
  };

  // Esc key closes while open
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  // Lock body scroll + move focus to the close button while open.
  // Cleanup always fully restores body overflow ("") — the public page never
  // carries a persistent lock, so a stale baked style can't survive a close.
  useEffect(() => {
    if (!open) return undefined;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  if (!open || !banner || !ready) return null;

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 sm:p-6 bg-black/45 animate-modalFadeIn"
      onClick={close}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Announcement"
        className="relative w-[90%] max-w-[400px] sm:w-[520px] sm:max-w-[550px] max-h-[85vh] animate-modalIn"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close button — pushed outward so it clears the banner's top-right
            corner text; on mobile the smaller offset keeps it inside the
            viewport margins and fully tappable */}
        <button
          ref={closeRef}
          onClick={(e) => { e.preventDefault(); e.stopPropagation(); close(); }}
          aria-label="Close announcement"
          className="absolute -top-3.5 -right-3.5 sm:-top-4 sm:-right-4 z-10 w-10 h-10 rounded-full bg-white text-slate-900 shadow-lg ring-1 ring-black/10 flex items-center justify-center hover:bg-slate-100 active:scale-95 transition-all cursor-pointer"
        >
          <span className="material-symbols-outlined text-[22px] leading-none">close</span>
        </button>

        {/* Banner: frame locked to the preloaded image's natural ratio (square
            for 1:1 banners), so the box never collapses into a thin strip.
            Click-through when a redirect URL is configured; always rendered
            undistorted (object-contain) inside a crisp frame. */}
        <div
          className="aspect-square rounded-xl overflow-hidden ring-1 ring-white/25 shadow-2xl bg-white"
          style={dims && dims.w !== dims.h ? { aspectRatio: `${dims.w} / ${dims.h}` } : undefined}
        >
          {banner.redirect_url ? (
            <a
              href={banner.redirect_url}
              target="_blank"
              rel="noopener noreferrer"
              className="block h-full w-full"
              aria-label="Open announcement"
            >
              <img
                src={banner.image_path}
                alt="Announcement banner"
                className="block h-full w-full object-contain"
                draggable={false}
              />
            </a>
          ) : (
            <img
              src={banner.image_path}
              alt="Announcement banner"
              className="block h-full w-full object-contain"
              draggable={false}
            />
          )}
        </div>
      </div>
    </div>
  );
}
