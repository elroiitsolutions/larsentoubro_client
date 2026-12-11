import axios from "axios";
import { getCookie, eraseCookie } from "@/lib/cookie";

/**
 * Normalizes VITE_API_BASE_URL by stripping trailing slashes and any trailing `/api`
 * suffix, because all service endpoints already start with `/api/...`.
 */
function normalizeApiBaseUrl(rawUrl?: string): string {
    if (!rawUrl || typeof rawUrl !== "string") return "";
    return rawUrl.trim().replace(/\/+$/, "").replace(/\/api$/i, "");
}

export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_BASE_URL);

export function buildApiUrl(path: string): string {
    const normalizedPath = path.startsWith("/") ? path : `/${path}`;
    return `${API_BASE_URL}${normalizedPath}`;
}

/**
 * Centralized Axios instance configuration.
 */
const api = axios.create({
    baseURL: API_BASE_URL,
    timeout: 30000,
    withCredentials: true,
    headers: {
        "Content-Type": "application/json",
    },
});

/**
 * Request Interceptor
 * Reads JWT token from localStorage (key: "token") or cookies and attaches it to the Authorization header.
 */
api.interceptors.request.use(
    (config) => {
        const token = localStorage.getItem("token") || getCookie("token");
        if (token && config.headers) {
            config.headers.Authorization = `Bearer ${token}`;
        }
        return config;
    },
    (error) => {
        return Promise.reject(error);
    }
);

/**
 * Response Interceptor
 * Handles responses globally, including 401 Unauthorized cleanup and dev-only debug logging.
 */
api.interceptors.response.use(
    (response) => {
        return response;
    },
    (error) => {
        const status = error.response?.status;

        // Handle 401 Unauthorized globally
        if (status === 401) {
            localStorage.removeItem("token");
            eraseCookie("token");
            if (typeof window !== "undefined") {
                window.dispatchEvent(new Event("lt:unauthorized"));
            }
        }

        // Log unexpected API errors in development mode only
        if (import.meta.env.DEV) {
            console.error("[API Error Debug]", {
                url: error.config?.url,
                method: error.config?.method?.toUpperCase(),
                payload: error.config?.data,
                status: status || "NETWORK_ERROR",
                message: error.response?.data?.message || error.message,
            });
        }

        // Preserve original error response
        return Promise.reject(error);
    }
);

/**
 * Fetches an authenticated file endpoint as a Blob using the Authorization Bearer header
 * and opens or downloads it in the browser without exposing tokens in URL query parameters.
 */
export async function openAuthenticatedFile(
    url: string,
    options: { download?: boolean; filename?: string } = {}
): Promise<void> {
    const response = await api.get(url, { responseType: "blob" });
    const blob = new Blob([response.data], {
        type: response.headers["content-type"] || "application/octet-stream",
    });
    const objectUrl = URL.createObjectURL(blob);

    if (options.download) {
        const link = document.createElement("a");
        link.href = objectUrl;
        link.download = options.filename || "document";
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
    } else {
        window.open(objectUrl, "_blank", "noopener,noreferrer");
    }

    setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
}

export default api;
