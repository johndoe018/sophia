import { createClient } from "@supabase/supabase-js";
const url = import.meta.env.VITE_SUPABASE_URL,
  key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const api =
  url && key
    ? createClient(url, key, {
        auth: {
          flowType: "pkce",
          persistSession: true,
          autoRefreshToken: true,
          detectSessionInUrl: true,
        },
      })
    : null;
export async function googleEnabled() {
  const response = await fetch(url + "/auth/v1/settings", {
    headers: { apikey: key },
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) throw Error("Sign-in unavailable");
  return Boolean((await response.json()).external?.google);
}
export async function call<T>(
  action: string,
  payload: object = {},
): Promise<T> {
  if (!api) throw new Error("Connection settings are missing.");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 18000);
  try {
    const { data, error, status } = await api
      .rpc("study", { action, payload })
      .abortSignal(controller.signal);
    if (error) {
      if (status === 401 || error.message === "Sign in again.") {
        sessionStorage.setItem("sophia-expired", "1");
        await api.auth.signOut({ scope: "local" });
        throw new Error("Your session expired. Please sign in again.");
      }
      if (error.code === "P0001") throw new Error(error.message);
      throw new Error(
        "Could not confirm the request. Check your connection and retry.",
      );
    }
    if (data?.error) throw new Error(data.error);
    return data as T;
  } finally {
    clearTimeout(timer);
  }
}
