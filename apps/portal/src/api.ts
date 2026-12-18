import { apiBaseUrl } from "./config.js";

export async function api<T>(path: string, token: string | null, options?: { method?: string; body?: unknown }): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBaseUrl}${path}`, {
      method: options?.method ?? "GET",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: options?.body ? JSON.stringify(options.body) : undefined
    });
  } catch (error) {
    console.error(error);
    throw new PortalApiError("Cannot reach the school server. Check that the PC server is running and that your phone is on the same Wi-Fi.", String(error));
  }
  if (!response.ok) {
    await response.text();
    console.error("Portal API error", response.status);
    const protectedPortalRequest = path.startsWith("/portal/");
    if (protectedPortalRequest && [401, 403].includes(response.status)) {
      throw new PortalApiError("Your portal session has expired or access is no longer available. Please sign in again.", undefined, true);
    }
    throw new PortalApiError(
      response.status === 401 ? "Check your username and password." : "Something went wrong while loading this information.",
      response.status >= 500 ? `Status ${response.status}` : undefined
    );
  }
  return response.json();
}

export class PortalApiError extends Error {
  details?: string;
  accessError: boolean;

  constructor(message: string, details?: string, accessError = false) {
    super(message);
    this.name = "PortalApiError";
    this.details = details;
    this.accessError = accessError;
  }
}
