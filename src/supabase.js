import { createClient } from "@supabase/supabase-js";
// This is the public browser key. Database permissions are enforced by Supabase.
const projectUrl = "https://vcnaltvzdkgovhhkbzbq.supabase.co";
const projectKey = "sb_publishable_F0Equ9trUKYHGcK7vpUDXw_zRFFTBFw";
const url =
  import.meta.env.VITE_SUPABASE_URL?.trim().replace(/\/+$/, "") || projectUrl;
const key =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ||
  (url === projectUrl ? projectKey : "");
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
  if (error && !error.context?.status)
    throw new Error(
      "Could not reach the admin service. Check your connection and the permitted site address (" +
        location.origin +
        ").",
    );
  if (error)
    throw new Error(
      {
        403: "An active dinner administrator account is required.",
        401: "Sign in again to continue.",
        409: "Record or event settings changed. Refresh and check eligibility.",
        429: "Sending limit reached. Check Resend usage before retrying. The daily quota resets at 5:30 am IST.",
        503: "The admin service is unavailable. Refresh to check the latest records before retrying.",
        502: "Email provider did not confirm the message. Check delivery before retrying.",
      }[error.context?.status] ||
        "Unable to confirm the operation. Refresh before retrying.",
    );
  return data;
}
