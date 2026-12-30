import { useState, useEffect, useRef } from "react";
import { api } from "../../lib/apiClient";
import { Megaphone, Loader2, ImageUp, CalendarClock } from "lucide-react";

// ── Client-side image rules (the server re-validates everything) ────────────
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_MB = 2;
const RECOMMENDED = 1080;

// Read image dimensions without uploading (same trick as Admin.jsx)
function getImageDimensions(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read image dimensions"));
    };
    img.src = url;
  });
}

const emptyForm = {
  id: 0,
  title: "",
  redirect_url: "",
  is_active: true,
  start_at: "",
  end_at: "",
  image_path: "",
};

// "Live now" = active toggle on AND inside the validity window
function isLiveNow(item) {
  if (!item.is_active) return false;
  const now = new Date();
  if (item.start_at && new Date(item.start_at.replace(" ", "T")) > now) return false;
  if (item.end_at && new Date(item.end_at.replace(" ", "T")) < now) return false;
  return true;
}

export default function PopupAnnouncement({ showToast, confirmAction, isSuperAdmin }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [imageFile, setImageFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState(null);
  const [imgError, setImgError] = useState("");
  const [imgWarning, setImgWarning] = useState("");
  const [saving, setSaving] = useState(false);
  const [togglingId, setTogglingId] = useState(null);
  const fileRef = useRef(null);

  useEffect(() => () => { if (previewUrl) URL.revokeObjectURL(previewUrl); }, [previewUrl]);

  const loadItems = async () => {
    setLoading(true);
    try {
      const list = await api.fetchPopups();
      setItems(Array.isArray(list) ? list : []);
    } catch (err) {
      showToast("error", "Failed to load pop-ups: " + err.message);
      setItems([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { loadItems(); }, []);

  const openCreate = () => {
    setForm(emptyForm);
    setImageFile(null);
    setPreviewUrl(null);
    setImgError("");
    setImgWarning("");
    setModalOpen(true);
  };

  const openEdit = (item) => {
    setForm({
      id: item.id,
      title: item.title || "",
      redirect_url: item.redirect_url || "",
      is_active: !!item.is_active,
      // DATETIME → date input value (YYYY-MM-DD)
      start_at: (item.start_at || "").slice(0, 10),
      end_at: (item.end_at || "").slice(0, 10),
      image_path: item.image_path || "",
    });
    setImageFile(null);
    setPreviewUrl(null);
    setImgError("");
    setImgWarning("");
    setModalOpen(true);
  };

  // ── Image selection: validate type/size on the client, preview instantly ──
  const handleImage = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setImgError("");
    setImgWarning("");

    if (!ALLOWED_TYPES.includes(file.type)) {
      setImgError(`Unsupported file type (${file.type || "unknown"}). Allowed: PNG, JPG, JPEG, WEBP.`);
      e.target.value = "";
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setImgError(`File too large (${(file.size / 1048576).toFixed(1)} MB). Maximum is 2 MB.`);
      e.target.value = "";
      return;
    }
    try {
      const { width, height } = await getImageDimensions(file);
      if (Math.abs(width / height - 1) > 0.02) {
        setImgWarning(`Banner is ${width}×${height}px — recommended is ${RECOMMENDED}×${RECOMMENDED}px (1:1 square). It will be shown undistorted with its own aspect ratio.`);
      }
    } catch { /* dimension probe failed — server still validates */ }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setImageFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearImage = () => {
    setImageFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setImgError("");
    setImgWarning("");
    if (fileRef.current) fileRef.current.value = "";
  };

  // ── Save (create or update) ──
  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.id && !imageFile) {
      setImgError("Banner image is required.");
      return;
    }
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append("title", form.title);
      fd.append("redirect_url", form.redirect_url);
      fd.append("is_active", form.is_active ? "1" : "0");
      fd.append("start_at", form.start_at);
      fd.append("end_at", form.end_at);
      if (form.id) fd.append("id", String(form.id));
      if (imageFile) fd.append("image", imageFile);

      const res = await api.savePopup(fd);
      setModalOpen(false);
      await loadItems();
      if (res.warning) showToast("error", "Saved, but: " + res.warning);
      showToast("success", res.message || "Pop-up saved.");
    } catch (err) {
      showToast("error", "Failed to save pop-up: " + err.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (item) => {
    setTogglingId(item.id);
    try {
      const res = await api.togglePopup(item.id, !item.is_active);
      setItems(prev => prev.map(i => (i.id === item.id ? { ...i, is_active: !!res.is_active } : i)));
      showToast("success", res.message);
    } catch (err) {
      showToast("error", "Failed to update status: " + err.message);
    } finally {
      setTogglingId(null);
    }
  };

  const handleDelete = (item) => {
    confirmAction({
      title: "Delete this pop-up?",
      message: `"${item.title}" and its banner image will be permanently removed.`,
      confirmLabel: "Delete",
      onConfirm: async () => {
        try {
          await api.deletePopup(item.id);
          setItems(prev => prev.filter(i => i.id !== item.id));
          showToast("success", "Pop-up deleted.");
        } catch (err) {
          showToast("error", "Failed to delete pop-up: " + err.message);
        }
      },
    });
  };

  const fmtDate = (v) => {
    if (!v) return "—";
    const d = new Date(String(v).replace(" ", "T"));
    return isNaN(d) ? v : d.toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
  };

  return (
    <div className="space-y-8 animate-fadeIn">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
        <div>
          <h2 className="text-3xl font-black text-white">Pop-Up Announcement</h2>
          <p className="text-slate-400 text-sm mt-1">
            Show a banner pop-up to site visitors — one campaign shows once per visitor session
          </p>
        </div>
        <button
          onClick={openCreate}
          className="w-full sm:w-auto px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30 transition cursor-pointer"
        >
          <span className="material-symbols-outlined text-base">add</span>
          New Pop-Up
        </button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-16 text-slate-400">
          <Loader2 className="w-6 h-6 animate-spin" />
        </div>
      ) : items.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-12 text-center">
          <Megaphone className="w-10 h-10 text-slate-600 mx-auto mb-3" />
          <p className="text-slate-400 text-sm">No pop-up announcements yet.</p>
          <p className="text-slate-500 text-xs mt-1">Create one and it will appear to visitors once per session.</p>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 gap-6">
          {items.map(item => (
            <div key={item.id} className="bg-slate-900 border border-slate-800 p-6 rounded-2xl flex flex-col gap-4">
              <div className="flex items-start gap-4">
                <img
                  src={item.image_path}
                  alt={`Banner preview for ${item.title}`}
                  className="w-20 h-20 object-cover rounded-lg border border-slate-700/80 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-bold text-white truncate">{item.title}</h4>
                    {isLiveNow(item) ? (
                      <span className="text-[13px] bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 px-2.5 py-0.5 rounded-full font-bold uppercase shrink-0">Live</span>
                    ) : (
                      <span className="text-[13px] bg-slate-800 border border-slate-700 text-slate-400 px-2.5 py-0.5 rounded-full font-bold uppercase shrink-0">{item.is_active ? "Scheduled" : "Inactive"}</span>
                    )}
                  </div>
                  <p className="text-slate-500 text-xs mt-1 flex items-center gap-1">
                    <CalendarClock className="w-3.5 h-3.5" />
                    {fmtDate(item.start_at)} → {fmtDate(item.end_at)}
                  </p>
                  {item.redirect_url && (
                    <a href={item.redirect_url} target="_blank" rel="noopener noreferrer" className="text-blue-400 text-xs mt-1 truncate block hover:underline">
                      {item.redirect_url}
                    </a>
                  )}
                </div>
              </div>

              <div className="flex gap-2 border-t border-slate-800/60 pt-4">
                <button
                  onClick={() => handleToggle(item)}
                  disabled={togglingId === item.id}
                  className={`px-3 py-2 rounded-lg text-sm font-bold transition-all cursor-pointer disabled:opacity-50 ${
                    item.is_active
                      ? "bg-slate-800 text-slate-300 hover:bg-slate-750 hover:text-red-300"
                      : "bg-emerald-950/40 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-900/40"
                  }`}
                >
                  {togglingId === item.id ? <Loader2 className="w-4 h-4 animate-spin" /> : item.is_active ? "Deactivate" : "Activate"}
                </button>
                <button
                  onClick={() => openEdit(item)}
                  className="flex-1 bg-slate-800 text-white py-2 rounded-lg text-sm font-bold hover:bg-slate-750 transition-all cursor-pointer"
                >
                  Edit
                </button>
                {isSuperAdmin && (
                  <button
                    onClick={() => handleDelete(item)}
                    className="px-3 bg-red-950/20 text-red-400 border border-red-500/10 py-2 rounded-lg text-sm font-bold hover:bg-red-950/40 hover:text-red-300 transition-all cursor-pointer"
                  >
                    Delete
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* ── Create / Edit modal ── */}
      {modalOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={() => setModalOpen(false)} />
          <div className="relative bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl max-h-[85vh] overflow-y-auto z-10 shadow-2xl p-6 md:p-8 animate-popIn">
            <button onClick={() => setModalOpen(false)} className="absolute top-4 right-4 text-slate-400 hover:text-white transition-colors cursor-pointer" aria-label="Close">
              <span className="material-symbols-outlined">close</span>
            </button>

            <form onSubmit={handleSave} className="space-y-6">
              <h3 className="text-2xl font-black text-white">{form.id ? "Edit Pop-Up" : "New Pop-Up Announcement"}</h3>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Title (Internal Reference) *</label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={form.title}
                  onChange={(e) => setForm(prev => ({ ...prev, title: e.target.value }))}
                  className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  placeholder='e.g. "New Year Offer - Germany"'
                />
              </div>

              {/* Image upload + live preview */}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Banner Image {form.id ? "" : "*"}
                </label>
                <div className="flex flex-col sm:flex-row gap-4 items-start">
                  <div className="w-32 h-32 rounded-xl border border-dashed border-slate-700 bg-slate-950/60 flex items-center justify-center overflow-hidden shrink-0">
                    {previewUrl ? (
                      <img src={previewUrl} alt="Selected banner preview" className="w-full h-full object-contain" />
                    ) : form.image_path ? (
                      <img src={form.image_path} alt="Current banner" className="w-full h-full object-contain" />
                    ) : (
                      <ImageUp className="w-7 h-7 text-slate-600" />
                    )}
                  </div>
                  <div className="flex-1 min-w-0">
                    <input ref={fileRef} type="file" accept=".png,.jpg,.jpeg,.webp,image/png,image/jpeg,image/webp" className="hidden" onChange={handleImage} />
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => fileRef.current?.click()}
                        className="px-3 py-2 bg-slate-800 hover:bg-slate-750 text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                      >
                        {imageFile || (!form.id) ? "Choose Image" : "Replace Image"}
                      </button>
                      {(imageFile || (form.id && form.image_path)) && (
                        <button
                          type="button"
                          onClick={clearImage}
                          className="px-3 py-2 bg-slate-950/60 border border-slate-800 text-slate-400 hover:text-white text-sm font-semibold rounded-lg transition-colors cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-2 leading-relaxed">
                      Recommended size: <span className="text-slate-300 font-semibold">1080 × 1080 px (1:1 square)</span> ·
                      Formats: <span className="text-slate-300 font-semibold">PNG, JPG, JPEG, WEBP</span> ·
                      Max size: <span className="text-slate-300 font-semibold">2 MB</span>
                    </p>
                    {imgError && <p className="text-red-400 text-xs mt-2 font-semibold">{imgError}</p>}
                    {imgWarning && <p className="text-amber-400 text-xs mt-2">{imgWarning}</p>}
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Redirect URL (Optional)</label>
                <input
                  type="text"
                  value={form.redirect_url}
                  onChange={(e) => setForm(prev => ({ ...prev, redirect_url: e.target.value }))}
                  className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  placeholder="https://headeducare.com/destination/germany or /destination/germany"
                />
                <p className="text-[11px] text-slate-500 mt-1.5">Where visitors go when they click the banner. Leave empty for a non-clickable banner.</p>
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Start Date (Optional)</label>
                  <input
                    type="date"
                    value={form.start_at}
                    onChange={(e) => setForm(prev => ({ ...prev, start_at: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">End Date (Optional)</label>
                  <input
                    type="date"
                    value={form.end_at}
                    onChange={(e) => setForm(prev => ({ ...prev, end_at: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
              </div>
              <p className="text-[11px] text-slate-500 -mt-3">
                The pop-up automatically activates and expires within this window. Leave both empty to show it immediately with no expiry.
              </p>

              {/* Status toggle */}
              <label className="flex items-center justify-between bg-slate-950/60 border border-slate-800 rounded-xl px-4 py-3 cursor-pointer select-none">
                <span>
                  <span className="text-sm font-bold text-white block">Active</span>
                  <span className="text-xs text-slate-500">Show this pop-up to visitors (within its validity window)</span>
                </span>
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm(prev => ({ ...prev, is_active: e.target.checked }))}
                  className="w-5 h-5 accent-blue-500 cursor-pointer"
                />
              </label>

              <div className="flex justify-end gap-2 border-t border-slate-800 pt-6">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-5 py-2.5 bg-slate-800 hover:bg-slate-750 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 bg-primary text-white font-bold rounded-xl text-sm hover:bg-primary/90 transition-all cursor-pointer disabled:opacity-60 flex items-center gap-2"
                >
                  {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                  {form.id ? "Save Changes" : "Create Pop-Up"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
