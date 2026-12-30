import { useState, useRef, useEffect, useLayoutEffect, useCallback } from "react";
import StarRating from "./StarRating";
import TestimonialAvatar from "./TestimonialAvatar";

/* ─────────────────────────────────────────────────────────────────────────────
 * TestimonialsSection — public "What Our Students Say" block.
 * - Uniform card heights: flex column + justify-between, author pinned bottom
 * - Long reviews clamp to 5 lines with a "Read more" link (only when the text
 *   actually overflows, measured post-layout) that opens a full-review modal
 * - Desktop: balanced 2/3/4-column grid; mobile/tablet: swipeable snap
 *   carousel (1 card per view on mobile, 2 on tablet) with arrows + dots
 * ──────────────────────────────────────────────────────────────────────────── */

const CLAMP_CLASS = "line-clamp-5";

// Measures whether the clamped quote actually overflows (dynamic "Read more")
function useTextOverflow(quote) {
  const ref = useRef(null);
  const [clamped, setClamped] = useState(false);

  const measure = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    setClamped(el.scrollHeight > el.clientHeight + 1);
  }, []);

  useLayoutEffect(() => {
    measure();
    let cancelled = false;
    window.addEventListener("resize", measure);
    // Font swap after first paint can change wrapping — re-measure when ready
    document.fonts?.ready.then(() => { if (!cancelled) measure(); });
    return () => {
      window.removeEventListener("resize", measure);
      cancelled = true;
    };
  }, [measure, quote]);

  return [ref, clamped];
}

function TestimonialCard({ t, onReadMore }) {
  const [quoteRef, clamped] = useTextOverflow(t.quote);
  return (
    <div className="sol-card p-8 h-full flex flex-col justify-between gap-6 reveal">
      <div>
        <StarRating rating={t.rating} className="w-4 h-4" />
        <p
          ref={quoteRef}
          className={`mt-4 text-gray-500 dark:text-gray-400 text-sm leading-relaxed italic break-words ${CLAMP_CLASS}`}
        >
          &ldquo;{t.quote}&rdquo;
        </p>
        {clamped && (
          <button
            type="button"
            onClick={() => onReadMore(t)}
            className="mt-3 text-sm font-semibold text-[#2b7bb9] dark:text-[#7fb2dd] hover:underline cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
          >
            Read more
            <span className="material-symbols-outlined text-base">expand_more</span>
          </button>
        )}
      </div>
      <div className="flex items-center gap-3">
        <TestimonialAvatar name={t.student_name} src={t.photo_url} />
        <div>
          <p className="font-bold text-sm text-[#1a1a1a] dark:text-white">{t.student_name}</p>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            {t.university}, {t.country}
          </p>
        </div>
      </div>
    </div>
  );
}

function ReadMoreModal({ t, onClose }) {
  useEffect(() => {
    // Skip entirely when closed (component stays mounted rendering null):
    // re-locking a closed modal would restore a stale capture on cleanup and
    // freeze the page (the exact bug reported on the live site).
    if (!t) return undefined;
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    // Restore "" unconditionally — never a stale captured value. Stacked
    // locks (announcement pop-up + review modal) then always end unlocked
    // regardless of close order.
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [t, onClose]);

  if (!t) return null;

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-black/65 backdrop-blur-sm animate-fadeIn"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Review by ${t.student_name}`}
        className="relative bg-white dark:bg-[#0d1e30] border border-black/10 dark:border-white/10 rounded-2xl w-full max-w-lg max-h-[85vh] overflow-y-auto shadow-2xl animate-popIn"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          onClick={onClose}
          aria-label="Close review"
          className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/5 dark:bg-white/10 text-gray-600 dark:text-gray-300 hover:bg-black/10 dark:hover:bg-white/20 flex items-center justify-center transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[20px] leading-none">close</span>
        </button>

        <div className="p-8">
          <StarRating rating={t.rating} className="w-5 h-5" />
          <p className="mt-5 text-gray-600 dark:text-gray-300 text-[15px] leading-relaxed italic break-words">
            &ldquo;{t.quote}&rdquo;
          </p>
          <div className="mt-7 pt-6 border-t border-gray-200 dark:border-white/10 flex items-center gap-3">
            <TestimonialAvatar name={t.student_name} src={t.photo_url} />
            <div>
              <p className="font-bold text-sm text-[#1a1a1a] dark:text-white">{t.student_name}</p>
              <p className="text-sm text-gray-500 dark:text-gray-400">
                {t.university}, {t.country}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function TestimonialsSection({ testimonials, onGiveTestimonial }) {
  const [readMore, setReadMore] = useState(null);

  // Safety net: when the review modal closes, guarantee the body scroll lock
  // is released (protects against stacked-lock edge cases).
  useEffect(() => {
    if (!readMore) document.body.style.overflow = "";
  }, [readMore]);

  const count = testimonials.length;
  // Balanced columns: 2 reviews → 2 columns, 3 → 3, else 4 (desktop grid)
  const gridCols =
    count <= 1 ? "grid-cols-1"
    : count === 2 ? "sm:grid-cols-2"
    : count === 3 ? "sm:grid-cols-2 lg:grid-cols-3"
    : "sm:grid-cols-2 lg:grid-cols-4";

  // Carousel (mobile/tablet): snap per card; dots are windowed to max 8 with
  // scroll-progress mapping so very long carousels stay usable
  const trackRef = useRef(null);
  const [dotCount, setDotCount] = useState(1);
  const [activeDot, setActiveDot] = useState(0);

  const updateDots = useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector(":scope > *");
    const per = card ? card.offsetWidth + 24 : 320;
    const perView = Math.max(1, Math.round((el.clientWidth + 24) / per));
    const pages = Math.max(1, count - perView + 1);
    const D = Math.min(pages, 8);
    setDotCount(D);
    const maxScroll = el.scrollWidth - el.clientWidth;
    const progress = maxScroll > 0 ? el.scrollLeft / maxScroll : 0;
    setActiveDot(Math.min(D - 1, Math.round(progress * (D - 1))));
  }, [count]);

  useEffect(() => {
    updateDots();
    window.addEventListener("resize", updateDots);
    return () => window.removeEventListener("resize", updateDots);
  }, [updateDots, count]);

  const onTrackScroll = updateDots;
  const scrollByCard = (dir) => {
    const el = trackRef.current;
    if (!el) return;
    const card = el.querySelector(":scope > *");
    const stride = card ? card.offsetWidth + 24 : 320;
    el.scrollBy({ left: dir * stride, behavior: "smooth" });
  };

  return (
    <section className="py-24 bg-[#f2f2f2] dark:bg-[#0a1626]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="text-center max-w-3xl mx-auto mb-14 reveal">
          <h2 className="sol-eyebrow text-sm mb-3">Success Stories</h2>
          <h3 className="text-3xl sm:text-4xl font-semibold text-[#1a1a1a] dark:text-white">
            What Our Students Say
          </h3>
          <hr className="sol-separator" />
          <button
            type="button"
            onClick={onGiveTestimonial}
            className="sol-btn mt-8 text-sm"
          >
            <span className="material-symbols-outlined text-lg">rate_review</span>
            Give Testimonial
          </button>
        </div>

        {count === 0 ? (
          <div className="text-center py-16 text-gray-500 dark:text-[#94a3b8]">
            <span className="material-symbols-outlined text-5xl mb-4 block opacity-40">rate_review</span>
            <p className="text-lg font-medium">No student reviews yet.</p>
            <p className="text-sm mt-1">Be the first to share your experience!</p>
          </div>
        ) : (
          <>
            {/* Desktop (lg+): balanced uniform-height grid */}
            <div className={`hidden lg:grid gap-6 items-stretch ${gridCols}`}>
              {testimonials.map((t) => (
                <TestimonialCard key={t.id} t={t} onReadMore={setReadMore} />
              ))}
            </div>

            {/* Mobile & tablet (<lg): swipeable snap carousel — 1 card per view
                on mobile, 2 on tablet (sm) — with dots (+ arrows on tablet) */}
            <div className="lg:hidden">
              <div
                ref={trackRef}
                onScroll={onTrackScroll}
                className="flex gap-6 overflow-x-auto snap-x snap-mandatory pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                aria-label="Student testimonials carousel"
              >
                {testimonials.map((t) => (
                  <div
                    key={t.id}
                    className="snap-center shrink-0 w-[85%] sm:w-[calc(50%-12px)] flex"
                  >
                    <TestimonialCard t={t} onReadMore={setReadMore} />
                  </div>
                ))}
              </div>
              {count > 1 && (
                <div className="flex items-center justify-center gap-3 mt-6">
                  <button
                    type="button"
                    onClick={() => scrollByCard(-1)}
                    aria-label="Previous testimonials"
                    className="hidden sm:flex w-10 h-10 rounded-full border border-gray-300 dark:border-white/20 text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-white/10 items-center justify-center transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined">chevron_left</span>
                  </button>
                  <div className="flex items-center gap-2" aria-label="Carousel position">
                    {Array.from({ length: dotCount }).map((_, i) => (
                      <span
                        key={i}
                        className={`h-2 rounded-full transition-all duration-300 ${
                          i === activeDot ? "w-6 bg-[#204276] dark:bg-[#7fb2dd]" : "w-2 bg-gray-300 dark:bg-white/20"
                        }`}
                        aria-hidden="true"
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => scrollByCard(1)}
                    aria-label="Next testimonials"
                    className="hidden sm:flex w-10 h-10 rounded-full border border-gray-300 dark:border-white/20 text-gray-600 dark:text-gray-300 hover:bg-white dark:hover:bg-white/10 items-center justify-center transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined">chevron_right</span>
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {readMore && <ReadMoreModal t={readMore} onClose={() => setReadMore(null)} />}
    </section>
  );
}
