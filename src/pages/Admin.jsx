import React, { useState, useEffect, useRef } from "react";
import { compressImage } from "../lib/image";
import { api } from "../lib/apiClient";
import { BACKGROUND_SLOTS } from "../data/backgrounds";
import StarRating from "../components/StarRating";
import TestimonialAvatar from "../components/TestimonialAvatar";
import {
  LayoutDashboard,
  Contact,
  Users,
  GraduationCap,
  Globe,
  MessageSquareQuote,
  Megaphone,
  Settings,
  LogOut,
  Menu,
  Loader2,
  UserCog,
  History,
  ShieldCheck,
  UserCircle2,
  X,
  KeyRound,
  Lock,
  Eye,
  EyeOff,
  MailCheck,
  AlertTriangle,
} from "lucide-react";
import PopupAnnouncement from "../components/admin/PopupAnnouncement";

// ── Toast stack (replaces window.alert) ─────────────────────────────────────
function ToastStack({ toasts, onDismiss }) {
  return (
    <div className="fixed top-5 right-5 z-[80] flex flex-col gap-2.5 items-end">
      {toasts.map(t => (
        <div
          key={t.id}
          className={`transition-all duration-300 ${t.exiting ? "opacity-0 translate-x-6" : "opacity-100 translate-x-0"} ${
            t.type === "success" ? "bg-slate-900/95 border border-emerald-500/30" : "bg-slate-900/95 border border-rose-500/30"
          } text-white rounded-xl p-4 shadow-2xl backdrop-blur-md flex items-center gap-3 min-w-[280px] max-w-sm`}
          role="status"
        >
          <span className={`w-8 h-8 rounded-full flex items-center justify-center flex-shrink-0 ${
            t.type === "success" ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"
          }`}>
            <span className="material-symbols-outlined text-lg">{t.type === "success" ? "check_circle" : "warning"}</span>
          </span>
          <span className="text-sm font-semibold flex-1">{t.text}</span>
          <button
            onClick={() => onDismiss(t.id)}
            className="text-slate-500 hover:text-white transition-colors cursor-pointer"
            aria-label="Dismiss notification"
          >
            <span className="material-symbols-outlined text-base">close</span>
          </button>
        </div>
      ))}
    </div>
  );
}

// ── Confirmation modal (replaces window.confirm) ────────────────────────────
function ConfirmDialog({ state, onClose }) {
  if (!state) return null;
  const danger = state.tone !== "primary";
  return (
    <div
      className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-md w-full shadow-2xl text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <span className={`w-12 h-12 rounded-full mx-auto mb-4 flex items-center justify-center ${
          danger ? "bg-rose-500/10 text-rose-400" : "bg-blue-500/10 text-blue-400"
        }`}>
          <span className="material-symbols-outlined text-2xl">{danger ? "delete" : "logout"}</span>
        </span>
        <h3 className="font-bold text-white text-lg mb-2">{state.title}</h3>
        <p className="text-slate-400 text-sm mb-6">{state.message}</p>
        <div className="flex items-center justify-center gap-3">
          <button
            onClick={onClose}
            className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-sm font-semibold transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={async () => { onClose(); await state.onConfirm(); }}
            className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition-colors cursor-pointer ${
              danger
                ? "bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-900/40"
                : "bg-primary hover:bg-primary/90 text-white"
            }`}
          >
            {state.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// Tab-level error boundary: a runtime error in one tab shows a friendly
// error box instead of blanking out the entire admin dashboard.
class TabErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch(err) {
    console.error("Admin tab render error:", err);
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-10 text-center">
          <span className="w-12 h-12 rounded-full bg-red-500/10 flex items-center justify-center mx-auto mb-3">
            <AlertTriangle className="w-6 h-6" />
          </span>
          <h3 className="font-bold text-white text-lg mb-2">Unable to load {this.props.name || "this view"}</h3>
          <p className="text-slate-400 text-sm mb-6">Something went wrong while rendering. Try refreshing the page.</p>
          <button
            onClick={() => this.setState({ hasError: false })}
            className="px-4 py-2 rounded-lg bg-primary text-white text-sm font-bold cursor-pointer hover:bg-primary/90 transition-colors"
          >
            Try Again
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// Read image dimensions client-side (no upload needed) for size/ratio validation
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

// Reusable upload button — validates type/size client-side, shows a live
// preview + spinner, and POSTs multipart/form-data to /api/upload.php which
// auto-resizes (server-side GD) and returns the hosted /uploads/ URL.
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_FILE_MB = 5;

// Client-side mobile photo compression: downscales to ≤1920px and re-encodes
// as JPEG until the file is ≤2MB — so 8–15MB phone photos never hit the
// server's upload limit.
function UploadButton({ label = "Upload & Auto-Resize", slug = "image", targetW = 1920, targetH = 1080, onUploaded }) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [warning, setWarning] = useState("");
  const [success, setSuccess] = useState("");
  const [preview, setPreview] = useState(null);
  const fileRef = useRef(null);

  // Release the object URL when the preview is replaced/unmounted
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const handleFile = async (e) => {
    let file = e.target.files?.[0];
    if (!file) return;
    setError(""); setWarning(""); setSuccess("");

    // ── Mobile photo optimization: phone cameras produce 8–15MB images —
    //    downscale + re-encode client-side so uploads never hit the size cap.
    //    Also converts phone formats (e.g. HEIC→JPEG) the server can store.
    // JPEG sources CANNOT be decoded by the server's GD (verified:
    // gd_info claims support but imagecreatefromstring fails on every JPEG).
    // Re-encode everything except WebP/PNG to WebP client-side.
    const needsOptimization =
      file.type !== "image/webp" ||
      file.size > MAX_FILE_MB * 1024 * 1024;
    if (file.type === "" || file.type.startsWith("image/")) {
      if (needsOptimization) {
        try {
          setSuccess("Optimizing image…");
          file = await compressImage(file, { maxW: 1920, maxH: 1920, quality: 0.85 });
          setSuccess(`Image optimized for upload (${(file.size / 1048576).toFixed(1)} MB).`);
        } catch {
          // Canvas decode failed — fall through to strict validation below
        }
      }
    }

    // ── Strict client-side validation (defense in depth — the server
    //    re-validates MIME + size independently) ──
    if (!ALLOWED_TYPES.includes(file.type)) {
      setError(`Unsupported file type (${file.type || "unknown"}). Use JPG, PNG, or WEBP.`);
      e.target.value = "";
      return;
    }
    if (file.size > MAX_FILE_MB * 1024 * 1024) {
      setError(`File too large (${(file.size / 1048576).toFixed(1)} MB). Maximum is ${MAX_FILE_MB} MB.`);
      e.target.value = "";
      return;
    }

    // ── Live preview thumbnail ──
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(file));

    setUploading(true);

    // Aspect-ratio / resolution guidance (non-blocking warning)
    try {
      const { width, height } = await getImageDimensions(file);
      const targetRatio = targetW / targetH;
      const ratioDiff = Math.abs(width / height - targetRatio) / targetRatio;
      if (width < targetW || height < targetH) {
        setWarning(`Image is ${width}×${height}, smaller than ${targetW}×${targetH} — it will be upscaled and may look soft.`);
      } else if (ratioDiff > 0.15) {
        setWarning(`Image ratio differs from ${targetW}×${targetH} — it will be center-cropped.`);
      }
    } catch { /* dimension check failed — server still validates */ }

    try {
      const result = await api.uploadImage(file, { w: targetW, h: targetH, label: slug });
      if (onUploaded) onUploaded(result.url);
      if (!warning && result.warning) setWarning(`Warning: ${result.warning}`);
      setSuccess("Uploaded successfully ✓");
      setPreview(null); // hosted copy now exists — drop the local preview
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err.message);
      setPreview(null);
    } finally {
      setUploading(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="mt-2">
      {preview && (
        <div className="flex items-center gap-3 mb-2 p-2 bg-slate-950/60 border border-slate-800 rounded-lg">
          <img src={preview} alt="Upload preview" className="w-16 h-16 object-cover rounded" />
          <span className="text-xs text-slate-400">Ready to upload<br />(auto-resized to {targetW}×{targetH})</span>
        </div>
      )}
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={handleFile} />
      <button
        type="button"
        onClick={() => fileRef.current?.click()}
        disabled={uploading}
        className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-primary/15 text-primary border border-primary/30 text-sm font-bold hover:bg-primary/25 transition-colors disabled:opacity-50 cursor-pointer touch-manipulation"
      >
        {uploading && <Loader2 className="w-4 h-4 animate-spin" />}
        {uploading ? "Uploading & Resizing…" : label}
      </button>
      {success && <p className="text-emerald-400 text-sm mt-1">{success}</p>}
      {warning && <p className="text-amber-400 text-sm mt-1">{warning}</p>}
      {error && <p className="text-red-400 text-sm mt-1">{error}</p>}
    </div>
  );
}

export default function Admin() {
  const [auth, setAuth] = useState({ loading: true, authenticated: false, user: null });
  // Mobile: sidebar collapses into a slide-in drawer behind a hamburger menu
  const [sidebarOpen, setSidebarOpen] = useState(false);

  // While the mobile drawer is open, lock the page behind it so <main>
  // doesn't scroll underneath (mobile/tablet only — md+ has a static sidebar)
  useEffect(() => {
    if (!sidebarOpen) return undefined;
    if (!window.matchMedia("(max-width: 767px)").matches) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, [sidebarOpen]);
  // Phase 1 multi-user: role gates — the server is the enforcement point,
  // the UI only mirrors what the role is allowed to see and do.
  // Roles: super_admin > counselor > editor
  const ROLE_LEVEL = { editor: 1, counselor: 2, super_admin: 3 };
  const isSuperAdmin = auth.user?.role === "super_admin";
  const hasRole = (minRole) => (ROLE_LEVEL[auth.user?.role] ?? 0) >= (ROLE_LEVEL[minRole] ?? 99);

  // Browser tab title — /admin is served through the SPA fallback shell,
  // so set it explicitly (and restore when leaving the admin)
  useEffect(() => {
    document.title = "Admin Portal | Head Educare";
    return () => {
      document.title = "Head Educare - Study Abroad Consultant in Bangladesh | Head Educare";
    };
  }, []);
  const [bgSaved, setBgSaved] = useState({});
  const [passwordInput, setPasswordInput] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loginEmail, setLoginEmail] = useState("");
  const [authView, setAuthView] = useState("login"); // 'login' | 'forgot'
  const [forgotEmail, setForgotEmail] = useState("");
  const [forgotMsg, setForgotMsg] = useState("");
  // Password recovery (deep link: /admin/reset-password?token=...)
  const isResetRoute = typeof window !== "undefined" && window.location.pathname.replace(/\/$/, "") === "/admin/reset-password";
  const resetToken = isResetRoute ? new URLSearchParams(window.location.search).get("token") || "" : "";
  const [pwReset, setPwReset] = useState({ password: "", confirm: "", showPassword: false, showConfirm: false });
  const [pwResetMsg, setPwResetMsg] = useState({ type: "", text: "" });
  const [resetDone, setResetDone] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");

  // Unread contacts badge, industry standard: shows how many contacts are
  // new since the admin last opened the Contacts page, clears on open.
  const LAST_SEEN_CONTACTS_KEY = "headeduc_last_seen_contacts";
  const [unseenContacts, setUnseenContacts] = useState(0);

  const markContactsSeen = () => {
    localStorage.setItem(LAST_SEEN_CONTACTS_KEY, String(contacts.length));
    setUnseenContacts(0);
  };

  // Data States
  const [leads, setLeads] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [services, setServices] = useState([]);
  const [countries, setCountries] = useState([]);
  const [testimonials, setTestimonials] = useState([]);
  const [settings, setSettings] = useState({});

  // Loading/Saving states
  const [actionLoading, setActionLoading] = useState(false);
  const [leadsFilter, setLeadsFilter] = useState("all");
  const [leadsSearch, setLeadsSearch] = useState("");
  const [contactsSearch, setContactsSearch] = useState("");

  // Modal / Form States
  const [activeModal, setActiveModal] = useState(null); // 'service', 'country', 'testimonial', 'lead_details'
  const [selectedItem, setSelectedItem] = useState(null);

  // User Management + Activity Log (admin only)
  const [users, setUsers] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [userForm, setUserForm] = useState({ full_name: "", email: "", password: "", role: "counselor" });

  // Verification & Auth check on mount
  useEffect(() => {
    checkAuthentication();
  }, []);

  // Keep badge cleared while the admin is actively viewing the Contacts tab
  useEffect(() => {
    if (activeTab === "contacts" && contacts.length > 0) markContactsSeen();
  }, [activeTab, contacts.length]);

  const checkAuthentication = async () => {
    // Prerender sandbox guard: admin.html is captured in the prerender
    // Chrome (flagged via window.__HEAD_EDUCARE_PRERENDER__) where
    // /api/auth.php is unreachable. Without this guard the failed check
    // bakes the LOGIN SCREEN into the shell, which then flashes on every
    // real reload. Skipping keeps the loading spinner baked instead.
    if (window.__HEAD_EDUCARE_PRERENDER__) return;
    try {
      const res = await api.checkAuth();
      if (res.authenticated) {
        setAuth({ loading: false, authenticated: true, user: res.user });
        loadDashboardData();
      } else {
        setAuth({ loading: false, authenticated: false, user: null });
      }
    } catch {
      setAuth({ loading: false, authenticated: false, user: null });
    }
  };

  const loadDashboardData = async () => {
    try {
      const [leadsData, contactsData, servicesData, countriesData, testimonialsData, settingsData] = await Promise.all([
        api.fetchLeads().catch(() => []),
        api.fetchContacts().catch(() => []),
        api.fetchServices(),
        api.fetchCountries(),
        api.fetchTestimonials(),
        api.fetchSettings()
      ]);
      setLeads(Array.isArray(leadsData) ? leadsData : []);
      setContacts(Array.isArray(contactsData) ? contactsData : []);
      // Unseen badge = total contacts minus last count the admin viewed
      const lastSeen = parseInt(localStorage.getItem(LAST_SEEN_CONTACTS_KEY) || "0", 10);
      setUnseenContacts(Math.max(0, (contactsData?.length || 0) - lastSeen));
      setServices(Array.isArray(servicesData) ? servicesData : []);
      setCountries(Array.isArray(countriesData) ? countriesData : []);
      setTestimonials(Array.isArray(testimonialsData) ? testimonialsData : []);
      setSettings(settingsData && typeof settingsData === "object" && !Array.isArray(settingsData) ? settingsData : {});
    } catch (err) {
      console.error("Error loading admin dashboard data:", err);
    }
  };

  // ── Phase 1 multi-user: user management + audit log loaders (admin only) ──
  const loadUsers = async () => {
    if (!isSuperAdmin) return;
    try {
      const res = await api.fetchUsers();
      // /api/users.php returns { success, users: [...] } — older/error shapes
      // must never reach the .map() below
      const list = Array.isArray(res) ? res : (Array.isArray(res?.users) ? res.users : null);
      if (list) {
        setUsers(list);
      } else {
        setUsers([]);
        showToast("error", "Unable to load users — unexpected server response.");
      }
    } catch (err) {
      setUsers([]);
      showToast("error", "Failed to load users: " + err.message);
    }
  };

  const loadAuditLog = async () => {
    if (!isSuperAdmin) return;
    try {
      const res = await api.fetchAuditLog();
      setAuditLog(Array.isArray(res) ? res : []);
    } catch (err) {
      setAuditLog([]);
      showToast("error", "Failed to load the activity log: " + err.message);
    }
  };

  // Open the tab → load its data (same pattern as the other screens)
  useEffect(() => {
    if (activeTab === "users" && isSuperAdmin) loadUsers();
    if (activeTab === "audit" && isSuperAdmin) loadAuditLog();
  }, [activeTab, isSuperAdmin]);

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      const res = await api.createUser(userForm);
      setUserForm({ full_name: "", email: "", password: "", role: "counselor" });
      await loadUsers();
      showToast("success", res.welcome_email_sent
        ? `Account "${res.user?.email}" created successfully! A welcome email with login credentials has been sent.`
        : `Account "${res.user?.email}" created successfully!`);
    } catch (err) {
      showToast("error", "Failed to create user: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // ── Account Settings (own profile: email + password) + toast system ────────
  const [profileEmailForm, setProfileEmailForm] = useState({ new_email: "" });
  const [profilePwForm, setProfilePwForm] = useState({ current_password: "", new_password: "", confirm_password: "" });
  // ── Toast stack (top-right) + custom confirmation modal ───────────────────
  const [toasts, setToasts] = useState([]); // [{id, type, text, exiting}]
  const [confirmState, setConfirmState] = useState(null);

  const dismissToast = (id) => {
    setToasts(prev => prev.map(t => (t.id === id ? { ...t, exiting: true } : t)));
    setTimeout(() => setToasts(prev => prev.filter(t => t.id !== id)), 280);
  };

  const showToast = (type, text) => {
    const id = Date.now() + Math.random();
    setToasts(prev => [...prev.slice(-3), { id, type, text, exiting: false }]);
    setTimeout(() => dismissToast(id), 3500);
  };

  // ── OTP email-change flow: step 1 requests the code (opens the modal),
  // step 2 verifies it and applies the change server-side ─────────────────────
  const [otpModal, setOtpModal] = useState(null); // { newEmail }
  const [otpCode, setOtpCode] = useState("");
  const [otpMsg, setOtpMsg] = useState({ type: "", text: "" });

  const handleProfileEmail = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      const res = await api.requestEmailChange(profileEmailForm.new_email);
      setOtpCode("");
      setOtpMsg({ type: "", text: "" });
      setOtpModal({ newEmail: res.new_email || profileEmailForm.new_email });
    } catch (err) {
      showToast("error", err.message || "Failed to request the verification code.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleVerifyEmailChange = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      const res = await api.verifyEmailChange(otpCode);
      setOtpModal(null);
      setAuth(prev => ({ ...prev, user: { ...prev.user, email: res.user.email, username: res.user.username } }));
      setProfileEmailForm({ new_email: "" });
      showToast("success", "Email address verified and updated. A confirmation was sent to your previous address.");
    } catch (err) {
      setOtpMsg({ type: "error", text: err.message || "Invalid or expired code." });
    } finally {
      setActionLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (!otpModal) return;
    setActionLoading(true);
    try {
      await api.requestEmailChange(otpModal.newEmail);
      setOtpCode("");
      setOtpMsg({ type: "success", text: "A new code has been sent." });
    } catch (err) {
      setOtpMsg({ type: "error", text: err.message || "Could not resend the code." });
    } finally {
      setActionLoading(false);
    }
  };

  const confirmAction = (opts) => setConfirmState({ confirmLabel: "Confirm", tone: "danger", ...opts });

  const handleProfilePassword = async (e) => {
    e.preventDefault();
    if (profilePwForm.new_password !== profilePwForm.confirm_password) {
      showToast("error", "New passwords do not match.");
      return;
    }
    setActionLoading(true);
    try {
      const res = await api.updateProfilePassword(
        profilePwForm.current_password,
        profilePwForm.new_password,
        profilePwForm.confirm_password
      );
      setProfilePwForm({ current_password: "", new_password: "", confirm_password: "" });
      showToast("success", "Password updated. A security alert has been sent to your email.");
    } catch (err) {
      showToast("error", err.message || "Failed to update password.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoginError("");
    setAuth(prev => ({ ...prev, loading: true }));
    try {
      const res = await api.login(loginEmail, passwordInput);
      setAuth({ loading: false, authenticated: true, user: res.user });
      loadDashboardData();
    } catch (err) {
      setLoginError(err.message || "Invalid credentials or database connection failed");
      setAuth({ loading: false, authenticated: false, user: null });
    }
  };

  const handleDeleteUser = (userId, name) => {
    confirmAction({
      title: `Delete User ${name}?`,
      message: "This user will immediately lose all access. This cannot be undone.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        setActionLoading(true);
        try {
          await api.deleteUser(userId);
          await loadUsers();
          showToast("success", `User "${name}" deleted.`);
        } catch (err) {
          showToast("error", "Failed to delete user: " + err.message);
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  // Forgot password — generic server response (no account enumeration)
  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setForgotMsg("");
    setActionLoading(true);
    try {
      const res = await api.forgotPassword(forgotEmail);
      setForgotMsg(res.message || "If an account exists for that email, a password reset link has been sent.");
    } catch (err) {
      setForgotMsg(err.message || "Something went wrong. Please try again.");
    } finally {
      setActionLoading(false);
    }
  };

  // Reset password (consumes the emailed token)
  const handlePwResetSubmit = async (e) => {
    e.preventDefault();
    const newPassword = pwReset.password.trim();
    const confirmPassword = pwReset.confirm.trim();
    if (newPassword !== confirmPassword) {
      setPwResetMsg({ type: "error", text: "Passwords do not match." });
      return;
    }
    setPwResetMsg({ type: "", text: "" });
    setActionLoading(true);
    try {
      const res = await api.resetPassword(resetToken, newPassword, confirmPassword);
      setPwResetMsg({ type: "success", text: res.message || "Password updated successfully." });
      setResetDone(true);
    } catch (err) {
      setPwResetMsg({ type: "error", text: err.message || "Failed to reset password." });
    } finally {
      setActionLoading(false);
    }
  };

  const performLogout = async () => {
    await api.logout();
    setAuth({ loading: false, authenticated: false, user: null });
    // Reset state variables
    setLeads([]);
    setContacts([]);
  };

  const handleLogout = () => {
    confirmAction({
      title: "Sign out of the Admin Panel?",
      message: "You will need to log in again to continue.",
      confirmLabel: "Sign Out",
      tone: "primary",
      onConfirm: performLogout,
    });
  };

  // Lead status updater — optimistic-lock aware: the version the admin saw
  // travels with the request; a 409 means another admin saved first
  const handleUpdateLeadStatus = async (id, newStatus, version) => {
    setActionLoading(true);
    try {
      await api.updateLeadStatus(id, newStatus, version);
      setLeads(prev => prev.map(lead => lead.id === id ? { ...lead, status: newStatus, version: (version ?? 0) + 1 } : lead));
      if (selectedItem && selectedItem.id === id) {
        setSelectedItem(prev => ({ ...prev, status: newStatus, version: (version ?? 0) + 1 }));
      }
      showToast("success", "Lead status updated.");
    } catch (err) {
      if (err.message.includes("just updated by someone else")) {
        showToast("error", "This lead was just updated by another admin. Refreshing the latest data...");
        await loadDashboardData();
      } else {
        showToast("error", "Failed to update status: " + err.message);
      }
    } finally {
      setActionLoading(false);
    }
  };

  // Lead deleter (contact record remains)
  const handleDeleteLead = (id) => {
    confirmAction({
      title: "Delete this lead?",
      message: "This cannot be undone. The linked contact record will remain.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        setActionLoading(true);
        try {
          await api.deleteLead(id);
          setLeads(prev => prev.filter(lead => lead.id !== id));
          if (selectedItem && selectedItem.id === id) {
            setActiveModal(null);
            setSelectedItem(null);
          }
          showToast("success", "Lead deleted.");
        } catch (err) {
          showToast("error", "Failed to delete lead: " + err.message);
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  // Contact deleter (removes linked lead too)
  const handleDeleteContact = (id) => {
    confirmAction({
      title: "Delete this contact?",
      message: "It will also be removed from Lead Management. This cannot be undone.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        setActionLoading(true);
        try {
          const contact = contacts.find(c => c.id === id);
          await api.deleteContact(id);
          setContacts(prev => prev.filter(c => c.id !== id));
          if (contact?.lead_id) {
            setLeads(prev => prev.filter(l => l.id !== contact.lead_id));
          }
          showToast("success", "Contact deleted.");
        } catch (err) {
          showToast("error", "Failed to delete contact: " + err.message);
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  // Contact creator (manual add; also creates a 'new' lead)
  const handleSaveContact = async (data) => {
    setActionLoading(true);
    try {
      await api.saveContact(data);
      await loadDashboardData();
      setActiveModal(null);
      setSelectedItem(null);
    } catch (err) {
      showToast("error", "Failed to add contact: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Testimonial publish/hide toggle (lightweight update — no full form)
  const handleToggleTestimonial = async (t) => {
    setActionLoading(true);
    try {
      await api.saveTestimonial({ id: t.id, is_featured: !t.is_featured });
      setTestimonials(prev => prev.map(item => item.id === t.id ? { ...item, is_featured: !t.is_featured } : item));
    } catch (err) {
      showToast("error", "Failed to update visibility: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Generic Save Handler for CRUD lists
  const handleSaveItem = async (type, data) => {
    setActionLoading(true);
    try {
      if (type === 'service') {
        const res = await api.saveService(data);
        const savedItem = { ...data, id: data.id || res.id };
        if (data.id) {
          setServices(prev => prev.map(item => item.id === data.id ? savedItem : item));
        } else {
          setServices(prev => [...prev, savedItem]);
        }
      } else if (type === 'country') {
        const res = await api.saveCountry(data);
        const savedItem = { ...data, id: data.id || res.id };
        if (data.id) {
          setCountries(prev => prev.map(item => item.id === data.id ? savedItem : item));
        } else {
          setCountries(prev => [...prev, savedItem]);
        }
      } else if (type === 'testimonial') {
        const res = await api.saveTestimonial(data);
        const savedItem = { ...data, id: data.id || res.id };
        if (data.id) {
          setTestimonials(prev => prev.map(item => item.id === data.id ? savedItem : item));
        } else {
          setTestimonials(prev => [...prev, savedItem]);
        }
      }
      setActiveModal(null);
      setSelectedItem(null);
    } catch (err) {
      showToast("error", `Failed to save ${type}: ` + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // Generic Delete Handler for CRUD lists
  const handleDeleteItem = (type, id) => {
    confirmAction({
      title: `Delete this ${type}?`,
      message: "This cannot be undone.",
      confirmLabel: "Delete",
      onConfirm: async () => {
        setActionLoading(true);
        try {
          if (type === 'service') {
            await api.deleteService(id);
            setServices(prev => prev.filter(item => item.id !== id));
          } else if (type === 'country') {
            await api.deleteCountry(id);
            setCountries(prev => prev.filter(item => item.id !== id));
          } else if (type === 'testimonial') {
            await api.deleteTestimonial(id);
            setTestimonials(prev => prev.filter(item => item.id !== id));
          }
          showToast("success", `${type.charAt(0).toUpperCase() + type.slice(1)} deleted.`);
        } catch (err) {
          showToast("error", `Failed to delete ${type}: ` + err.message);
        } finally {
          setActionLoading(false);
        }
      },
    });
  };

  // Instant-save one background slot after upload/URL change
  const handleBgSave = async (key, url) => {
    setSettings((prev) => ({ ...prev, [key]: url }));
    try {
      await api.saveSettings({ [key]: url });
      setBgSaved((prev) => ({ ...prev, [key]: true }));
      setTimeout(() => setBgSaved((prev) => ({ ...prev, [key]: false })), 2500);
    } catch (err) {
      showToast("error", "Failed to save background: " + err.message);
    }
  };

  // Save general site settings
  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setActionLoading(true);
    try {
      await api.saveSettings(settings);
      showToast("success", "Site settings saved successfully!");
    } catch (err) {
      showToast("error", "Failed to save settings: " + err.message);
    } finally {
      setActionLoading(false);
    }
  };

  // ── PASSWORD RESET VIEW (deep link: /admin/reset-password?token=...) ──────
  // Renders before any auth state logic — works for signed-out visitors.
  if (isResetRoute) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden">
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/10 rounded-full blur-[120px]" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-blue-600/10 rounded-full blur-[120px]" />

        <div className="w-full max-w-md bg-white/5 border border-white/10 backdrop-blur-xl p-8 rounded-3xl shadow-2xl relative z-10">
          <div className="text-center mb-8">
            <span className="w-12 h-12 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 flex items-center justify-center mx-auto mb-3">
              <KeyRound className="w-6 h-6" />
            </span>
            <h1 className="text-2xl font-black text-white tracking-tight">Set a New Password</h1>
            <p className="text-gray-400 text-sm mt-1">Choose a strong password for your admin account</p>
          </div>

          {!resetToken && (
            <div className="bg-red-950/50 border border-red-500/30 text-red-200 p-4 rounded-xl text-sm">
              Missing reset token. Please use the link from your email, or request a new one.
            </div>
          )}

          {pwResetMsg.text && (
            <div className={`mb-6 p-4 rounded-xl text-sm ${pwResetMsg.type === "success" ? "bg-emerald-950/50 border border-emerald-500/30 text-emerald-200" : "bg-red-950/50 border border-red-500/30 text-red-200"}`}>
              {pwResetMsg.text}
            </div>
          )}

          {resetToken && !resetDone && (
            <form onSubmit={handlePwResetSubmit} className="space-y-6">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  New Password (min 6 chars)
                </label>
                <div className="relative">
                  <input
                    type={pwReset.showPassword ? "text" : "password"}
                    required
                    minLength={6}
                    autoFocus
                    value={pwReset.password}
                    onChange={(e) => setPwReset(prev => ({ ...prev, password: e.target.value }))}
                    className="w-full px-4 py-3 pr-11 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setPwReset(prev => ({ ...prev, showPassword: !prev.showPassword }))}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors cursor-pointer"
                    aria-label={pwReset.showPassword ? "Hide password" : "Show password"}
                  >
                    {pwReset.showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Confirm New Password
                </label>
                <div className="relative">
                  <input
                    type={pwReset.showConfirm ? "text" : "password"}
                    required
                    minLength={6}
                    value={pwReset.confirm}
                    onChange={(e) => setPwReset(prev => ({ ...prev, confirm: e.target.value }))}
                    className="w-full px-4 py-3 pr-11 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
                    placeholder="••••••••"
                  />
                  <button
                    type="button"
                    onClick={() => setPwReset(prev => ({ ...prev, showConfirm: !prev.showConfirm }))}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white transition-colors cursor-pointer"
                    aria-label={pwReset.showConfirm ? "Hide password" : "Show password"}
                  >
                    {pwReset.showConfirm ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                  </button>
                </div>
              </div>
              <button
                type="submit"
                disabled={actionLoading}
                className="w-full bg-primary text-white py-3.5 rounded-xl font-bold hover:bg-primary/90 transition-all flex items-center justify-center gap-2 shadow-lg shadow-primary/20 disabled:opacity-50 cursor-pointer"
              >
                <Lock className="w-4 h-4" />
                {actionLoading ? "Updating..." : "Update Password"}
              </button>
            </form>
          )}

          {resetDone && (
            <button
              onClick={() => { window.location.href = "/admin"; }}
              className="w-full bg-primary text-white py-3.5 rounded-xl font-bold hover:bg-primary/90 transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">login</span>
              Back to Sign In
            </button>
          )}
        </div>
      </div>
    );
  }

  // Loading Screen
  if (auth.loading) {
    return (
      <div className="min-h-screen bg-gray-950 flex flex-col items-center justify-center text-white">
        <span className="material-symbols-outlined text-5xl text-primary animate-spin mb-4">
          progress_activity
        </span>
        <p className="text-gray-400 font-semibold">Loading Admin Session...</p>
      </div>
    );
  }

  // --- LOGIN VIEW ---
  if (!auth.authenticated) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4 relative overflow-hidden">
        {/* Background shapes */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/10 rounded-full blur-[120px]" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-blue-600/10 rounded-full blur-[120px]" />

        <div className="w-full max-w-md bg-white/5 border border-white/10 backdrop-blur-xl p-8 rounded-3xl shadow-2xl relative z-10">
          <div className="text-center mb-8">
            <span className="material-symbols-outlined text-4xl text-primary mb-2 block">
              admin_panel_settings
            </span>
            <h1 className="text-2xl font-black text-white tracking-tight">Admin Console</h1>
            <p className="text-gray-400 text-sm mt-1">Connect to your cPanel database</p>
          </div>

          {loginError && (
            <div className="mb-6 bg-red-950/50 border border-red-500/30 text-red-200 p-4 rounded-xl text-sm flex items-center gap-2">
              <span className="material-symbols-outlined shrink-0 text-red-400">warning</span>
              <span>{loginError}</span>
            </div>
          )}

          {authView === "forgot" ? (
            <form onSubmit={handleForgotPassword} className="space-y-6">
              <p className="text-gray-400 text-sm">
                Enter the email linked to your admin account and we will send you a
                secure reset link (valid for 1 hour).
              </p>
              {forgotMsg && (
                <div className="bg-blue-950/50 border border-blue-500/30 text-blue-200 p-4 rounded-xl text-sm">
                  {forgotMsg}
                </div>
              )}
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={forgotEmail}
                  onChange={(e) => setForgotEmail(e.target.value)}
                  className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
                  placeholder="you@headeducare.com"
                />
              </div>
              <button
                type="submit"
                disabled={actionLoading}
                className="w-full bg-primary text-white py-3.5 rounded-xl font-bold hover:bg-primary/90 transition-all flex items-center justify-center gap-2 shadow-lg shadow-primary/20 disabled:opacity-50 cursor-pointer"
              >
                {actionLoading ? "Sending..." : "Send Reset Link"}
              </button>
              <button
                type="button"
                onClick={() => { setAuthView("login"); setForgotMsg(""); }}
                className="w-full text-sm text-gray-400 hover:text-white transition-colors cursor-pointer"
              >
                ← Back to sign in
              </button>
            </form>
          ) : (
          <form onSubmit={handleLogin} className="space-y-6">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Email Address
              </label>
              <input
                type="email"
                required
                autoComplete="username"
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
                className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
                placeholder="you@headeducare.com"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Password
              </label>
              <input
                type="password"
                required
                autoComplete="current-password"
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                className="w-full px-4 py-3 bg-white/5 border border-white/10 rounded-xl text-white placeholder-gray-500 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent text-sm"
                placeholder="••••••••"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => { setAuthView("forgot"); setLoginError(""); }}
                className="text-sm text-[#7fb2dd] hover:text-white hover:underline transition-colors cursor-pointer"
              >
                Forgot password?
              </button>
            </div>

            <button
              type="submit"
              className="w-full bg-primary text-white py-3.5 rounded-xl font-bold hover:bg-primary/90 transition-all flex items-center justify-center gap-2 shadow-lg shadow-primary/20 cursor-pointer"
            >
              <span className="material-symbols-outlined text-base">login</span>
              Authenticate Admin
            </button>
          </form>
          )}
        </div>
      </div>
    );
  }

  // --- DASHBOARD ANALYTICS ---
  const newLeadsCount = leads.filter(l => l.status === 'new').length;
  const contactedLeadsCount = leads.filter(l => l.status === 'contacted').length;
  const inProgressLeadsCount = leads.filter(l => l.status === 'in_progress').length;
  const completedLeadsCount = leads.filter(l => l.status === 'completed').length;
  const conversionRate = leads.length > 0 ? Math.round((completedLeadsCount / leads.length) * 100) : 0;

  // Pending (hidden/unpublished) testimonials — amber sidebar badge
  const pendingTestimonialsCount = testimonials.filter(
    (t) => !Number(t.is_featured),
  ).length;

  // Filter & Search Leads
  const filteredLeads = leads.filter(l => {
    const matchesStatus = leadsFilter === 'all' || l.status === leadsFilter;
    const searchLower = leadsSearch.toLowerCase();
    const matchesSearch = 
      l.name.toLowerCase().includes(searchLower) ||
      l.email.toLowerCase().includes(searchLower) ||
      l.phone.includes(searchLower) ||
      (l.country_interest && l.country_interest.toLowerCase().includes(searchLower)) ||
      (l.service_interest && l.service_interest.toLowerCase().includes(searchLower));
    return matchesStatus && matchesSearch;
  });

  // Filter & Search Contacts
  const filteredContacts = contacts.filter(c => {
    const searchLower = contactsSearch.toLowerCase();
    return (
      c.name.toLowerCase().includes(searchLower) ||
      c.email.toLowerCase().includes(searchLower) ||
      c.phone.includes(searchLower) ||
      (c.message && c.message.toLowerCase().includes(searchLower))
    );
  });

  const TAB_LABELS = {
    overview: "Overview", contacts: "Contacts", leads: "Leads Manager",
    services: "Services", countries: "Destinations", testimonials: "Testimonials",
    account: "Account Settings", settings: "Site Settings",
    users: "User Management", audit: "Activity Log",
  };
  const activeTabLabel = TAB_LABELS[activeTab] || activeTab;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col md:flex-row">
      {/* Mobile top bar — hamburger opens the sidebar drawer */}
      <div className="md:hidden sticky top-0 z-30 flex items-center justify-between bg-slate-900 border-b border-slate-800 px-4 py-3">
        <div className="flex items-center gap-3">
          <span className="w-9 h-9 rounded-full bg-primary/20 text-primary flex items-center justify-center font-bold border border-primary/30">
            A
          </span>
          <span className="font-bold text-sm text-white">Admin Panel</span>
        </div>
        <button
          onClick={() => setSidebarOpen(true)}
          className="w-11 h-11 flex items-center justify-center rounded-xl text-slate-300 hover:bg-slate-800 cursor-pointer"
          aria-label="Open admin menu"
        >
          <Menu className="w-6 h-6" />
        </button>
      </div>

      {/* Drawer backdrop (mobile only) */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-black/70 backdrop-blur-sm z-40 transition-opacity md:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* SIDEBAR — slide-in drawer on mobile (dynamic viewport height, inner
          nav scrolls, logout pinned) — static column on md+ */}
      <aside
        className={`fixed md:static inset-y-0 left-0 z-50 w-72 max-w-[80vw] h-[100dvh] md:h-auto max-h-[100dvh] bg-slate-900 border-r border-slate-800 p-4 md:p-6 flex flex-col shrink-0 shadow-2xl transform transition-transform duration-300 md:translate-x-0 ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="shrink-0">
          {/* Admin Header */}
          <div className="flex items-center gap-3 mb-4 md:mb-10 pb-4 md:pb-6 border-b border-slate-800">
            <span className="w-10 h-10 rounded-full bg-blue-600/20 border border-blue-500/30 text-blue-400 flex items-center justify-center font-bold text-sm flex-shrink-0 aspect-square">
              A
            </span>
            <div className="min-w-0 flex-1">
              <p className="lowercase truncate font-semibold text-white text-sm">
                {auth.user?.email || "admin@headeducare.com"}
              </p>
              <div className="flex items-center gap-1.5 flex-wrap mt-1">
                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase bg-blue-500/15 text-blue-400 border border-blue-500/20">
                  {(auth.user?.role || "editor").replace("_", " ")}
                </span>
                <span className="text-xs text-emerald-400 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Live (cPanel DB)
                </span>
              </div>
              {auth.user?.last_login_at && (
                <p className="text-xs text-slate-500 mt-1">
                  Last logged in: {new Date(String(auth.user.last_login_at).replace(" ", "T")).toLocaleString()}
                </p>
              )}
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="md:hidden flex-shrink-0 p-2 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close menu"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs — scrollable region on short viewports; staff
            never see admin-only screens */}
        <nav className="flex-1 min-h-0 overflow-y-auto overscroll-contain space-y-1">
            {[
              { id: "overview", label: "Overview", Icon: LayoutDashboard, minRole: "editor" },
              { id: "contacts", label: "Contacts", Icon: Contact, badge: unseenContacts, minRole: "counselor" },
              { id: "leads", label: "Leads Manager", Icon: Users, badge: newLeadsCount, minRole: "counselor" },
              { id: "services", label: "Services", Icon: GraduationCap, minRole: "editor" },
              { id: "countries", label: "Destinations", Icon: Globe, minRole: "editor" },
              { id: "testimonials", label: "Testimonials", Icon: MessageSquareQuote, minRole: "editor", badge: pendingTestimonialsCount, badgeTone: "amber" },
              { id: "popup", label: "Pop-Up Announcement", Icon: Megaphone, minRole: "counselor" },
              { id: "account", label: "Account Settings", Icon: UserCog, minRole: "editor" },
              { id: "settings", label: "Site Settings", Icon: Settings, minRole: "super_admin" },
              { id: "users", label: "User Management", Icon: UserCog, minRole: "super_admin" },
              { id: "audit", label: "Activity Log", Icon: History, minRole: "super_admin" },
            ].filter(tab => hasRole(tab.minRole)).map(tab => (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  if (tab.id === "contacts") markContactsSeen();
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-3 rounded-xl px-3.5 py-2 md:py-2.5 text-sm transition cursor-pointer ${
                  activeTab === tab.id
                    ? "bg-blue-600 font-medium text-white shadow-md shadow-blue-900/30"
                    : "text-slate-400 hover:bg-slate-800/60 hover:text-white"
                }`}
              >
                <tab.Icon className="w-5 h-5 shrink-0" />
                <span className="flex-1 text-left">{tab.label}</span>
                {tab.badge > 0 && (
                  <span className={`flex-shrink-0 px-2 py-0.5 rounded-full text-xs font-bold ${
                    tab.badgeTone === "amber"
                      ? "border border-amber-500/30 bg-amber-500/20 text-amber-400"
                      : "border border-emerald-500/30 bg-emerald-500/20 text-emerald-400"
                  }`}>
                    {tab.badge}
                  </span>
                )}
              </button>
            ))}
          </nav>
        {/* Logout */}
        <button
          onClick={() => {
            handleLogout();
            setSidebarOpen(false);
          }}
          className="w-full flex items-center gap-3 px-4 py-3 text-slate-400 hover:text-red-400 hover:bg-red-950/20 rounded-xl text-sm font-semibold transition-colors mt-4 md:mt-8 shrink-0 cursor-pointer"
        >
          <LogOut className="w-5 h-5 shrink-0" />
          Sign Out
        </button>
      </aside>

      {/* MAIN CONTENT AREA */}
      <TabErrorBoundary name={activeTabLabel} key={activeTab}>
      <main className="flex-1 min-w-0 w-full max-w-full p-3.5 sm:p-6 md:p-10 overflow-y-auto overflow-x-hidden max-w-7xl mx-auto">
        {/* TAB: OVERVIEW */}
        {activeTab === "overview" && (
          <div className="space-y-8 animate-fadeIn">
            <div>
              <h2 className="text-3xl font-black text-white">Dashboard Overview</h2>
              <p className="text-slate-400 text-sm mt-1">Summary of statistics from your cPanel database</p>
            </div>

            {/* Quick Stats Grid */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                { label: "Total Leads", val: leads.length, color: "text-blue-400", bg: "bg-blue-950/40 border-blue-500/20", icon: "contacts" },
                { label: "New Leads", val: newLeadsCount, color: "text-emerald-400", bg: "bg-emerald-950/40 border-emerald-500/20", icon: "mark_chat_unread" },
                { label: "In Progress", val: inProgressLeadsCount, color: "text-amber-400", bg: "bg-amber-950/40 border-amber-500/20", icon: "hourglass_top" },
                { label: "Conversion Rate", val: `${conversionRate}%`, color: "text-purple-400", bg: "bg-purple-950/40 border-purple-500/20", icon: "check_circle" },
              ].map((card, i) => (
                <div key={i} className={`p-6 rounded-2xl border ${card.bg} flex flex-col justify-between h-32`}>
                  <div className="flex justify-between items-start">
                    <span className="text-slate-400 text-sm font-bold uppercase tracking-widest">{card.label}</span>
                    <span className={`material-symbols-outlined ${card.color}`}>{card.icon}</span>
                  </div>
                  <span className={`text-3xl font-black ${card.color}`}>{card.val}</span>
                </div>
              ))}
            </div>

            {/* Leads status progress */}
            <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl space-y-6">
              <h3 className="font-bold text-lg text-white">Leads Pipeline</h3>
              <div className="space-y-4">
                {[
                  { label: "New", count: newLeadsCount, color: "bg-emerald-400", barColor: "#34d399" },
                  { label: "Contacted", count: contactedLeadsCount, color: "bg-blue-400", barColor: "#60a5fa" },
                  { label: "In Progress", count: inProgressLeadsCount, color: "bg-amber-400", barColor: "#fbbf24" },
                  { label: "Completed", count: completedLeadsCount, color: "bg-purple-400", barColor: "#c084fc" },
                ].map((item, i) => {
                  const pct = leads.length > 0 ? (item.count / leads.length) * 100 : 0;
                  return (
                    <div key={i} className="space-y-1">
                      <div className="flex justify-between text-sm">
                        <span className="flex items-center gap-2 font-medium">
                          <span className={`w-2.5 h-2.5 rounded-full ${item.color}`} />
                          {item.label}
                        </span>
                        <span className="font-bold text-slate-300">{item.count} ({Math.round(pct)}%)</span>
                      </div>
                      <div className="w-full bg-slate-800 h-2.5 rounded-full overflow-hidden">
                        <div className="h-full rounded-full transition-all duration-500" style={{ width: `${pct}%`, backgroundColor: item.barColor }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* TAB: CONTACTS */}
        {activeTab === "contacts" && (
          <div className="space-y-8 animate-fadeIn">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h2 className="text-3xl font-black text-white">Contacts</h2>
                <p className="text-slate-400 text-sm mt-1">
                  Every form submission and manually added person. Each contact
                  automatically appears in Lead Management.
                </p>
              </div>

              <button
                onClick={() => {
                  setSelectedItem({ name: "", email: "", phone: "", message: "", country_interest: "", service_interest: "" });
                  setActiveModal("contact");
                }}
                className="w-full sm:w-auto px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30 transition cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">add</span>
                Add Contact
              </button>
            </div>

            {/* Search bar */}
            <div className="relative max-w-md">
              <span className="material-symbols-outlined absolute left-3 top-3.5 text-slate-500 text-lg">search</span>
              <input
                type="text"
                value={contactsSearch}
                onChange={(e) => setContactsSearch(e.target.value)}
                placeholder="Search contacts by name, email, phone, message..."
                className="w-full pl-10 pr-4 py-3 bg-slate-900 border border-slate-800 rounded-xl text-white text-sm focus:outline-none focus:ring-1 focus:ring-primary focus:border-transparent"
              />
            </div>

            {/* Table */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="w-full overflow-x-auto">
                <table className="w-full min-w-[640px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/80 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-3.5 pl-6">Person</th>
                      <th className="px-4 py-3.5">Contact Info</th>
                      <th className="px-4 py-3.5">Message</th>
                      <th className="px-4 py-3.5">Source</th>
                      <th className="px-4 py-3.5">Lead Status</th>
                      <th className="px-4 py-3.5">Date</th>
                      <th className="px-4 py-3.5 pr-6 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-sm text-slate-300">
                    {filteredContacts.length === 0 ? (
                      <tr>
                        <td colSpan="7" className="p-8 text-center text-slate-500">
                          No contacts found.
                        </td>
                      </tr>
                    ) : (
                      filteredContacts.map(contact => (
                        <tr key={contact.id} className="hover:bg-slate-800/20 transition-colors">
                          <td className="px-4 py-3.5 pl-6">
                            <p className="font-bold text-white text-base">{contact.name}</p>
                            <span className="text-sm text-slate-500">ID: {contact.id}</span>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="text-slate-300">{contact.phone}</p>
                            <p className="text-slate-500 text-sm">{contact.email}</p>
                          </td>
                          <td className="p-4 max-w-[220px]">
                            <p className="text-slate-400 text-sm line-clamp-2">{contact.message || '-'}</p>
                          </td>
                          <td className="px-4 py-3.5">
                            <span className={`px-2.5 py-1 rounded-full text-[14px] font-bold uppercase tracking-wider ${
                              contact.source === 'manual'
                                ? "bg-amber-500/10 border border-amber-500/20 text-amber-400"
                                : "bg-emerald-500/10 border border-emerald-500/20 text-emerald-400"
                            }`}>
                              {contact.source === 'manual' ? 'Manual' : 'Form'}
                            </span>
                          </td>
                          <td className="px-4 py-3.5">
                            {contact.lead_status ? (
                              <span className={`px-3 py-1.5 rounded-full text-sm font-extrabold text-slate-950 capitalize ${
                                contact.lead_status === 'new' ? 'bg-emerald-400' :
                                contact.lead_status === 'contacted' ? 'bg-blue-400' :
                                contact.lead_status === 'in_progress' ? 'bg-amber-400' :
                                'bg-purple-400'
                              }`}>
                                {contact.lead_status.replace('_', ' ')}
                              </span>
                            ) : (
                              <span className="text-sm text-slate-500">No lead</span>
                            )}
                          </td>
                          <td className="p-4 text-sm text-slate-500">
                            {new Date(contact.created_at).toLocaleDateString()}
                          </td>
                          <td className="p-4 pr-6 text-right space-x-2">
                            <button
                              onClick={() => {
                                if (contact.lead_id) {
                                  const lead = leads.find(l => l.id === contact.lead_id);
                                  if (lead) {
                                    setSelectedItem(lead);
                                    setActiveModal("lead_details");
                                  }
                                }
                              }}
                              disabled={!contact.lead_id}
                              className="text-slate-400 hover:text-white p-1 rounded hover:bg-slate-800 transition-all cursor-pointer disabled:opacity-30"
                              title="View linked lead"
                            >
                              <span className="material-symbols-outlined text-lg">visibility</span>
                            </button>
                            {isSuperAdmin && (<button
                              onClick={() => handleDeleteContact(contact.id)}
                              disabled={actionLoading}
                              className="w-11 h-11 flex items-center justify-center text-red-400 hover:text-red-300 rounded-lg hover:bg-red-950/20 transition-all cursor-pointer disabled:opacity-40"
                            >
                              <span className="material-symbols-outlined text-lg">delete</span>
                            </button>)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB: LEADS MANAGER */}
        {activeTab === "leads" && (
          <div className="space-y-8 animate-fadeIn">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h2 className="text-3xl font-black text-white">Leads Manager</h2>
                <p className="text-slate-400 text-sm mt-1">Manage consultation requests and applicant data</p>
              </div>

              {/* Status Filters */}
              <div className="flex items-center gap-2 bg-slate-900 border border-slate-800 p-1.5 rounded-xl w-full max-w-full overflow-x-auto pb-2 no-scrollbar whitespace-nowrap self-start">
                {['all', 'new', 'contacted', 'in_progress', 'completed'].map(status => (
                  <button
                    key={status}
                    onClick={() => setLeadsFilter(status)}
                    className={`flex-shrink-0 px-4 py-2.5 min-h-[44px] rounded-lg text-sm font-bold capitalize transition-all cursor-pointer ${
                      leadsFilter === status
                        ? "bg-primary text-white shadow-md"
                        : "text-slate-400 hover:text-white"
                    }`}
                  >
                    {status.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </div>

            {/* Search bar */}
            <div className="flex gap-4">
              <div className="relative flex-1">
                <span className="material-symbols-outlined absolute left-3 top-3.5 text-slate-500 text-lg">search</span>
                <input
                  type="text"
                  value={leadsSearch}
                  onChange={(e) => setLeadsSearch(e.target.value)}
                  placeholder="Search leads by name, email, phone, country, service..."
                  className="w-full pl-10 pr-4 py-3 bg-slate-900 border border-slate-800 rounded-xl text-white text-sm focus:outline-none focus:ring-1 focus:ring-primary focus:border-transparent"
                />
              </div>
            </div>

            {/* Table */}
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 overflow-hidden">
              <div className="hidden md:block w-full overflow-x-auto">
                <table className="w-full min-w-[640px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/80 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-3.5 pl-6">Client</th>
                      <th className="px-4 py-3.5">Contact</th>
                      <th className="px-4 py-3.5">Preferences</th>
                      <th className="px-4 py-3.5">Date</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5 pr-6 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-sm text-slate-300">
                    {filteredLeads.length === 0 ? (
                      <tr>
                        <td colSpan="6" className="p-8 text-center text-slate-500">
                          No leads matching filters found.
                        </td>
                      </tr>
                    ) : (
                      filteredLeads.map(lead => (
                        <tr key={lead.id} className="hover:bg-slate-800/20 transition-colors">
                          <td className="px-4 py-3.5 pl-6">
                            <p className="font-bold text-white text-base">{lead.name}</p>
                            <span className="text-sm text-slate-500">ID: {lead.id}</span>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="text-slate-300 whitespace-nowrap">{lead.phone}</p>
                            <p className="text-slate-500 text-sm truncate max-w-[140px] sm:max-w-none">{lead.email}</p>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="text-slate-300">Service: {lead.service_interest || 'N/A'}</p>
                            <p className="text-slate-500 text-sm">Country: {lead.country_interest || 'N/A'}</p>
                          </td>
                          <td className="px-4 py-3.5">
                            <p className="text-slate-300">{lead.preferred_date || 'N/A'}</p>
                            <p className="text-slate-500 text-sm">{lead.preferred_time || 'N/A'}</p>
                          </td>
                          <td className="px-4 py-3.5">
                            <div className={`relative inline-flex items-center justify-center gap-1.5 min-w-[105px] px-3 py-1 rounded-full text-xs font-semibold transition-colors ${
                              lead.status === 'new' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25' :
                              lead.status === 'contacted' ? 'bg-blue-500/15 text-blue-400 border border-blue-500/25' :
                              lead.status === 'in_progress' ? 'bg-amber-500/15 text-amber-400 border border-amber-500/25' :
                              'bg-purple-500/15 text-purple-400 border border-purple-500/25'
                            }`}>
                              <span>{lead.status.replace('_', ' ')}</span>
                              <span className="material-symbols-outlined w-3.5 h-3.5 flex-shrink-0 text-current rotate-90 pointer-events-none">chevron_right</span>
                              <select
                                aria-label={`Update pipeline status for ${lead.name || 'lead'}`}
                                value={lead.status}
                                disabled={actionLoading}
                                onChange={(e) => handleUpdateLeadStatus(lead.id, e.target.value, lead.version)}
                                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer outline-none"
                              >
                                <option value="new">New</option>
                                <option value="contacted">Contacted</option>
                                <option value="in_progress">In Progress</option>
                                <option value="completed">Completed</option>
                              </select>
                            </div>
                          </td>
                          <td className="p-4 pr-6 text-right space-x-2">
                            <button
                              onClick={() => {
                                setSelectedItem(lead);
                                setActiveModal("lead_details");
                              }}
                              className="w-11 h-11 flex items-center justify-center text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-all cursor-pointer"
                            >
                              <span className="material-symbols-outlined text-lg">visibility</span>
                            </button>
                            {isSuperAdmin && (<button
                              onClick={() => handleDeleteLead(lead.id)}
                              disabled={actionLoading}
                              className="w-11 h-11 flex items-center justify-center text-red-400 hover:text-red-300 rounded-lg hover:bg-red-950/20 transition-all cursor-pointer disabled:opacity-40"
                            >
                              <span className="material-symbols-outlined text-lg">delete</span>
                            </button>)}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
              {/* Mobile: stacked lead cards (no horizontal scrolling) */}
              <div className="md:hidden divide-y divide-slate-800/60">
                {filteredLeads.length === 0 ? (
                  <p className="p-8 text-center text-slate-500 text-sm">No leads matching filters found.</p>
                ) : filteredLeads.map(lead => (
                  <div key={lead.id} className="p-4 space-y-3 border-b border-slate-800/60 last:border-b-0">
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-bold text-white truncate">{lead.name}</p>
                        <span className="text-xs text-slate-500">ID: {lead.id}</span>
                      </div>
                      <div className="flex-shrink-0">
                        <select
                          aria-label={`Update pipeline status for ${lead.name || 'lead'}`}
                          value={lead.status}
                          disabled={actionLoading}
                          onChange={(e) => handleUpdateLeadStatus(lead.id, e.target.value, lead.version)}
                          className={`inline-flex items-center justify-center gap-1.5 min-w-[105px] px-3 py-1 rounded-full text-xs font-semibold capitalize cursor-pointer transition-colors ${
                            lead.status === 'new' ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25' :
                            lead.status === 'contacted' ? 'bg-blue-500/15 text-blue-400 border border-blue-500/25' :
                            lead.status === 'in_progress' ? 'bg-amber-500/15 text-amber-400 border border-amber-500/25' :
                            'bg-purple-500/15 text-purple-400 border border-purple-500/25'
                          }`}
                        >
                          <option value="new">New</option>
                          <option value="contacted">Contacted</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                        </select>
                      </div>
                    </div>
                    <div className="space-y-1 text-sm">
                      <p className="text-slate-300">{lead.phone}</p>
                      <p className="text-slate-500 truncate">{lead.email}</p>
                      <p className="text-slate-400">Service: {lead.service_interest || 'N/A'}</p>
                      <p className="text-slate-400">Country: {lead.country_interest || 'N/A'}</p>
                    </div>
                    <div className="flex items-center justify-between pt-3 border-t border-slate-800/60">
                      <div className="text-sm text-slate-400">
                        {lead.preferred_date || 'N/A'}
                        {lead.preferred_time && <span className="block text-xs text-slate-500">{lead.preferred_time}</span>}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => { setSelectedItem(lead); setActiveModal("lead_details"); }}
                          aria-label={`View details for ${lead.name || 'lead'}`}
                          className="w-11 h-11 flex items-center justify-center text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition-all cursor-pointer"
                        >
                          <span className="material-symbols-outlined text-xl">visibility</span>
                        </button>
                        {isSuperAdmin && (
                          <button
                            onClick={() => handleDeleteLead(lead.id)}
                            disabled={actionLoading}
                            aria-label={`Delete ${lead.name || 'lead'}`}
                            className="w-11 h-11 flex items-center justify-center text-red-400 hover:text-red-300 rounded-lg hover:bg-red-950/20 transition-all cursor-pointer disabled:opacity-40"
                          >
                            <span className="material-symbols-outlined text-xl">delete</span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB: SERVICES */}
        {activeTab === "services" && (
          <div className="space-y-8 animate-fadeIn">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h2 className="text-3xl font-black text-white">Services Manager</h2>
                <p className="text-slate-400 text-sm mt-1">Add, update, or remove services from the homepage</p>
              </div>
              <button
                onClick={() => {
                  setSelectedItem({ title: "", icon: "school", description: "", display_order: services.length + 1 });
                  setActiveModal("service");
                }}
                className="w-full sm:w-auto px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30 transition cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">add</span>
                Add Service
              </button>
            </div>

            {/* Services Cards Grid */}
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
              {services.map(service => (
                <div key={service.id} className="bg-slate-900 border border-slate-800 p-6 rounded-2xl flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <div className="flex justify-between items-start">
                      <div className="w-12 h-12 bg-primary/10 rounded-xl flex items-center justify-center text-primary">
                        <span className="material-symbols-outlined text-2xl">{service.icon}</span>
                      </div>
                      <span className="text-slate-500 font-bold text-sm">Order: {service.display_order}</span>
                    </div>
                    <div>
                      <h4 className="font-bold text-lg text-white">{service.title}</h4>
                      <p className="text-slate-400 text-sm mt-2 line-clamp-3 leading-relaxed">{service.description}</p>
                    </div>
                  </div>
                  <div className="flex gap-2 border-t border-slate-800/60 pt-4">
                    <button
                      onClick={() => {
                        setSelectedItem(service);
                        setActiveModal("service");
                      }}
                      className="flex-1 bg-slate-800 text-white py-2 rounded-lg text-sm font-bold hover:bg-slate-750 transition-all cursor-pointer"
                    >
                      Edit
                    </button>
                    {isSuperAdmin && (<button
                      onClick={() => handleDeleteItem("service", service.id)}
                      className="px-3 bg-red-950/20 text-red-400 border border-red-500/10 py-2 rounded-lg text-sm font-bold hover:bg-red-950/40 hover:text-red-300 transition-all cursor-pointer"
                    >
                      Delete
                    </button>)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: COUNTRIES (DESTINATIONS) */}
        {activeTab === "countries" && (
          <div className="space-y-8 animate-fadeIn">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h2 className="text-3xl font-black text-white">Study Destinations</h2>
                <p className="text-slate-400 text-sm mt-1">Manage countries, flag icons, visa costs, and courses</p>
              </div>
              <button
                onClick={() => {
                  setSelectedItem({ name: "", flag_url: "🗺️", image_url: "", route: "/destination/new", description: "", cost_info: "", visa_info: "", popular_courses: [], is_active: true, display_order: countries.length + 1 });
                  setActiveModal("country");
                }}
                className="w-full sm:w-auto px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30 transition cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">add</span>
                Add Country
              </button>
            </div>

            {/* Countries Grid */}
            <div className="grid md:grid-cols-2 gap-6">
              {countries.map(country => (
                <div key={country.id} className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden flex flex-col md:flex-row h-auto">
                  <div className="w-full md:w-40 shrink-0 bg-slate-800 relative h-48 md:h-auto">
                    <img src={country.image_url} alt={country.name} className="w-full h-full object-cover" />
                    <span className="absolute top-3 left-3 text-3xl bg-slate-950/50 p-1 rounded backdrop-blur">{country.flag_url}</span>
                  </div>
                  <div className="flex-1 p-6 flex flex-col justify-between gap-4">
                    <div>
                      <div className="flex justify-between items-center">
                        <h4 className="font-bold text-xl text-white flex items-center gap-2">
                          {country.name}
                          {!country.is_active && (
                            <span className="text-[14px] bg-red-950/50 border border-red-500/20 text-red-400 px-2 py-0.5 rounded-full uppercase">Inactive</span>
                          )}
                        </h4>
                        <span className="text-slate-500 text-sm">Order: {country.display_order}</span>
                      </div>
                      <p className="text-slate-400 text-sm mt-2 line-clamp-2 leading-relaxed">{country.description}</p>
                      
                      <div className="mt-3 grid grid-cols-2 gap-2 text-slate-500 text-sm border-t border-slate-800/60 pt-3">
                        <div>
                          <p className="font-semibold text-slate-400">Cost:</p>
                          <p className="line-clamp-1">{country.cost_info || 'N/A'}</p>
                        </div>
                        <div>
                          <p className="font-semibold text-slate-400">Visa:</p>
                          <p className="line-clamp-1">{country.visa_info || 'N/A'}</p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-auto border-t border-slate-800 p-4 flex items-center justify-end gap-2.5">
                      <button
                        onClick={() => {
                          setSelectedItem(country);
                          setActiveModal("country");
                        }}
                        className="flex-1 min-h-[40px] px-4 bg-slate-800 text-white rounded-lg text-sm font-bold hover:bg-slate-750 transition-all cursor-pointer"
                      >
                        Edit
                      </button>
                      {isSuperAdmin && (<button
                        onClick={() => handleDeleteItem("country", country.id)}
                        className="min-h-[40px] px-4 bg-red-950/20 text-red-400 border border-red-500/10 rounded-lg text-sm font-bold hover:bg-red-950/40 hover:text-red-300 transition-all cursor-pointer"
                      >
                        Delete
                      </button>)}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: TESTIMONIALS */}
        {activeTab === "testimonials" && (
          <div className="space-y-8 animate-fadeIn">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-6">
              <div>
                <h2 className="text-3xl font-black text-white">Testimonials</h2>
                <p className="text-slate-400 text-sm mt-1">Review student quotes and success stories</p>
              </div>
              <button
                onClick={() => {
                  setSelectedItem({ student_name: "", photo_url: "", university: "", country: "", quote: "", rating: 5, is_featured: true });
                  setActiveModal("testimonial");
                }}
                className="w-full sm:w-auto px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30 transition cursor-pointer"
              >
                <span className="material-symbols-outlined text-base">add</span>
                Add Review
              </button>
            </div>

            {/* Testimonials List */}
            <div className="grid md:grid-cols-2 gap-6">
              {testimonials.map(testimonial => (
                <div key={testimonial.id} className="bg-slate-900 border border-slate-800 p-6 rounded-2xl flex flex-col justify-between gap-6">
                  <div className="space-y-4">
                    <div className="flex justify-between items-center gap-2">
                      <div className="flex items-center gap-3 min-w-0">
                        <TestimonialAvatar name={testimonial.student_name} src={testimonial.photo_url} className="w-12 h-12" />
                        <div className="min-w-0">
                          <h4 className="font-bold text-base text-white truncate">{testimonial.student_name}</h4>
                          <span className="text-sm text-slate-500 truncate block">{testimonial.university}, {testimonial.country}</span>
                        </div>
                      </div>
                      {testimonial.is_featured ? (
                        <span className="text-[13px] bg-amber-500/10 border border-amber-500/20 text-amber-400 px-2.5 py-0.5 rounded-full font-bold uppercase shrink-0">Live</span>
                      ) : (
                        <span className="text-[13px] bg-slate-800 border border-slate-700 text-slate-400 px-2.5 py-0.5 rounded-full font-bold uppercase shrink-0">Hidden</span>
                      )}
                    </div>
                    <StarRating rating={testimonial.rating} className="w-4 h-4" />
                    <p className="text-slate-400 text-sm italic leading-relaxed break-words">&ldquo;{testimonial.quote}&rdquo;</p>
                  </div>

                  <div className="flex gap-2 border-t border-slate-800/60 pt-4">
                    <button
                      onClick={() => handleToggleTestimonial(testimonial)}
                      className={`px-3 py-2 rounded-lg text-sm font-bold transition-all cursor-pointer ${
                        testimonial.is_featured
                          ? "bg-slate-800 text-slate-300 hover:bg-slate-750 hover:text-red-300"
                          : "bg-emerald-950/40 text-emerald-400 border border-emerald-500/20 hover:bg-emerald-900/40"
                      }`}
                    >
                      {testimonial.is_featured ? "Hide" : "Publish"}
                    </button>
                    <button
                      onClick={() => {
                        setSelectedItem(testimonial);
                        setActiveModal("testimonial");
                      }}
                      className="flex-1 bg-slate-800 text-white py-2 rounded-lg text-sm font-bold hover:bg-slate-750 transition-all cursor-pointer"
                    >
                      Edit
                    </button>
                    {isSuperAdmin && (<button
                      onClick={() => handleDeleteItem("testimonial", testimonial.id)}
                      className="px-3 bg-red-950/20 text-red-400 border border-red-500/10 py-2 rounded-lg text-sm font-bold hover:bg-red-950/40 hover:text-red-300 transition-all cursor-pointer"
                    >
                      Delete
                    </button>)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB: POP-UP ANNOUNCEMENT */}
        {activeTab === "popup" && (
          <PopupAnnouncement showToast={showToast} confirmAction={confirmAction} isSuperAdmin={isSuperAdmin} />
        )}

        {/* TAB: SITE SETTINGS */}
        {activeTab === "settings" && (
          <div className="space-y-8 animate-fadeIn">
            <div>
              <h2 className="text-3xl font-black text-white">Site Settings</h2>
              <p className="text-slate-400 text-sm mt-1">Configure global statistics cards featured on the homepage</p>
            </div>

            <form onSubmit={handleSaveSettings} className="bg-slate-900 border border-slate-800 p-8 rounded-2xl max-w-2xl space-y-6">
              <div className="grid sm:grid-cols-2 gap-6">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Partner Universities</label>
                  <input
                    type="text"
                    required
                    value={settings.partner_universities || ""}
                    onChange={(e) => setSettings(prev => ({ ...prev, partner_universities: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    placeholder="e.g. 500+"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Visa Success Rate</label>
                  <input
                    type="text"
                    required
                    value={settings.visa_success_rate || ""}
                    onChange={(e) => setSettings(prev => ({ ...prev, visa_success_rate: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    placeholder="e.g. 98%"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Students Placed</label>
                  <input
                    type="text"
                    required
                    value={settings.students_placed || ""}
                    onChange={(e) => setSettings(prev => ({ ...prev, students_placed: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    placeholder="e.g. 15K+"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Years of Experience</label>
                  <input
                    type="text"
                    required
                    value={settings.years_experience || ""}
                    onChange={(e) => setSettings(prev => ({ ...prev, years_experience: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    placeholder="e.g. 12+"
                  />
                </div>
              </div>

              <div className="border-t border-slate-850 pt-6 flex justify-end">
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="bg-primary text-white px-6 py-3.5 rounded-xl font-bold text-sm hover:bg-primary/90 transition-all flex items-center gap-2 cursor-pointer shadow-lg shadow-primary/20"
                >
                  <span className="material-symbols-outlined text-base">save</span>
                  Save Settings Statistics
                </button>
              </div>
            </form>

            {/* --- Background Images --- */}
            <div className="bg-slate-900 border border-slate-800 p-8 rounded-2xl">
              <h3 className="text-2xl font-black text-white">Background Images</h3>
              <p className="text-slate-400 text-sm mt-1 mb-6">
                Change the hero background picture of each page. Uploads are
                auto-resized to 2560&times;1440. Leave empty to use the default.
              </p>
              <div className="grid md:grid-cols-2 gap-6">
                {BACKGROUND_SLOTS.map((slot) => (
                  <div key={slot.key} className="border border-slate-800 rounded-xl p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                        {slot.label}
                      </label>
                      {bgSaved[slot.key] && (
                        <span className="text-emerald-400 text-sm font-bold">Saved &#10003;</span>
                      )}
                    </div>
                    <img
                      src={settings[slot.key] || slot.fallback}
                      alt={slot.label}
                      className="w-full h-28 object-cover rounded-lg border border-slate-800"
                    />
                    <input
                      type="text"
                      value={settings[slot.key] || ""}
                      onChange={(e) =>
                        setSettings((prev) => ({ ...prev, [slot.key]: e.target.value }))
                      }
                      onBlur={(e) => {
                        if (e.target.value !== (settings[slot.key] || "")) {
                          handleBgSave(slot.key, e.target.value);
                        }
                      }}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                      placeholder={slot.fallback}
                    />
                    <UploadButton
                      label="Upload Background (auto-resize 2560×1440)"
                      slug="background"
                      targetW={2560}
                      targetH={1440}
                      onUploaded={(url) => handleBgSave(slot.key, url)}
                    />
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB: ACCOUNT SETTINGS (own profile — all roles) */}
        {activeTab === "account" && (
          <div className="space-y-8 animate-fadeIn">
            <div>
              <h2 className="text-3xl font-black text-white">Account Settings</h2>
              <p className="text-slate-400 text-sm mt-1 mb-6">
                Manage your own login email and password.
              </p>
            </div>

            <div className="grid lg:grid-cols-2 gap-8">
              {/* Form 1: Update email */}
              <form
                onSubmit={handleProfileEmail}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
              >
                <h3 className="font-bold text-white flex items-center gap-2"><UserCircle2 className="w-5 h-5 text-primary" /> Update Email Address</h3>
                <p className="text-slate-400 text-sm">This is the address you use to sign in.</p>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Current Email</label>
                  <input
                    type="text"
                    disabled
                    value={auth.user?.email || ""}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-slate-400 cursor-not-allowed"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">New Email Address</label>
                  <input
                    type="email"
                    required
                    value={profileEmailForm.new_email}
                    onChange={(e) => setProfileEmailForm(prev => ({ ...prev, new_email: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    placeholder="e.g. you@headeducare.com"
                  />
                </div>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="sol-btn w-full justify-center disabled:opacity-50"
                >
                  Save Email
                </button>
              </form>

              {/* Form 2: Change password */}
              <form
                onSubmit={handleProfilePassword}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
              >
                <h3 className="font-bold text-white flex items-center gap-2"><ShieldCheck className="w-5 h-5 text-primary" /> Change Password</h3>
                <p className="text-slate-400 text-sm">Changing your password signs out your other devices.</p>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Current Password</label>
                  <input
                    type="password"
                    required
                    value={profilePwForm.current_password}
                    onChange={(e) => setProfilePwForm(prev => ({ ...prev, current_password: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">New Password (min 8 chars)</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={profilePwForm.new_password}
                    onChange={(e) => setProfilePwForm(prev => ({ ...prev, new_password: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Confirm New Password</label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={profilePwForm.confirm_password}
                    onChange={(e) => setProfilePwForm(prev => ({ ...prev, confirm_password: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="sol-btn w-full justify-center disabled:opacity-50"
                >
                  Update Password
                </button>
              </form>
            </div>
          </div>
        )}

        {/* TAB: USER MANAGEMENT (admin only) */}
        {activeTab === "users" && isSuperAdmin && (
          <div className="space-y-8 animate-fadeIn">
            <div>
              <h2 className="text-3xl font-black text-white">User Management</h2>
              <p className="text-slate-400 text-sm mt-1 mb-6">
                Create staff accounts and reset passwords. Staff can manage content
                and leads but cannot delete data or change site settings.
              </p>
            </div>

            <div className="space-y-8">
              {/* Create account */}
              <form
                onSubmit={handleCreateUser}
                className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
              >
                <h3 className="font-bold text-white flex items-center gap-2"><UserCog className="w-5 h-5 text-primary" /> Create New Account</h3>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Full Name</label>
                  <input
                    type="text"
                    name="full_name"
                    value={userForm.full_name}
                    onChange={(e) => setUserForm(prev => ({ ...prev, full_name: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    placeholder="e.g. Maliha Rahman"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Email Address</label>
                  <input
                    type="email"
                    name="email"
                    required
                    value={userForm.email}
                    onChange={(e) => setUserForm(prev => ({ ...prev, email: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    placeholder="e.g. counselor@headeducare.com"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Password (min 6 chars)</label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={userForm.password}
                    onChange={(e) => setUserForm(prev => ({ ...prev, password: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Role</label>
                  <select
                    value={userForm.role}
                    onChange={(e) => setUserForm(prev => ({ ...prev, role: e.target.value }))}
                    className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                  >
                    <option value="super_admin">Super Admin — full access</option>
                    <option value="counselor">Counselor — leads + content, no deletes</option>
                    <option value="editor">Editor — content only</option>
                  </select>
                </div>
                <button
                  type="submit"
                  disabled={actionLoading}
                  className="sol-btn w-full justify-center disabled:opacity-50"
                >
                  Create Account
                </button>
              </form>
            </div>

            {/* Accounts list */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="w-full overflow-x-auto">
                <table className="w-full min-w-[640px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/80 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-3.5 pl-6">Name</th>
                      <th className="px-4 py-3.5">Email Address</th>
                      <th className="px-4 py-3.5">Role</th>
                      <th className="px-4 py-3.5">Status</th>
                      <th className="px-4 py-3.5">Created</th>
                      <th className="p-4 pr-6 text-center">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-sm text-slate-300">
                    {Array.isArray(users) && users.length > 0 ? users.map(u => (
                      <tr key={u.id} className="hover:bg-slate-800/20 transition-colors">
                        <td className="p-4 pl-6 font-bold text-white">{u.full_name || u.username}</td>
                        <td className="px-4 py-3.5">
                          <span className="text-slate-300">{u.email}</span>
                          {u.id === auth.user?.id && <span className="ml-2 text-xs text-emerald-400">(you)</span>}
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${u.role === 'super_admin' ? 'bg-purple-400 text-slate-950' : u.role === 'counselor' ? 'bg-blue-400 text-slate-950' : 'bg-emerald-400 text-slate-950'}`}>
                            {u.role === 'super_admin' ? 'Super Admin' : u.role === 'counselor' ? 'Counselor' : 'Editor'}
                          </span>
                        </td>
                        <td className="px-4 py-3.5">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${(u.is_active ? 'bg-emerald-500/20 text-emerald-400' : 'bg-red-500/20 text-red-400')}`}>
                            {u.is_active ? 'Active' : 'Disabled'}
                          </span>
                        </td>
                        <td className="p-4 text-slate-400">{(u.created_at || '').slice(0, 10)}</td>
                        <td className="p-4 text-center">
                          {u.id !== auth.user?.id && (
                            <button
                              onClick={() => handleDeleteUser(u.id, u.full_name || u.username)}
                              disabled={actionLoading}
                              aria-label={`Delete ${u.full_name || u.username}`}
                              className="w-11 h-11 inline-flex items-center justify-center text-red-400 hover:text-red-300 rounded-lg hover:bg-red-950/20 transition-all cursor-pointer disabled:opacity-40"
                            >
                              <span className="material-symbols-outlined text-xl">delete</span>
                            </button>
                          )}
                        </td>

                      </tr>
                    )) : (
                    <tr><td colSpan="5" className="p-8 text-center text-slate-500">No user accounts found.</td></tr>
                  )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB: ACTIVITY LOG (admin only) */}
        {activeTab === "audit" && isSuperAdmin && (
          <div className="space-y-8 animate-fadeIn">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 mb-6">
              <div>
                <h2 className="text-3xl font-black text-white">Activity Log</h2>
                <p className="text-slate-400 text-sm mt-1">
                  Every login, content change, and lead action — newest first (last 200).
                </p>
              </div>
              <button
                onClick={() => loadAuditLog()}
                className="w-full sm:w-auto px-4 py-2.5 bg-blue-600 hover:bg-blue-500 text-white text-sm font-semibold rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-blue-900/30 transition cursor-pointer"
              >
                Refresh
              </button>
            </div>
            <div className="rounded-2xl border border-slate-800 bg-slate-900/50 overflow-hidden">
              <div className="hidden md:block w-full overflow-x-auto">
                <table className="w-full min-w-[640px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-800 bg-slate-900/80 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-4 py-3.5 pl-6">Time</th>
                      <th className="px-4 py-3.5">User</th>
                      <th className="px-4 py-3.5">Action</th>
                      <th className="px-4 py-3.5 pr-6">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60 text-sm text-slate-300">
                    {auditLog.length === 0 ? (
                      <tr><td colSpan="4" className="p-8 text-center text-slate-500">No activity recorded yet.</td></tr>
                    ) : auditLog.map(entry => (
                      <tr key={entry.id} className="hover:bg-slate-800/20 transition-colors">
                        <td className="p-4 pl-6 text-slate-400 whitespace-nowrap">{(entry.created_at || '').replace('T', ' ').slice(0, 19)}</td>
                        <td className="p-4 font-bold text-white truncate max-w-[140px] sm:max-w-none">{entry.username}</td>
                        <td className="px-4 py-3.5">
                          <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                            String(entry.action).includes('delete') ? 'bg-red-400 text-slate-950' :
                            String(entry.action).includes('login') ? 'bg-blue-400 text-slate-950' :
                            String(entry.action).includes('user.') ? 'bg-purple-400 text-slate-950' :
                            'bg-emerald-400 text-slate-950'
                          }`}>
                            {entry.action}
                          </span>
                        </td>
                        <td className="p-4 text-slate-400">
                          {entry.entity ? `${entry.entity}#${entry.entity_id} ` : ''}
                          <span className="text-slate-500">{entry.detail || ''}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile: stacked activity cards */}
              <div className="md:hidden divide-y divide-slate-800/60">
                {auditLog.length === 0 ? (
                  <p className="p-8 text-center text-slate-500 text-sm">No activity recorded yet.</p>
                ) : auditLog.map(entry => (
                  <div key={entry.id} className="p-4 space-y-2 border-b border-slate-800/60 last:border-b-0">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs text-slate-400 whitespace-nowrap">{(entry.created_at || '').replace('T', ' ').slice(0, 19)}</span>
                      <span className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                        String(entry.action).includes('delete') ? 'bg-red-400 text-slate-950' :
                        String(entry.action).includes('login') ? 'bg-blue-400 text-slate-950' :
                        String(entry.action).includes('user.') ? 'bg-purple-400 text-slate-950' :
                        'bg-emerald-400 text-slate-950'
                      }`}>
                        {entry.action}
                      </span>
                    </div>
                    <p className="font-bold text-white text-sm truncate">{entry.username}</p>
                    <p className="text-xs text-slate-500">
                      {entry.entity ? `${entry.entity}#${entry.entity_id} ` : ''}
                      <span>{entry.detail || ''}</span>
                    </p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </main>
      </TabErrorBoundary>

      {/* Toast stack + confirmation modal (outside the boundary so they always render) */}
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      <ConfirmDialog state={confirmState} onClose={() => setConfirmState(null)} />

      {/* OTP verification modal (email change) */}
      {otpModal && (
        <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 max-w-md w-full shadow-2xl">
            <div className="text-center mb-6">
              <span className="w-12 h-12 rounded-full mx-auto mb-4 flex items-center justify-center bg-blue-500/10 text-blue-400">
                <MailCheck className="w-6 h-6" />
              </span>
              <h3 className="font-bold text-white text-lg">Verify Your New Email</h3>
              <p className="text-slate-400 text-sm mt-1">
                Enter the 6-digit code sent to{" "}
                <span className="text-white font-semibold">{otpModal.newEmail}</span>
              </p>
            </div>

            {otpMsg.text && (
              <div className={`mb-4 p-3 rounded-xl text-sm ${
                otpMsg.type === "success" ? "bg-emerald-950/50 border border-emerald-500/30 text-emerald-200" : "bg-red-950/50 border border-red-500/30 text-red-200"
              }`}>
                {otpMsg.text}
              </div>
            )}

            <form onSubmit={handleVerifyEmailChange} className="space-y-5">
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                required
                autoFocus
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-3 text-center text-2xl font-bold tracking-[0.5em] text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                placeholder="000000"
              />
              <button
                type="submit"
                disabled={actionLoading || otpCode.length !== 6}
                className="w-full sol-btn justify-center disabled:opacity-50"
              >
                Verify & Update Email
              </button>
              <div className="flex items-center justify-between text-sm">
                <button
                  type="button"
                  onClick={handleResendOtp}
                  disabled={actionLoading}
                  className="text-[#7fb2dd] hover:text-white hover:underline transition-colors cursor-pointer disabled:opacity-50"
                >
                  Resend code
                </button>
                <button
                  type="button"
                  onClick={() => setOtpModal(null)}
                  className="text-slate-400 hover:text-white transition-colors cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <p className="text-xs text-slate-500 text-center">The code expires in 10 minutes.</p>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL DIALOGS --- */}
      {activeModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/65 backdrop-blur-sm" onClick={() => setActiveModal(null)} />
          
          <div className="relative bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-xl max-h-[85vh] overflow-y-auto z-10 shadow-2xl p-6 md:p-8 animate-popIn">
            <button onClick={() => setActiveModal(null)} className="absolute top-4 right-4 text-slate-400 hover:text-white transition-colors cursor-pointer">
              <span className="material-symbols-outlined">close</span>
            </button>

            {/* MODAL: ADD CONTACT */}
            {activeModal === "contact" && selectedItem && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveContact(selectedItem);
                }}
                className="space-y-6"
              >
                <h3 className="text-2xl font-black text-white">Add Contact</h3>
                <p className="text-slate-400 text-sm -mt-4">
                  The contact is added to the Contacts list and automatically
                  becomes a new lead in Lead Management.
                </p>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={selectedItem.name}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, name: e.target.value }))}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                      placeholder="e.g. John Doe"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Email *</label>
                      <input
                        type="email"
                        required
                        value={selectedItem.email}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, email: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="your@email.com"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Phone *</label>
                      <input
                        type="tel"
                        required
                        value={selectedItem.phone}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, phone: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="+880 1XXX XXXXXX"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Country of Interest</label>
                      <input
                        type="text"
                        value={selectedItem.country_interest || ""}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, country_interest: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="e.g. Canada"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Service Interest</label>
                      <input
                        type="text"
                        value={selectedItem.service_interest || ""}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, service_interest: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="e.g. Study Abroad"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Message / Notes</label>
                    <textarea
                      rows="3"
                      value={selectedItem.message || ""}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, message: e.target.value }))}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition resize-none"
                      placeholder="Any notes about this contact..."
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-slate-850 pt-6">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-5 py-2.5 bg-slate-800 hover:bg-slate-750 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-5 py-2.5 bg-primary text-white font-bold rounded-xl text-sm hover:bg-primary/90 transition-all cursor-pointer"
                  >
                    Add Contact
                  </button>
                </div>
              </form>
            )}

            {/* MODAL: LEAD DETAILS */}
            {activeModal === "lead_details" && selectedItem && (
              <div className="space-y-6">
                <div>
                  <span className="text-[14px] bg-primary/20 text-primary border border-primary/30 px-2.5 py-0.5 rounded-full font-bold uppercase">Lead File</span>
                  <h3 className="text-2xl font-black text-white mt-2">{selectedItem.name}</h3>
                  <p className="text-slate-400 text-sm">Received: {new Date(selectedItem.created_at).toLocaleString()}</p>
                </div>

                <div className="grid grid-cols-2 gap-6 text-sm border-t border-b border-slate-800 py-6">
                  <div>
                    <p className="text-slate-500 font-bold uppercase tracking-wider text-sm">Email</p>
                    <p className="text-white mt-1 select-all">{selectedItem.email}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 font-bold uppercase tracking-wider text-sm">Phone</p>
                    <p className="text-white mt-1 select-all">{selectedItem.phone}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 font-bold uppercase tracking-wider text-sm">Country Interest</p>
                    <p className="text-white mt-1">{selectedItem.country_interest || 'Not specified'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 font-bold uppercase tracking-wider text-sm">Service Interest</p>
                    <p className="text-white mt-1">{selectedItem.service_interest || 'Not specified'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 font-bold uppercase tracking-wider text-sm">Contact Preference</p>
                    <p className="text-white mt-1">{selectedItem.preferred_contact || 'Not specified'}</p>
                  </div>
                  <div>
                    <p className="text-slate-500 font-bold uppercase tracking-wider text-sm">Session Slot</p>
                    <p className="text-white mt-1">
                      {selectedItem.preferred_date ? `${selectedItem.preferred_date} @ ` : ''}
                      {selectedItem.preferred_time || 'Any slot'}
                    </p>
                  </div>
                </div>

                <div>
                  <p className="text-slate-500 font-bold uppercase tracking-wider text-sm">Message</p>
                  <p className="text-slate-300 mt-2 bg-slate-950 p-4 rounded-xl text-sm leading-relaxed border border-slate-850 max-h-40 overflow-y-auto">
                    {selectedItem.message || 'No custom message.'}
                  </p>
                </div>

                <div className="flex justify-between items-center gap-4">
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-slate-400">Pipeline Status:</span>
                    <select
                      aria-label="Pipeline status for the selected lead"
                      value={selectedItem.status}
                      disabled={actionLoading}
                      onChange={(e) => handleUpdateLeadStatus(selectedItem.id, e.target.value, selectedItem.version)}
                      className="px-3 py-1.5 bg-slate-950 text-white rounded-lg text-sm font-bold border border-slate-800 outline-none capitalize cursor-pointer"
                    >
                      <option value="new">New</option>
                      <option value="contacted">Contacted</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                    </select>
                  </div>

                  {isSuperAdmin && (<button
                    onClick={() => handleDeleteLead(selectedItem.id)}
                    className="bg-red-950/20 text-red-400 border border-red-500/10 px-4 py-2 rounded-xl text-sm font-bold hover:bg-red-950/40 hover:text-red-300 transition-all cursor-pointer"
                  >
                    Delete Lead
                  </button>)}
                </div>
              </div>
            )}

            {/* MODAL: SERVICE FORM */}
            {activeModal === "service" && selectedItem && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveItem('service', selectedItem);
                }}
                className="space-y-6"
              >
                <h3 className="text-2xl font-black text-white">{selectedItem.id ? "Edit Service" : "Add Service"}</h3>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Service Title</label>
                    <input
                      type="text"
                      required
                      value={selectedItem.title}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, title: e.target.value }))}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                      placeholder="e.g. Study Abroad Guidance"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Icon ID (Material Icon)</label>
                      <input
                        type="text"
                        required
                        value={selectedItem.icon}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, icon: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="e.g. school, public, work"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Display Order</label>
                      <input
                        type="number"
                        required
                        value={selectedItem.display_order}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, display_order: parseInt(e.target.value) }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Description</label>
                    <textarea
                      required
                      rows="4"
                      value={selectedItem.description}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, description: e.target.value }))}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition resize-none"
                      placeholder="Enter a brief description of this service..."
                    />
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-slate-850 pt-6">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-5 py-2.5 bg-slate-800 hover:bg-slate-750 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-5 py-2.5 bg-primary text-white font-bold rounded-xl text-sm hover:bg-primary/90 transition-all cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            )}

            {/* MODAL: COUNTRY FORM */}
            {activeModal === "country" && selectedItem && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveItem('country', selectedItem);
                }}
                className="space-y-5"
              >
                <h3 className="text-2xl font-black text-white">{selectedItem.id ? "Edit Destination" : "Add Destination"}</h3>

                <div className="space-y-4 max-h-[60vh] overflow-y-auto pr-2">
                  <div className="grid grid-cols-3 gap-4">
                    <div className="col-span-2">
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Country Name</label>
                      <input
                        type="text"
                        required
                        value={selectedItem.name}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, name: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="e.g. Australia"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Flag Emoji</label>
                      <input
                        type="text"
                        required
                        value={selectedItem.flag_url}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, flag_url: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-center text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="e.g. 🇦🇺"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Slug Route</label>
                      <input
                        type="text"
                        required
                        value={selectedItem.route}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, route: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="e.g. /destination/australia"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Display Order</label>
                      <input
                        type="number"
                        required
                        value={selectedItem.display_order}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, display_order: parseInt(e.target.value) }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Banner Image URL</label>
                    <input
                      type="url"
                      required
                      value={selectedItem.image_url}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, image_url: e.target.value }))}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                      placeholder="https://images.unsplash.com/..."
                    />
                    <UploadButton
                      label="Upload Image (auto-resize 2560×1440)"
                      slug="destination"
                      targetW={2560}
                      targetH={1440}
                      onUploaded={(url) => setSelectedItem(prev => ({ ...prev, image_url: url }))}
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Cost Info</label>
                      <input
                        type="text"
                        value={selectedItem.cost_info}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, cost_info: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="e.g. 20k - 40k AUD/yr"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Visa Info</label>
                      <input
                        type="text"
                        value={selectedItem.visa_info}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, visa_info: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="e.g. Subclass 500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Popular Courses (Comma-separated)</label>
                    <input
                      type="text"
                      value={Array.isArray(selectedItem.popular_courses) ? selectedItem.popular_courses.join(", ") : selectedItem.popular_courses}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, popular_courses: e.target.value }))}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                      placeholder="e.g. IT, Business, Arts"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Short Description</label>
                    <textarea
                      required
                      rows="3"
                      value={selectedItem.description}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, description: e.target.value }))}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition resize-none"
                      placeholder="Provide brief details on study environment..."
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="is_active"
                      checked={selectedItem.is_active}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, is_active: e.target.checked }))}
                      className="w-4 h-4 rounded border-slate-800 bg-slate-950 accent-primary"
                    />
                    <label htmlFor="is_active" className="text-sm font-semibold text-slate-300 cursor-pointer">Active Study Destination</label>
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-slate-850 pt-6">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-5 py-2.5 bg-slate-800 hover:bg-slate-750 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-5 py-2.5 bg-primary text-white font-bold rounded-xl text-sm hover:bg-primary/90 transition-all cursor-pointer"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            )}

            {/* MODAL: TESTIMONIAL FORM */}
            {activeModal === "testimonial" && selectedItem && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSaveItem('testimonial', selectedItem);
                }}
                className="space-y-6"
              >
                <h3 className="text-2xl font-black text-white">{selectedItem.id ? "Edit Testimonial" : "Add Testimonial"}</h3>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Student Name</label>
                    <input
                      type="text"
                      required
                      value={selectedItem.student_name}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, student_name: e.target.value }))}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                      placeholder="e.g. Rahim Ahmed"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">University Name</label>
                      <input
                        type="text"
                        required
                        value={selectedItem.university}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, university: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="e.g. University of Melbourne"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Destination Country</label>
                      <input
                        type="text"
                        required
                        value={selectedItem.country}
                        onChange={(e) => setSelectedItem(prev => ({ ...prev, country: e.target.value }))}
                        className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                        placeholder="e.g. Australia"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Photo URL</label>
                    <input
                      type="url"
                      required
                      value={selectedItem.photo_url}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, photo_url: e.target.value }))}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                      placeholder="https://images.unsplash.com/..."
                    />
                    <UploadButton
                      label="Upload Photo (auto-resize 400×400)"
                      slug="testimonial"
                      targetW={400}
                      targetH={400}
                      onUploaded={(url) => setSelectedItem(prev => ({ ...prev, photo_url: url }))}
                    />
                  </div>

                  <div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="t-rating" className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Rating (1-5)</label>
                        <select
                          id="t-rating"
                          value={selectedItem.rating ?? 5}
                          onChange={(e) => setSelectedItem(prev => ({ ...prev, rating: Number(e.target.value) }))}
                          className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition cursor-pointer"
                        >
                          {[5, 4, 3, 2, 1].map(n => (
                            <option key={n} value={n}>{n} star{n > 1 ? "s" : ""}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Visibility</span>
                        <button
                          type="button"
                          onClick={() => setSelectedItem(prev => ({ ...prev, is_featured: !prev.is_featured }))}
                          className={`w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-sm font-bold transition-all cursor-pointer border ${
                            selectedItem.is_featured
                              ? "bg-emerald-950/40 border-emerald-500/30 text-emerald-400"
                              : "bg-slate-950 border-slate-800 text-slate-400"
                          }`}
                        >
                          <span
                            className={`w-9 h-5 rounded-full relative transition-colors ${
                              selectedItem.is_featured ? "bg-emerald-500" : "bg-slate-700"
                            }`}
                            aria-hidden="true"
                          >
                            <span
                              className={`absolute top-0.5 left-0.5 w-4 h-4 bg-white rounded-full transition-transform ${
                                selectedItem.is_featured ? "translate-x-4" : ""
                              }`}
                            />
                          </span>
                          {selectedItem.is_featured ? "Live on site" : "Hidden"}
                        </button>
                      </div>
                    </div>

                    <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">Quote (Review Text)</label>
                    <textarea
                      required
                      rows="4"
                      value={selectedItem.quote}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, quote: e.target.value }))}
                      className="w-full bg-slate-900/90 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition resize-none"
                      placeholder="Paste student review text here..."
                    />
                  </div>

                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      id="is_featured"
                      checked={selectedItem.is_featured}
                      onChange={(e) => setSelectedItem(prev => ({ ...prev, is_featured: e.target.checked }))}
                      className="w-4 h-4 rounded border-slate-800 bg-slate-950 accent-primary"
                    />
                    <label htmlFor="is_featured" className="text-sm font-semibold text-slate-300 cursor-pointer">Featured (Show on Homepage)</label>
                  </div>
                </div>

                <div className="flex justify-end gap-2 border-t border-slate-850 pt-6">
                  <button
                    type="button"
                    onClick={() => setActiveModal(null)}
                    className="px-5 py-2.5 bg-slate-800 hover:bg-slate-750 text-white font-bold rounded-xl text-sm transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-5 py-2.5 bg-primary text-white font-bold rounded-xl text-sm hover:bg-primary/90 transition-all cursor-pointer"
                  >
                    Save Review
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
