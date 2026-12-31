import { useState } from "react"
import { useNavigate, useLocation } from "react-router-dom"
import { useAuth } from "@/contexts/AuthContext"
import { useSidebar } from "@/components/ui/sidebar"
import { getDefaultAllowedPath, hasPagePermission } from "@/utils/navigation"
import {
  Home,
  Folder,
  QrCode,
  Archive,
  Menu,
  Layers,
  X,
  ChevronRight,
  FileText,
  Store,
} from "lucide-react"

export function MobileBottomNav() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useAuth()
  const { toggleSidebar } = useSidebar()
  const [scannerChooserOpen, setScannerChooserOpen] = useState(false)

  if (!user) return null

  const isGuest = user.role === "Guest"
  const isAdmin = user.role === "Admin"
  const isVendor = user.role === "Vendor" || Boolean((user as any).isVendor)
  const allowedPages = user.allowedPages || []

  // Active status checks
  const isHomeActive = location.pathname === "/" || location.pathname === "/dashboard"
  const isProjectsActive =
    location.pathname.startsWith("/projects") ||
    location.pathname.startsWith("/stores") ||
    location.pathname.startsWith("/tools")
  const isScannerActive =
    location.pathname.startsWith("/qr-scanner") ||
    location.pathname.startsWith("/split-tool-scanner")
  const isNormalScanner = location.pathname.startsWith("/qr-scanner")
  const isSplitScanner = location.pathname.startsWith("/split-tool-scanner")

  // Determine role-safe tabs for non-Guest users
  const canDashboard = isAdmin || hasPagePermission(allowedPages, "/dashboard")
  const canProjects = isAdmin || hasPagePermission(allowedPages, "/projects")
  const canStores = isAdmin || isVendor || hasPagePermission(allowedPages, "/stores")
  const canChallans = isAdmin || isVendor || hasPagePermission(allowedPages, "/challans")
  const canScrap = isAdmin || hasPagePermission(allowedPages, "/scrap")

  const homeTarget = canDashboard ? "/dashboard" : getDefaultAllowedPath(user)
  const siteTarget = canProjects ? "/projects" : canStores ? "/stores" : homeTarget
  const siteLabel = canProjects ? "Projects" : "Stores"

  const fourthTab = canChallans
    ? {
        label: "Challans",
        path: "/challans/history",
        icon: FileText,
        active: location.pathname.startsWith("/challans"),
      }
    : canScrap
    ? {
        label: "Scrap",
        path: "/scrap",
        icon: Archive,
        active:
          location.pathname.startsWith("/scrap") ||
          location.pathname.startsWith("/tools/scrap"),
      }
    : {
        label: "Split Scan",
        path: "/split-tool-scanner",
        icon: Layers,
        active: isSplitScanner,
      }

  const handleOpenScannerPath = (path: "/qr-scanner" | "/split-tool-scanner") => {
    setScannerChooserOpen(false)
    navigate(path)
  }

  return (
    <>
      {/* 2-Option Scanner Mode Chooser Modal on Mobile Web */}
      {scannerChooserOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden bg-black/55 backdrop-blur-xs flex items-end sm:items-center justify-center p-3 animate-in fade-in-0 duration-150"
          onClick={() => setScannerChooserOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-3xl bg-background border border-border shadow-2xl p-4 space-y-3 animate-in slide-in-from-bottom-4 duration-150 mb-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-foreground">
                  Choose Scanner Mode
                </h3>
                <p className="text-[11px] text-muted-foreground">
                  Select Normal QR Scan or Type A &amp; B Split Tool Scanner
                </p>
              </div>
              <button
                type="button"
                onClick={() => setScannerChooserOpen(false)}
                className="rounded-full p-1 text-muted-foreground hover:text-foreground hover:bg-muted cursor-pointer"
                aria-label="Close scanner options"
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="space-y-2">
              {/* Option 1: Normal Scan */}
              <button
                type="button"
                onClick={() => handleOpenScannerPath("/qr-scanner")}
                className="w-full flex items-center gap-3 p-3 rounded-2xl border border-border/80 bg-muted/30 hover:bg-muted/60 active:scale-[0.99] transition-all text-left cursor-pointer"
              >
                <div className="size-10 rounded-xl bg-primary/12 text-primary flex items-center justify-center shrink-0">
                  <QrCode className="size-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-foreground">Normal Scan</p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    Scan single QR code to inspect tool details &amp; validity
                  </p>
                </div>
                <ChevronRight className="size-4 text-muted-foreground shrink-0" />
              </button>

              {/* Option 2: Split Tool Scanner */}
              <button
                type="button"
                onClick={() => handleOpenScannerPath("/split-tool-scanner")}
                className="w-full flex items-center gap-3 p-3 rounded-2xl border border-border/80 bg-muted/30 hover:bg-muted/60 active:scale-[0.99] transition-all text-left cursor-pointer"
              >
                <div className="size-10 rounded-xl bg-sky-500/15 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
                  <Layers className="size-5" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-foreground">
                    Split Tool Scanner
                  </p>
                  <p className="text-[11px] text-muted-foreground truncate">
                    Scan 2 tools to match Type A &amp; Type B in same store
                  </p>
                </div>
                <ChevronRight className="size-4 text-muted-foreground shrink-0" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom Navigation Bar */}
      <nav
        aria-label="Mobile Bottom Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 block md:hidden bg-background/95 backdrop-blur-md border-t border-border shadow-[0_-2px_12px_rgba(0,0,0,0.06)] dark:shadow-[0_-2px_12px_rgba(0,0,0,0.3)] pb-[env(safe-area-inset-bottom)]"
      >
        {isGuest ? (
          <div className="grid grid-cols-3 h-16 items-center px-2">
            {/* 1. Normal Scan */}
            <button
              type="button"
              onClick={() => navigate("/qr-scanner")}
              className={`flex flex-col items-center justify-center py-1 transition-colors cursor-pointer ${
                isNormalScanner
                  ? "text-primary font-bold"
                  : "text-muted-foreground hover:text-foreground font-medium"
              }`}
            >
              <QrCode className="size-5" strokeWidth={isNormalScanner ? 2.5 : 1.8} />
              <span className="text-[10.5px] mt-1 tracking-tight">Normal Scan</span>
            </button>

            {/* 2. Center Scanner Mode Chooser */}
            <div className="flex flex-col items-center justify-center -mt-5">
              <button
                type="button"
                onClick={() => setScannerChooserOpen(true)}
                className="flex items-center justify-center size-13 rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/35 hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                aria-label="Scanner Options"
              >
                <QrCode className="size-6 text-white" strokeWidth={2.2} />
              </button>
              <span
                className={`text-[10.5px] mt-1 tracking-tight font-semibold ${
                  isScannerActive ? "text-primary" : "text-muted-foreground"
                }`}
              >
                Scanner
              </span>
            </div>

            {/* 3. Split Tool Scanner */}
            <button
              type="button"
              onClick={() => navigate("/split-tool-scanner")}
              className={`flex flex-col items-center justify-center py-1 transition-colors cursor-pointer ${
                isSplitScanner
                  ? "text-primary font-bold"
                  : "text-muted-foreground hover:text-foreground font-medium"
              }`}
            >
              <Layers className="size-5" strokeWidth={isSplitScanner ? 2.5 : 1.8} />
              <span className="text-[10.5px] mt-1 tracking-tight">Split Scan</span>
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-5 h-16 items-center px-1">
            {/* 1. Home */}
            <button
              type="button"
              onClick={() => navigate(homeTarget)}
              className={`flex flex-col items-center justify-center py-1 transition-colors cursor-pointer ${
                isHomeActive
                  ? "text-primary font-bold"
                  : "text-muted-foreground hover:text-foreground font-medium"
              }`}
            >
              <Home className="size-5" strokeWidth={isHomeActive ? 2.5 : 1.8} />
              <span className="text-[10.5px] mt-1 tracking-tight">Home</span>
            </button>

            {/* 2. Projects / Stores */}
            <button
              type="button"
              onClick={() => navigate(siteTarget)}
              className={`flex flex-col items-center justify-center py-1 transition-colors cursor-pointer ${
                isProjectsActive
                  ? "text-primary font-bold"
                  : "text-muted-foreground hover:text-foreground font-medium"
              }`}
            >
              {canProjects ? (
                <Folder className="size-5" strokeWidth={isProjectsActive ? 2.5 : 1.8} />
              ) : (
                <Store className="size-5" strokeWidth={isProjectsActive ? 2.5 : 1.8} />
              )}
              <span className="text-[10.5px] mt-1 tracking-tight">{siteLabel}</span>
            </button>

            {/* 3. Scanner (Center Elevated Button -> Shows 2 Options) */}
            <div className="flex flex-col items-center justify-center -mt-5">
              <button
                type="button"
                onClick={() => setScannerChooserOpen(true)}
                className="flex items-center justify-center size-13 rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/35 hover:scale-105 active:scale-95 transition-transform cursor-pointer"
                aria-label="Scanner Options"
              >
                <QrCode className="size-6 text-white" strokeWidth={2.2} />
              </button>
              <span
                className={`text-[10.5px] mt-1 tracking-tight font-semibold ${
                  isScannerActive ? "text-primary" : "text-muted-foreground"
                }`}
              >
                Scanner
              </span>
            </div>

            {/* 4. Challans / Scrap / Split Scan */}
            <button
              type="button"
              onClick={() => navigate(fourthTab.path)}
              className={`flex flex-col items-center justify-center py-1 transition-colors cursor-pointer ${
                fourthTab.active
                  ? "text-primary font-bold"
                  : "text-muted-foreground hover:text-foreground font-medium"
              }`}
            >
              <fourthTab.icon
                className="size-5"
                strokeWidth={fourthTab.active ? 2.5 : 1.8}
              />
              <span className="text-[10.5px] mt-1 tracking-tight">
                {fourthTab.label}
              </span>
            </button>

            {/* 5. Menu (Opens Full Sidebar Drawer for All Pages) */}
            <button
              type="button"
              onClick={() => toggleSidebar()}
              className="flex flex-col items-center justify-center py-1 transition-colors text-muted-foreground hover:text-foreground font-medium cursor-pointer"
            >
              <Menu className="size-5" strokeWidth={1.8} />
              <span className="text-[10.5px] mt-1 tracking-tight">Menu</span>
            </button>
          </div>
        )}
      </nav>
    </>
  )
}
