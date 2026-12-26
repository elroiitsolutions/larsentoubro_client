export const PAGE_ALIAS_TO_CANONICAL: Record<string, string> = {
    "/scanner": "/qr-scanner",
    "/challans/history": "/challans",
    "/tools/scrap": "/scrap",
    "/tools/trash": "/trash",
    "/settings/reports": "/reports",
};

export const ADMIN_ALL_ALLOWED_PAGES: string[] = [
    "/qr-scanner",
    "/split-tool-scanner",
    "/scanner",
    "/dashboard",
    "/projects",
    "/stores",
    "/tools",
    "/challans",
    "/scrap",
    "/profiles",
    "/trash",
    "/reports",
    "/users",
    "/settings",
];

export const SELECTABLE_PAGE_URLS: string[] = [
    "/qr-scanner",
    "/split-tool-scanner",
    "/dashboard",
    "/projects",
    "/challans",
    "/scrap",
    "/profiles",
    "/trash",
    "/reports",
    "/users",
    "/settings",
];

export function normalizePagePath(path?: string): string {
    if (!path) return "";
    return PAGE_ALIAS_TO_CANONICAL[path] || path;
}

export function normalizeAllowedPages(pages?: string[] | null): string[] {
    if (!Array.isArray(pages)) return [];
    const seen = new Set<string>();
    pages.forEach((p) => {
        if (typeof p !== "string" || !p.trim()) return;
        seen.add(normalizePagePath(p.trim()));
    });
    return Array.from(seen);
}

export function countSelectablePages(pages?: string[] | null): number {
    const normalized = normalizeAllowedPages(pages);
    return SELECTABLE_PAGE_URLS.filter((u) => u === "/qr-scanner" || u === "/split-tool-scanner" || normalized.includes(u)).length;
}

export function hasPagePermission(allowedPages: string[] | undefined | null, targetPage: string): boolean {
    const normalizedTarget = normalizePagePath(targetPage);
    if (normalizedTarget === "/qr-scanner" || normalizedTarget === "/split-tool-scanner") return true;
    const normalizedAllowed = normalizeAllowedPages(allowedPages);
    if (normalizedTarget === "/stores" || normalizedTarget === "/tools") {
        return (
            normalizedAllowed.includes(normalizedTarget) ||
            normalizedAllowed.includes("/projects") ||
            normalizedAllowed.includes("/stores") ||
            normalizedAllowed.includes("/tools")
        );
    }
    return normalizedAllowed.includes(normalizedTarget);
}

/**
 * Utility to determine the default landing path for a user based on their role and permissions.
 */
export function getDefaultAllowedPath(user: any): string {
    if (!user) return "/login";
    if (user.role === "Guest") return "/qr-scanner";
    if (user.role === "Admin") return "/dashboard";
    if (user.role === "Vendor") return "/stores";

    const allowed = normalizeAllowedPages(user.allowedPages);

    // Standard primary routes in priority order
    if (allowed.includes("/dashboard")) return "/dashboard";
    if (allowed.includes("/projects")) return "/projects";
    if (allowed.includes("/stores")) return "/stores";
    if (allowed.includes("/tools")) {
        const firstStore = user.stores?.[0];
        const storeId = typeof firstStore === "object" ? firstStore?._id : firstStore;
        return storeId ? `/stores/${storeId}/tools` : "/stores";
    }
    if (allowed.includes("/challans")) return "/challans/history";
    if (allowed.includes("/scrap")) return "/scrap";
    if (allowed.includes("/trash")) return "/trash";
    if (allowed.includes("/reports")) return "/reports";
    if (allowed.includes("/profiles")) return "/profiles";
    if (allowed.includes("/users") || user.canCreateUser) return "/users";
    if (allowed.includes("/settings")) return "/settings";

    // If any custom path exists, navigate there
    const validCustom = allowed.find((p) => typeof p === "string" && p.startsWith("/") && p !== "/qr-scanner" && p !== "/split-tool-scanner");
    if (validCustom) return validCustom;

    return "/qr-scanner";
}
