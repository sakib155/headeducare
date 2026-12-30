// Unified API Client for Head Edu Care cPanel Integration
// Handles requests to PHP/MySQL backend with graceful mock fallbacks

const API_BASE = '/api';

// Centeralized Fallback/Mock Data (used if server is offline or not configured yet)
export const FALLBACK_SERVICES = [
  {
    id: "1",
    title: "Study Abroad",
    icon: "school",
    description: "Comprehensive guidance from university selection to application and enrollment at top global institutions in Australia, UK, USA, and Canada.",
    display_order: 1
  },
  {
    id: "2",
    title: "Migration Services",
    icon: "public",
    description: "Expert legal pathways for permanent residency, work permits, and family visas. Our certified agents ensure your application is watertight.",
    display_order: 2
  },
  {
    id: "3",
    title: "Visa Assistance",
    icon: "description",
    description: "High-success rate documentation support and rigorous interview preparation sessions to maximize your chances of approval.",
    display_order: 3
  },
  {
    id: "4",
    title: "Test Preparation",
    icon: "quiz",
    description: "Expert coaching for IELTS, TOEFL, PTE, GRE, GMAT, and SAT with proven score improvement strategies.",
    display_order: 4
  },
  {
    id: "5",
    title: "Career Counseling",
    icon: "work",
    description: "Personalized career guidance to align your education with long-term professional goals worldwide.",
    display_order: 5
  },
  {
    id: "6",
    title: "Scholarship Guidance",
    icon: "emoji_events",
    description: "Identify and apply for scholarships to reduce your financial burden and study at top institutions.",
    display_order: 6
  },
  {
    id: "7",
    title: "US Mentorship",
    icon: "workspace_premium",
    description: "Holistic guidance from experienced liberal arts' graduates and former admissions officers to build standout applications.",
    display_order: 7
  }
];

export const FALLBACK_COUNTRIES = [
  {
    id: "1",
    name: "Australia",
    flag_url: "🇦🇺",
    route: "/destination/australia",
    image_url: "/assets/Australia.jpeg",
    description: "World-class education with excellent post-study work opportunities.",
    cost_info: "20,000 - 45,000 AUD/year",
    visa_info: "Subclass 500 Student Visa",
    popular_courses: ["Business", "IT", "Engineering", "Nursing"],
    is_active: true,
    display_order: 1
  },
  {
    id: "2",
    name: "United Kingdom",
    flag_url: "🇬🇧",
    route: "/destination/uk",
    image_url: "/assets/uk.jpeg",
    description: "Home to the most prestigious universities in the world.",
    cost_info: "15,000 - 35,000 GBP/year",
    visa_info: "Student Route Visa",
    popular_courses: ["Business Management", "Finance", "Law", "Medicine"],
    is_active: true,
    display_order: 2
  },
  {
    id: "3",
    name: "Canada",
    flag_url: "🇨🇦",
    route: "/destination/canada",
    image_url: "https://headeducare.com/uploads/img_6ad51bab9ef446.85638856.jpg",
    description: "Affordable education with excellent immigration pathways.",
    cost_info: "15,000 - 35,000 CAD/year",
    visa_info: "Study Permit",
    popular_courses: ["Computer Science", "Engineering", "MBA", "Hospitality"],
    is_active: true,
    display_order: 3
  },
  {
    id: "4",
    name: "United States",
    flag_url: "🇺🇸",
    route: "/destination/usa",
    image_url: "https://headeducare.com/uploads/img_6ad51b998574c2.46901851.jpg",
    description: "World leader in higher education and research.",
    cost_info: "25,000 - 60,000 USD/year",
    visa_info: "F-1 Student Visa",
    popular_courses: ["STEM", "Data Science", "Business", "Arts"],
    is_active: true,
    display_order: 4
  },
  {
    id: "5",
    name: "New Zealand",
    flag_url: "🇳🇿",
    route: "/destination/new-zealand",
    image_url: "https://headeducare.com/uploads/img_6ad51c1a387d15.61704327.jpg",
    description: "High-quality education with a safe, welcoming environment and up to 3 years post-study work.",
    cost_info: "22,000 - 40,000 NZD/year",
    visa_info: "Student Visa via Immigration New Zealand",
    popular_courses: ["Business", "Engineering", "IT", "Hospitality"],
    is_active: true,
    display_order: 5
  },
  {
    id: "6",
    name: "Ireland",
    flag_url: "🇮🇪",
    route: "/destination/ireland",
    image_url: "https://headeducare.com/uploads/img_6ad51c26b57c97.60743785.jpg",
    description: "Internationally recognized qualifications with a strong job market.",
    cost_info: "10,000 - 30,000 EUR/year",
    visa_info: "Student Visa via Irish Naturalisation and Immigration Service",
    popular_courses: ["Business", "Engineering", "Data Science", "Pharmacy"],
    is_active: true,
    display_order: 6
  },
  {
    id: "7",
    name: "South Korea",
    flag_url: "🇰🇷",
    route: "/destination/korea",
    image_url: "https://headeducare.com/uploads/img_6ad51c3c0c71f8.45634449.jpg",
    description: "Cutting-edge technology and globally ranked universities with generous scholarships.",
    cost_info: "2,500 - 6,000 USD/year",
    visa_info: "Student Visa (D-2)",
    popular_courses: ["Engineering", "IT", "Business", "Korean Language"],
    is_active: true,
    display_order: 7
  },
  {
    id: "8",
    name: "Malaysia",
    flag_url: "🇲🇾",
    route: "/destination/malaysia",
    image_url: "/assets/malaysia.jpg",
    description: "Affordable tuition and dual-degree programs with international partner universities.",
    cost_info: "3,500 - 6,000 USD/year",
    visa_info: "Student Pass via EMGS",
    popular_courses: ["Business", "Engineering", "Medicine", "IT"],
    is_active: true,
    display_order: 8
  },
  {
    id: "9",
    name: "Finland",
    flag_url: "🇫🇮",
    route: "/destination/finland",
    image_url: "https://headeducare.com/uploads/img_6ad4fa00ecb261.04811576.jpg",
    description: "One of the world's most successful education systems with top-tier universities.",
    cost_info: "7,000 - 20,000 EUR/year",
    visa_info: "Student Residence Permit via Migri",
    popular_courses: ["Engineering", "IT", "Business", "Education"],
    is_active: true,
    display_order: 9
  },
  {
    id: "10",
    name: "Belgium",
    flag_url: "🇧🇪",
    route: "/destination/belgium",
    image_url: "https://headeducare.com/uploads/img_6ad4fa1304adf5.44261265.jpg",
    description: "High-ranking universities with English-taught master's programs at affordable tuition.",
    cost_info: "3,000 - 10,000 EUR/year",
    visa_info: "Student Visa via Belgian Embassy",
    popular_courses: ["Business", "Engineering", "Science", "Arts"],
    is_active: true,
    display_order: 10
  },
  {
    id: "11",
    name: "Netherlands",
    flag_url: "🇳🇱",
    route: "/destination/netherlands",
    image_url: "https://headeducare.com/uploads/img_6ad51c89917636.79513931.jpg",
    description: "Innovative universities with over 2,000 English-taught programs.",
    cost_info: "10,000 - 20,000 EUR/year",
    visa_info: "Student Visa via Dutch Embassy",
    popular_courses: ["Business", "Engineering", "IT", "Design"],
    is_active: true,
    display_order: 11
  },
  {
    id: "12",
    name: "Hungary",
    flag_url: "🇭🇺",
    route: "/destination/hungary",
    image_url: "https://headeducare.com/uploads/img_6ad51ca085bb93.98354916.jpg",
    description: "Budget-friendly European education with English-taught programs and rich history.",
    cost_info: "3,000 - 15,000 EUR/year",
    visa_info: "Student Visa via Hungarian Embassy",
    popular_courses: ["Medicine", "Engineering", "Business", "IT"],
    is_active: true,
    display_order: 12
  },
  {
    id: "13",
    name: "Sweden",
    flag_url: "🇸🇪",
    route: "/destination/sweden",
    image_url: "https://headeducare.com/uploads/img_6ad51cb3179f14.19979448.jpg",
    description: "Innovative universities with a focus on research and sustainability.",
    cost_info: "8,000 - 18,000 EUR/year",
    visa_info: "Student Residence Permit via Swedish Migration Agency",
    popular_courses: ["Engineering", "IT", "Business", "Design"],
    is_active: true,
    display_order: 13
  },
  {
    id: "14",
    name: "Norway",
    flag_url: "🇳🇴",
    route: "/destination/norway",
    image_url: "https://headeducare.com/uploads/img_6ad51c6c7b00e4.92739571.jpg",
    description: "No tuition fees at public universities with world-class education.",
    cost_info: "No tuition (Public)",
    visa_info: "Student Residence Permit via UDI",
    popular_courses: ["Engineering", "Marine Science", "Business", "IT"],
    is_active: true,
    display_order: 14
  },
  {
    id: "15",
    name: "Denmark",
    flag_url: "🇩🇰",
    route: "/destination/denmark",
    image_url: "https://headeducare.com/uploads/img_6ad51c7bbc83e0.21567985.jpg",
    description: "World-class education with over 600 English-taught programs across leading universities.",
    cost_info: "6,000 - 20,000 EUR/year",
    visa_info: "Student Residence Permit via SIRI",
    popular_courses: ["Business", "Engineering", "Life Sciences", "Social Sciences"],
    is_active: true,
    display_order: 15
  }
];

export const FALLBACK_TESTIMONIALS = [
  {
    id: "1",
    student_name: "Rahim Ahmed",
    photo_url: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200",
    university: "University of Melbourne",
    country: "Australia",
    quote: "Head Edu Care made my dream of studying in Australia a reality. Their guidance was exceptional from start to finish!",
    rating: 5,
    is_featured: true
  },
  {
    id: "2",
    student_name: "Fatima Khan",
    photo_url: "https://images.unsplash.com/photo-1706256446485-58bedf9cbf97?w=200",
    university: "University of Toronto",
    country: "Canada",
    quote: "The team helped me secure a full scholarship at UofT. Their expertise is unmatched. Truly life-changing!",
    rating: 5,
    is_featured: true
  },
  {
    id: "3",
    student_name: "Sakib Hasan",
    photo_url: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200",
    university: "Imperial College London",
    country: "United Kingdom",
    quote: "From IELTS prep to visa approval, Head Edu Care handled everything professionally. Now at Imperial!",
    rating: 5,
    is_featured: true
  },
  {
    id: "4",
    student_name: "Nadia Islam",
    photo_url: "https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=200",
    university: "MIT",
    country: "United States",
    quote: "I never thought I could get into MIT, but the counselors believed in me and guided me every step!",
    rating: 5,
    is_featured: true
  }
];

export const FALLBACK_STATS = {
  partner_universities: "500+",
  visa_success_rate: "98%",
  students_placed: "15K+",
  years_experience: "12+",
};

// Generic JSON fetcher
async function request(url, options = {}) {
  try {
    const res = await fetch(url, {
      ...options,
      credentials: 'include', // critical: sends the PHP session cookie
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Request failed' }));
      throw new Error(err.error || `HTTP error ${res.status}`);
    }
    return await res.json();
  } catch (error) {
    console.warn(`API Error for ${url}:`, error.message);
    throw error;
  }
}

export const api = {
  // --- Image upload (auto-resize via /api/upload.php) ---
  async uploadImage(file, { w = 1920, h = 1080, label = "image" } = {}) {
    const fd = new FormData();
    fd.append("image", file);
    const res = await fetch(`${API_BASE}/upload.php?w=${w}&h=${h}&label=${encodeURIComponent(label)}`, {
      method: "POST",
      credentials: "include",
      body: fd,
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Upload failed" }));
      throw new Error(err.error || `Upload error ${res.status}`);
    }
    return res.json();
  },
  // --- Services ---
  async fetchServices() {
    try {
      return await request(`${API_BASE}/services.php`);
    } catch {
      return FALLBACK_SERVICES;
    }
  },

  async saveService(serviceData) {
    return await request(`${API_BASE}/services.php`, {
      method: 'POST',
      body: JSON.stringify(serviceData)
    });
  },

  async deleteService(id) {
    return await request(`${API_BASE}/services.php?id=${id}`, {
      method: 'DELETE'
    });
  },

  // --- Countries ---
  async fetchCountries() {
    try {
      return await request(`${API_BASE}/countries.php`);
    } catch {
      return FALLBACK_COUNTRIES;
    }
  },

  async saveCountry(countryData) {
    return await request(`${API_BASE}/countries.php`, {
      method: 'POST',
      body: JSON.stringify(countryData)
    });
  },

  async deleteCountry(id) {
    return await request(`${API_BASE}/countries.php?id=${id}`, {
      method: 'DELETE'
    });
  },

  // --- Testimonials ---
  async fetchTestimonials() {
    try {
      return await request(`${API_BASE}/testimonials.php`);
    } catch {
      return FALLBACK_TESTIMONIALS;
    }
  },

  async saveTestimonial(testimonialData) {
    return await request(`${API_BASE}/testimonials.php`, {
      method: 'POST',
      body: JSON.stringify(testimonialData)
    });
  },

  async deleteTestimonial(id) {
    return await request(`${API_BASE}/testimonials.php?id=${id}`, {
      method: 'DELETE'
    });
  },

  // --- Site Settings ---
  async fetchSettings() {
    try {
      return await request(`${API_BASE}/settings.php`);
    } catch {
      return FALLBACK_STATS;
    }
  },

  async saveSettings(settingsObj) {
    return await request(`${API_BASE}/settings.php`, {
      method: 'POST',
      body: JSON.stringify(settingsObj)
    });
  },

  // --- Contacts ---
  async fetchContacts() {
    return await request(`${API_BASE}/contacts.php`);
  },

  async saveContact(contactData) {
    return await request(`${API_BASE}/contacts.php`, {
      method: 'POST',
      body: JSON.stringify(contactData)
    });
  },

  async deleteContact(id) {
    return await request(`${API_BASE}/contacts.php?id=${id}`, {
      method: 'DELETE'
    });
  },

  // --- Leads ---
  async submitLead(leadData) {
    // Falls back to logging if API is not running
    try {
      return await request(`${API_BASE}/leads.php`, {
        method: 'POST',
        body: JSON.stringify(leadData)
      });
    } catch {
      console.warn("Could not send lead to server. Simulating success locally...", leadData);
      return { message: "Mock success", id: Date.now() };
    }
  },

  async fetchLeads() {
    return await request(`${API_BASE}/leads.php`);
  },

  async updateLeadStatus(id, status, version) {
    return await request(`${API_BASE}/leads.php?action=update_status`, {
      method: 'POST',
      body: JSON.stringify({ id, status, version })
    });
  },

  async deleteLead(id) {
    return await request(`${API_BASE}/leads.php?id=${id}`, {
      method: 'DELETE'
    });
  },

  // ── Multi-user management (Phase 1) ──────────────────────────────────────
  async fetchUsers() {
    return await request(`${API_BASE}/users.php`);
  },

  async deleteUser(userId) {
    return await request(`${API_BASE}/users.php?id=${userId}`, { method: 'DELETE' });
  },

  async createUser({ full_name, email, password, role }) {
    return await request(`${API_BASE}/users.php?action=create`, {
      method: 'POST',
      body: JSON.stringify({ full_name, email, password, role })
    });
  },

  async resetUserPassword(userId, password) {
    return await request(`${API_BASE}/users.php?action=reset_password`, {
      method: 'POST',
      body: JSON.stringify({ user_id: userId, password })
    });
  },

  async changeOwnPassword(old_password, new_password) {
    return await request(`${API_BASE}/users.php?action=change_password`, {
      method: 'POST',
      body: JSON.stringify({ old_password, new_password })
    });
  },

  async fetchAuditLog(limit = 200) {
    return await request(`${API_BASE}/audit.php?limit=${limit}`);
  },

  async fetchProfile() {
    return await request(`${API_BASE}/profile.php`);
  },

  async requestEmailChange(new_email) {
    return await request(`${API_BASE}/profile.php`, {
      method: 'POST',
      body: JSON.stringify({ action: 'request_email_change', new_email })
    });
  },

  async verifyEmailChange(code) {
    return await request(`${API_BASE}/profile.php`, {
      method: 'POST',
      body: JSON.stringify({ action: 'verify_email_change', code })
    });
  },

  async updateProfilePassword(current_password, new_password, confirm_password) {
    return await request(`${API_BASE}/profile.php`, {
      method: 'POST',
      body: JSON.stringify({ action: 'change_password', current_password, new_password, confirm_password })
    });
  },

  // --- Auth ---
  async checkAuth() {
    try {
      return await request(`${API_BASE}/auth.php`);
    } catch {
      return { authenticated: false };
    }
  },

  async login(email, password) {
    return await request(`${API_BASE}/auth.php`, {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
  },

  async forgotPassword(email) {
    return await request(`${API_BASE}/forgot_password.php`, {
      method: 'POST',
      body: JSON.stringify({ email })
    });
  },

  async resetPassword(token, new_password, confirm_password) {
    return await request(`${API_BASE}/reset_password.php`, {
      method: 'POST',
      body: JSON.stringify({ token, new_password, confirm_password })
    });
  },

  async logout() {
    try {
      return await request(`${API_BASE}/auth.php?action=logout`, {
        method: 'POST'
      });
    } catch {
      return { message: "Logged out locally" };
    }
  },

  // --- Pop-Up Announcement Banners ---
  // Admin session: full list; public visitor: the active banner (or null)
  async fetchPopups() {
    return await request(`${API_BASE}/popup.php`);
  },

  // Frontend: currently active + date-valid banner (null when none).
  // Never throws — a failed fetch must not break the page render.
  async fetchActivePopup() {
    try {
      const res = await fetch(`${API_BASE}/popup.php`, { credentials: "include" });
      if (!res.ok) return null;
      const data = await res.json();
      return data && typeof data === "object" ? data : null;
    } catch {
      return null;
    }
  },

  async savePopup(formData) {
    const res = await fetch(`${API_BASE}/popup.php`, {
      method: "POST",
      credentials: "include",
      body: formData, // multipart — browser sets the boundary header
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: "Save failed" }));
      throw new Error(err.error || `HTTP error ${res.status}`);
    }
    return res.json();
  },

  async togglePopup(id, is_active) {
    return await request(`${API_BASE}/popup.php`, {
      method: "POST",
      body: JSON.stringify({ id, is_active })
    });
  },

  async deletePopup(id) {
    return await request(`${API_BASE}/popup.php?id=${id}`, {
      method: "DELETE"
    });
  }
};
