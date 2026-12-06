// Session boundary: the frontend holds only an in-memory access token; the backend owns the refresh cookie.
import { queryClient } from "./queryClient";
import { apiPost, setAccessToken } from "./api";
import { ME_KEY } from "./auth";
import type { AuthResponse } from "./types";

// Call after every successful login: wipe any previous account's cached data, then seed the new identity.
export function beginSession(res: AuthResponse): void {
  queryClient.clear();
  setAccessToken(res.access_token);
  queryClient.setQueryData(ME_KEY, res.user);
}

// Every sign-out control: revoke the refresh session server-side, drop token + cache, hard redirect.
export async function endSession(redirectTo: string = "/login"): Promise<void> {
  try {
    await apiPost("/auth/logout");
  } catch {
    // Already signed out server-side; still clear local state.
  } finally {
    setAccessToken(null);
    queryClient.clear();
    window.location.assign(redirectTo);
  }
}
