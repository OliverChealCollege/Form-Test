/* ============================================================
   DataBase Form — shared Supabase client + helpers
   ------------------------------------------------------------
   Loaded on every page, AFTER the supabase-js CDN script:

     <script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js"></script>
     <script src="script.js"></script>

   The publishable key is meant to be public — it lives in the
   browser. Row Level Security in supabase/schema.sql is what
   actually protects the data.
   ============================================================ */

const SUPABASE_URL = "https://mgetpfrsktolxyprjxru.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_RPIVamSHvA-C3RdhlH3tuA_zERmUzl8";

// window.supabase is the global added by the UMD build above.
const supabaseClient = window.supabase.createClient(
  SUPABASE_URL,
  SUPABASE_PUBLISHABLE_KEY,
  {
    auth: {
      persistSession: true,     // keep the session in localStorage
      autoRefreshToken: true,   // silently renew the access token
    },
  }
);


/* Returns the logged-in user object, or null. */
async function getUser() {
  const { data, error } = await supabaseClient.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}


/* Calls the is_admin() SQL function from schema.sql. */
async function isAdmin() {
  const { data, error } = await supabaseClient.rpc("is_admin");
  return !error && data === true;
}


/* Redirects to the login page if nobody is signed in.
   Returns the user, or null (when redirecting). */
async function requireUser() {
  const user = await getUser();
  if (!user) {
    window.location.href = "index.html";
    return null;
  }
  return user;
}


/* Show a message under a form. type is "error" | "success" | "info". */
function showMessage(element, text, type = "error") {
  if (!element) return;
  element.textContent = text;
  element.className = "form-message " + type;
  element.hidden = false;
}

function hideMessage(element) {
  if (!element) return;
  element.hidden = true;
  element.textContent = "";
}
