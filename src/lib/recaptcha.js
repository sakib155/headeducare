/* reCAPTCHA v3 token helper — shared by every lead-capture form.
 * The recaptcha/api.js script (loaded in index.html with ?render=<site key>)
 * exposes window.grecaptcha; tokens are generated per action and verified
 * server-side by /api/recaptcha.php against the secret key. */

const SITE_KEY = "6LcI9jguAAAAABwNxD-TiPTmpoVe7s05nXTfIL00";

export async function getRecaptchaToken(action = "submit") {
  const g = typeof window !== "undefined" ? window.grecaptcha : undefined;
  if (!g) return "";
  return new Promise((resolve, reject) => {
    g.ready(() =>
      g
        .execute(SITE_KEY, { action })
        .then(resolve, reject),
    );
  });
}
