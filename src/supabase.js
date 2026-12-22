import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL,
  key =
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY;
export const sb =
  url && key
    ? createClient(url, key, {
        auth: { persistSession: false, detectSessionInUrl: false },
      })
    : null;
export async function api(action, args = {}) {
  const { data, error } = await sb.functions.invoke("dinner-admin", {
    body: { action, ...args },
  });
  if (error)
    throw new Error(
      {
        403: "An active dinner administrator account is required.",
        401: "Sign in again to continue.",
        409: "Record or event settings changed. Refresh and check eligibility.",
        429: "Sending limit reached. Check Resend usage before retrying. The daily quota resets at 5:30 am IST.",
        502: "Email provider did not confirm the message. Check delivery before retrying.",
      }[error.context?.status] ||
        "Unable to confirm the operation. Refresh before retrying.",
    );
  return data;
}
