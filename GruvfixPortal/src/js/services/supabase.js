/**
 * @file supabase.js
 * @description Initializes the Supabase client. The project URL and anon (public) key come from the
 * build environment, so each site points at its own database: the live site at the live database, the
 * TEST site at the TEST database (spec_cpi_orders_and_secure_login.md, FR-01). Set them in Vercel
 * project settings, or in a local `.env.local` for `npm run dev` (see `.env.example`).
 */
const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL;
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const supabaseClient = window.supabase && SUPABASE_URL && SUPABASE_ANON_KEY
    ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
    : null;

// Expose on window for backward compatibility with legacy scripts
window.supabaseClient = supabaseClient;

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    console.error("Supabase is not configured: VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY are missing.");
} else if (!supabaseClient) {
    console.error("Supabase SDK not loaded or failed to initialize.");
} else {
    console.log("Supabase Client initialized successfully.");
}
