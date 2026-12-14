import { Link } from "react-router-dom";
import { Facebook, Instagram, Linkedin, Youtube, Phone, Mail, Clock } from "lucide-react";
import { CONTACTS } from "../data/contact";

// Inline TikTok icon component
function TikTokIcon({ size = 17 }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
    >
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.86 4.43 6.3 6.3 0 0 0 1.86-4.43V8.81a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-.9-.24z" />
    </svg>
  );
}

export default function Footer() {
  return (
    <footer className="w-full">
      {/* ── Link columns ── */}
      <div className="bg-[#0f203c] text-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-8">
            
            {/* Brand Column */}
            <div className="sm:col-span-2 lg:col-span-3">
              <Link to="/" className="inline-block mb-5">
                {/* Logo increased to h-12 (mobile) and h-14 (desktop) */}
                <img 
                  src="/HEAD_horizontal.png" 
                  alt="Head Educare" 
                  className="h-12 md:h-14 w-auto object-contain" 
                />
              </Link>

              {/* Text wrapped cleanly with max-w-[260px] */}
              <p className="text-white/70 text-sm leading-relaxed mb-6 max-w-[260px] text-balance">
                Premier education and migration consultancy providing professional
                advice and support for international students. Your trusted
                partner for global education.
              </p>

              {/* Social Media Links */}
              <div className="flex items-center gap-2">
                <a
                  href="https://www.facebook.com/profile.php?id=61588035132176"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Facebook"
                  className="w-9 h-9 shrink-0 flex items-center justify-center border border-white/30 text-white/80 hover:bg-white hover:text-[#204276] transition-colors"
                >
                  <Facebook size={17} />
                </a>

                <a
                  href="https://www.instagram.com/headeducare.bd/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  className="w-9 h-9 shrink-0 flex items-center justify-center border border-white/30 text-white/80 hover:bg-white hover:text-[#204276] transition-colors"
                >
                  <Instagram size={17} />
                </a>

                <a
                  href="https://www.tiktok.com/@headeducare"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="TikTok"
                  className="w-9 h-9 shrink-0 flex items-center justify-center border border-white/30 text-white/80 hover:bg-white hover:text-[#204276] transition-colors"
                >
                  <TikTokIcon size={17} />
                </a>

                <a
                  href="https://www.youtube.com/@HeadEducare-m2z"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="YouTube"
                  className="w-9 h-9 shrink-0 flex items-center justify-center border border-white/30 text-white/80 hover:bg-white hover:text-[#204276] transition-colors"
                >
                  <Youtube size={17} />
                </a>

                <a
                  href="https://www.linkedin.com/in/head-educare-484976455/"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="LinkedIn"
                  className="w-9 h-9 shrink-0 flex items-center justify-center border border-white/30 text-white/80 hover:bg-white hover:text-[#204276] transition-colors"
                >
                  <Linkedin size={17} />
                </a>
              </div>
            </div>

            {/* Contact */}
            <div className="sm:col-span-2 lg:col-span-3">
              <h4 className="font-semibold text-white mb-4">Contact</h4>
              <hr className="sol-separator-left !w-10 !h-px bg-white/40 mb-5" />
              <ul className="space-y-4 text-sm text-white/70">
                <li className="flex items-start gap-2.5">
                  <Phone size={15} className="mt-0.5 shrink-0 text-[#7fb2dd]" />
                  <span>
                    <a href={`tel:${CONTACTS.hotline.tel}`} className="hover:text-white transition-colors">
                      {CONTACTS.hotline.display}
                    </a>
                    <span className="block text-xs text-white/50 mt-0.5">Call / Hotline</span>
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Phone size={15} className="mt-0.5 shrink-0 text-[#7fb2dd]" />
                  <span>
                    <a href={`tel:${CONTACTS.alt1.tel}`} className="hover:text-white transition-colors">
                      {CONTACTS.alt1.display}
                    </a>
                    <span className="text-white/50"> | </span>
                    <a href={`tel:${CONTACTS.alt2.tel}`} className="hover:text-white transition-colors">
                      {CONTACTS.alt2.display}
                    </a>
                    <span className="block text-xs text-white/50 mt-0.5">Alternative Lines</span>
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <Mail size={15} className="mt-0.5 shrink-0 text-[#7fb2dd]" />
                  <a
                    href={`https://mail.google.com/mail/?view=cm&fs=1&to=${CONTACTS.email}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hover:text-white hover:underline transition-colors"
                  >
                    {CONTACTS.email}
                  </a>
                </li>
                <li className="flex items-start gap-2.5">
                  <Clock size={15} className="mt-0.5 shrink-0 text-[#7fb2dd]" />
                  <span>
                    44/16, 3rd Floor, West Panthapath, Dhaka -1205
                    <br />
                    <span className="text-white/50">Visiting hour: 10:30 AM to 6:30 PM</span>
                  </span>
                </li>
              </ul>
            </div>

            {/* Quick Links */}
            <div className="lg:col-span-2">
              <h4 className="font-semibold text-white mb-4">Quick Links</h4>
              <hr className="sol-separator-left !w-10 !h-px bg-white/40 mb-5" />
              <ul className="space-y-3 text-sm text-white/70">
                <li><Link to="/services" className="hover:text-white transition-colors">Our Services</Link></li>
                <li><Link to="/allcountries/allcountry" className="hover:text-white transition-colors">Study Destinations</Link></li>
                <li><Link to="/about" className="hover:text-white transition-colors">About Us</Link></li>
                <li><Link to="/freeconsulation#consultation-form" className="hover:text-white transition-colors">Contact Us</Link></li>
              </ul>
            </div>

            {/* Countries */}
            <div className="lg:col-span-2">
              <h4 className="font-semibold text-white mb-4">Countries</h4>
              <hr className="sol-separator-left !w-10 !h-px bg-white/40 mb-5" />
              <ul className="space-y-3 text-sm text-white/70">
                <li><Link to="/destination/australia" className="hover:text-white transition-colors">Australia</Link></li>
                <li><Link to="/destination/uk" className="hover:text-white transition-colors">United Kingdom</Link></li>
                <li><Link to="/destination/canada" className="hover:text-white transition-colors">Canada</Link></li>
                <li><Link to="/destination/usa" className="hover:text-white transition-colors">United States</Link></li>
                <li><Link to="/destination/europe" className="hover:text-white transition-colors">Europe</Link></li>
              </ul>
            </div>

            {/* Legal */}
            <div className="lg:col-span-2">
              <h4 className="font-semibold text-white mb-4">Legal</h4>
              <hr className="sol-separator-left !w-10 !h-px bg-white/40 mb-5" />
              <ul className="space-y-3 text-sm text-white/70">
                <li><Link to="/legal/privacyPolicy" className="hover:text-white transition-colors">Privacy Policy</Link></li>
                <li><Link to="/legal/termsService" className="hover:text-white transition-colors">Terms of Service</Link></li>
                <li><Link to="/legal/refundPolicy" className="hover:text-white transition-colors">Refund Policy</Link></li>
                <li><Link to="/legal/disclaimer" className="hover:text-white transition-colors">Disclaimer</Link></li>
              </ul>
            </div>

          </div>
        </div>

        {/* ── Copyright bar ── */}
        <div className="border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col md:flex-row justify-between items-center gap-4">
            <p className="text-sm text-white/60">
              © {new Date().getFullYear()} Head Edu Care. All rights reserved.
            </p>
            <div className="flex items-center gap-4">
              <p className="text-sm text-white/60 hidden sm:block">Trusted by students worldwide</p>
              <div className="flex -space-x-2.5">
                {["us", "gb", "ca", "au", "in", "de", "fr"].map((countryCode, i) => (
                  <img
                    key={i}
                    alt={`Country ${countryCode.toUpperCase()}`}
                    className="h-7 w-7 rounded-full border-2 border-[#0f203c] object-cover"
                    src={`https://flagcdn.com/w40/${countryCode}.png`}
                    srcSet={`https://flagcdn.com/w80/${countryCode}.png 2x`}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}