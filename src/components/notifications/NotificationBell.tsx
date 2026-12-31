import { useState, useEffect, useRef, useCallback, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import {
    Bell,
    CheckCircle2,
    Clock,
    X,
    RotateCw,
    ChevronRight,
    ShieldAlert,
    Wrench,
    AlertTriangle,
    Trash2,
    CheckCheck
} from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import guestUserService, {
    type GuestUserRecord
} from "@/services/guestUser.service"
import toolService, {
    type ExpiringToolNotificationRecord
} from "@/services/tool.service"
import { useAuth } from "@/contexts/AuthContext"
import { hasPagePermission } from "@/utils/navigation"

export function NotificationBell() {
    const navigate = useNavigate()
    const { user } = useAuth()
    const [isOpen, setIsOpen] = useState(false)
    const [loading, setLoading] = useState(false)

    // Guest users notifications state
    const [expiringGuests, setExpiringGuests] = useState<GuestUserRecord[]>([])

    // Tools validity expiry notifications state (expired + expiring within 3 months)
    const [expiringTools, setExpiringTools] = useState<ExpiringToolNotificationRecord[]>([])

    // Tab state: "all" | "tools" | "guests"
    const [activeTab, setActiveTab] = useState<"all" | "tools" | "guests">("all")

    // Tool sub-filter: "all" | "expired" | "expiring_soon"
    const [toolSubFilter, setToolSubFilter] = useState<"all" | "expired" | "expiring_soon">("all")

    // Action loading state
    const [actionLoading, setActionLoading] = useState(false)

    // Inline guest rejection state
    const [rejectingGuestId, setRejectingGuestId] = useState<string | null>(null)

    const popoverRef = useRef<HTMLDivElement>(null)
    const bellButtonRef = useRef<HTMLButtonElement>(null)

    // Check if user has permission to manage guests
    const canManageGuests =
        user?.role === "Admin" ||
        (user?.role !== "Subuser" && (Boolean(user?.canCreateUser) || hasPagePermission(user?.allowedPages, "/users")))

    // Load all notifications (Tools + Guests)
    const loadAllNotifications = useCallback(async (showSpinner = false) => {
        if (!user || user.role === "Guest") return
        if (showSpinner) setLoading(true)
        try {
            const promises: Promise<any>[] = [
                toolService.getExpiringNotifications().catch(err => {
                    console.error("[NotificationBell] Failed to fetch tool expiry alerts:", err)
                    return { success: false, data: [] }
                })
            ]

            if (canManageGuests) {
                promises.push(
                    guestUserService.getExpiringNotifications().catch(err => {
                        console.error("[NotificationBell] Failed to fetch guest expiry alerts:", err)
                        return { success: false, data: [] }
                    })
                )
            }

            const [toolRes, guestRes] = await Promise.all(promises)

            if (toolRes?.success && Array.isArray(toolRes.data)) {
                setExpiringTools(toolRes.data)
            }
            if (guestRes?.success && Array.isArray(guestRes.data)) {
                setExpiringGuests(guestRes.data)
            }
        } finally {
            if (showSpinner) setLoading(false)
        }
    }, [user, canManageGuests])

    // Initial load + poll every 30 seconds + instant update on relevant events
    useEffect(() => {
        if (!user || user.role === "Guest") return
        loadAllNotifications()
        const interval = setInterval(() => {
            loadAllNotifications()
        }, 30000)

        const handleUpdate = () => {
            loadAllNotifications()
        }
        window.addEventListener('guest-users-updated', handleUpdate)
        window.addEventListener('tools-updated', handleUpdate)
        window.addEventListener('tool-inspection-updated', handleUpdate)

        return () => {
            clearInterval(interval)
            window.removeEventListener('guest-users-updated', handleUpdate)
            window.removeEventListener('tools-updated', handleUpdate)
            window.removeEventListener('tool-inspection-updated', handleUpdate)
        }
    }, [user, loadAllNotifications])

    // Refresh when popover opens (silent background sync if already cached)
    useEffect(() => {
        if (isOpen && user) {
            const hasCached = expiringTools.length > 0 || expiringGuests.length > 0;
            loadAllNotifications(!hasCached);
        }
    }, [isOpen, user, loadAllNotifications, expiringTools.length, expiringGuests.length])

    // Close on outside click or Escape key
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (
                popoverRef.current &&
                !popoverRef.current.contains(event.target as Node) &&
                bellButtonRef.current &&
                !bellButtonRef.current.contains(event.target as Node)
            ) {
                setIsOpen(false)
                setRejectingGuestId(null)
            }
        }

        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === "Escape") {
                setIsOpen(false)
                setRejectingGuestId(null)
            }
        }

        if (isOpen) {
            document.addEventListener("mousedown", handleClickOutside)
            document.addEventListener("keydown", handleKeyDown)
        }

        return () => {
            document.removeEventListener("mousedown", handleClickOutside)
            document.removeEventListener("keydown", handleKeyDown)
        }
    }, [isOpen])

    // Navigate to Guest Management Page to extend the guest user
    const handleNavigateToExtend = (guest: GuestUserRecord) => {
        setIsOpen(false)
        setRejectingGuestId(null)
        navigate(`/users?tab=guests&extendGuestId=${guest._id}`)
    }

    // Handle Reject Extension (Declines extra duration; access stays Active until scheduled expiresAt)
    const handleConfirmReject = async (guest: GuestUserRecord) => {
        if (!guest) return
        setActionLoading(true)
        try {
            const res = await guestUserService.rejectGuestUser(
                guest._id,
                "Extension declined by administrator - access remains valid until scheduled validity end",
                false // immediate = false
            )
            if (res.success) {
                const expDateStr = new Date(guest.expiresAt).toLocaleDateString("en-IN", { month: "short", day: "numeric" }) + " at " + new Date(guest.expiresAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
                toast.info(`Extension declined for ${guest.name}. Access remains active until ${expDateStr}.`)
                setExpiringGuests((prev) => prev.filter((g) => g._id !== guest._id))
                setRejectingGuestId(null)
                window.dispatchEvent(new Event('guest-users-updated'))
                loadAllNotifications()
            }
        } catch (err: any) {
            const msg = err?.response?.data?.message || err.message || "Failed to decline extension"
            toast.error(msg)
        } finally {
            setActionLoading(false)
        }
    }

    // Dismissed / Cleared Notification IDs state
    const [dismissedToolIds, setDismissedToolIds] = useState<Set<string>>(() => {
        try {
            const saved = localStorage.getItem("dismissed_tool_notification_ids")
            return saved ? new Set(JSON.parse(saved)) : new Set()
        } catch {
            return new Set()
        }
    })

    const [dismissedGuestIds, setDismissedGuestIds] = useState<Set<string>>(() => {
        try {
            const saved = localStorage.getItem("dismissed_guest_notification_ids")
            return saved ? new Set(JSON.parse(saved)) : new Set()
        } catch {
            return new Set()
        }
    })

    // Active un-dismissed notifications
    const visibleTools = useMemo(
        () => expiringTools.filter(t => !dismissedToolIds.has(t._id)),
        [expiringTools, dismissedToolIds]
    )

    const visibleGuests = useMemo(
        () => expiringGuests.filter(g => !dismissedGuestIds.has(g._id)),
        [expiringGuests, dismissedGuestIds]
    )

    // Handle Clear All Notifications
    const handleClearAll = () => {
        const newToolIds = new Set([...dismissedToolIds, ...expiringTools.map(t => t._id)])
        const newGuestIds = new Set([...dismissedGuestIds, ...expiringGuests.map(g => g._id)])

        const prevToolIds = new Set(dismissedToolIds)
        const prevGuestIds = new Set(dismissedGuestIds)

        setDismissedToolIds(newToolIds)
        setDismissedGuestIds(newGuestIds)

        try {
            localStorage.setItem("dismissed_tool_notification_ids", JSON.stringify(Array.from(newToolIds)))
            localStorage.setItem("dismissed_guest_notification_ids", JSON.stringify(Array.from(newGuestIds)))
        } catch (e) {
            console.error(e)
        }

        toast.success("All notifications cleared", {
            action: {
                label: "Undo",
                onClick: () => {
                    setDismissedToolIds(prevToolIds)
                    setDismissedGuestIds(prevGuestIds)
                    try {
                        localStorage.setItem("dismissed_tool_notification_ids", JSON.stringify(Array.from(prevToolIds)))
                        localStorage.setItem("dismissed_guest_notification_ids", JSON.stringify(Array.from(prevGuestIds)))
                    } catch (e) {
                        console.error(e)
                    }
                }
            }
        })
    }

    // Handle Restore Cleared Notifications
    const handleRestoreAll = () => {
        setDismissedToolIds(new Set())
        setDismissedGuestIds(new Set())
        try {
            localStorage.removeItem("dismissed_tool_notification_ids")
            localStorage.removeItem("dismissed_guest_notification_ids")
        } catch (e) {
            console.error(e)
        }
        toast.info("Notifications restored")
    }

    // Computed counts
    const effectiveGuestsCount = canManageGuests ? visibleGuests.length : 0
    const totalUnreadCount = visibleTools.length + effectiveGuestsCount
    const expiredTools = useMemo(() => visibleTools.filter(t => t.isExpired), [visibleTools])
    const expiringSoonTools = useMemo(() => visibleTools.filter(t => !t.isExpired), [visibleTools])

    const filteredTools = useMemo(() => {
        if (toolSubFilter === "expired") return expiredTools
        if (toolSubFilter === "expiring_soon") return expiringSoonTools
        return visibleTools
    }, [toolSubFilter, expiredTools, expiringSoonTools, visibleTools])

    const hasExpiredItems = expiredTools.length > 0 || visibleGuests.some(g => g.isExpired)

    // If no user is logged in, do not display bell
    if (!user) {
        return null
    }

    if (!user || user.role === "Guest") {
        return null
    }

    return (
        <div className="relative">
            {/* Top-Right Notification Bell Trigger Button */}
            <button
                ref={bellButtonRef}
                type="button"
                onClick={() => setIsOpen((prev) => !prev)}
                className={cn(
                    "relative size-9 flex items-center justify-center rounded-xl text-foreground/80 hover:text-foreground hover:bg-muted/70 transition-all duration-200 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/40",
                    isOpen && "bg-muted text-primary ring-2 ring-primary/20"
                )}
                aria-label="View notifications"
                title="Expiry & Compliance Notifications"
            >
                <Bell className="size-4.5 transition-transform duration-200 hover:rotate-6" />

                {/* Unread Expiry Count Badge */}
                {totalUnreadCount > 0 && (
                    <span className={cn(
                        "absolute -top-0.5 -right-0.5 flex items-center justify-center min-w-4.5 h-4.5 px-1 rounded-full text-[10px] font-black text-white shadow-xs ring-2 ring-background animate-pulse",
                        hasExpiredItems ? "bg-rose-500" : "bg-amber-500"
                    )}>
                        {totalUnreadCount > 99 ? "99+" : totalUnreadCount}
                    </span>
                )}
            </button>

            {/* Notification Popover Dropdown Panel */}
            {isOpen && (
                <div
                    ref={popoverRef}
                    className="absolute right-0 top-full mt-2 w-[420px] sm:w-[470px] max-w-[calc(100vw-1.5rem)] rounded-2xl border border-border bg-background shadow-2xl z-50 overflow-hidden flex flex-col animate-in fade-in-0 zoom-in-95 duration-150"
                    style={{ maxHeight: "calc(100vh - 5rem)" }}
                >
                    {/* Header */}
                    <div className="flex items-center justify-between px-4 py-3 border-b border-border bg-muted/20">
                        <div className="flex items-center gap-2.5">
                            <div className={cn(
                                "size-8 rounded-xl flex items-center justify-center border",
                                hasExpiredItems
                                    ? "bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20"
                                    : "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20"
                            )}>
                                {hasExpiredItems ? (
                                    <AlertTriangle className="size-4" />
                                ) : (
                                    <Clock className="size-4" />
                                )}
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h3 className="font-bold text-sm text-foreground tracking-tight leading-none">
                                        Notifications
                                    </h3>
                                    {totalUnreadCount > 0 && (
                                        <span className={cn(
                                            "rounded-full text-[10px] font-bold px-2 py-0.5 border",
                                            hasExpiredItems
                                                ? "bg-rose-500/10 text-rose-700 dark:text-rose-400 border-rose-500/20"
                                                : "bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20"
                                        )}>
                                            {totalUnreadCount} Active Alert{totalUnreadCount === 1 ? "" : "s"}
                                        </span>
                                    )}
                                </div>
                                <span className="text-[11px] text-muted-foreground mt-0.5 block">
                                    Tool Validity & Guest Compliance
                                </span>
                            </div>
                        </div>

                        {/* Top-Right Header Actions */}
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                onClick={() => loadAllNotifications(true)}
                                title="Refresh alerts"
                                disabled={loading}
                                className="size-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <RotateCw className={cn("size-3.5", loading && "animate-spin text-primary")} />
                            </button>

                            <button
                                type="button"
                                onClick={() => setIsOpen(false)}
                                title="Close"
                                className="size-7 rounded-lg text-muted-foreground hover:text-foreground hover:bg-muted flex items-center justify-center transition-colors cursor-pointer"
                            >
                                <X className="size-4" />
                            </button>
                        </div>
                    </div>

                    {/* Category Navigation Tabs */}
                    <div className="flex items-center gap-1.5 px-3 py-2 bg-white dark:bg-[#181818] border-b border-border/60">
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab("all")
                                setToolSubFilter("all")
                            }}
                            className={cn(
                                "flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border text-center",
                                activeTab === "all"
                                    ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                                    : "bg-white dark:bg-[#262626] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#333333] hover:bg-slate-50"
                            )}
                        >
                            All ({totalUnreadCount})
                        </button>
                        <button
                            type="button"
                            onClick={() => {
                                setActiveTab("tools")
                                setToolSubFilter("all")
                            }}
                            className={cn(
                                "flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border flex items-center justify-center gap-1.5",
                                activeTab === "tools"
                                    ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                                    : "bg-white dark:bg-[#262626] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#333333] hover:bg-slate-50"
                            )}
                        >
                            <Wrench className="size-3" />
                            Tools ({visibleTools.length})
                        </button>
                        {canManageGuests && (
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab("guests")
                                    setToolSubFilter("all")
                                }}
                                className={cn(
                                    "flex-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer border flex items-center justify-center gap-1.5",
                                    activeTab === "guests"
                                        ? "bg-blue-600 text-white border-blue-600 shadow-2xs"
                                        : "bg-white dark:bg-[#262626] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#333333] hover:bg-slate-50"
                                )}
                            >
                                <Clock className="size-3" />
                                Guests ({effectiveGuestsCount})
                            </button>
                        )}
                    </div>

                    {/* Optional Tool Sub-filter Pills (when viewing Tools or when tools exist) */}
                    {(activeTab === "tools" || (activeTab === "all" && visibleTools.length > 0)) && (
                        <div className="flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 dark:bg-[#121212] border-b border-border/50 text-[11px]">
                            <span className="text-muted-foreground font-medium mr-0.5 text-[10.5px]">Filter:</span>
                            <button
                                type="button"
                                onClick={() => setToolSubFilter("all")}
                                className={cn(
                                    "px-2.5 py-0.5 rounded-full font-semibold transition-all cursor-pointer border",
                                    toolSubFilter === "all"
                                        ? "bg-blue-600 text-white border-blue-600"
                                        : "bg-white dark:bg-[#1E1E1E] text-slate-600 dark:text-slate-300 border-slate-200 dark:border-[#2E2E33] hover:text-foreground"
                                )}
                            >
                                All ({visibleTools.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab("tools")
                                    setToolSubFilter("expired")
                                }}
                                className={cn(
                                    "px-2.5 py-0.5 rounded-full font-semibold transition-all cursor-pointer inline-flex items-center gap-1 border",
                                    toolSubFilter === "expired"
                                        ? "bg-rose-500/15 text-rose-700 dark:text-rose-400 border-rose-500/30 font-bold"
                                        : "bg-white dark:bg-[#1E1E1E] text-muted-foreground border-slate-200 dark:border-[#2E2E33] hover:text-rose-600"
                                )}
                            >
                                <span className="size-1.5 rounded-full bg-rose-500" />
                                Expired ({expiredTools.length})
                            </button>
                            <button
                                type="button"
                                onClick={() => {
                                    setActiveTab("tools")
                                    setToolSubFilter("expiring_soon")
                                }}
                                className={cn(
                                    "px-2.5 py-0.5 rounded-full font-semibold transition-all cursor-pointer inline-flex items-center gap-1 border",
                                    toolSubFilter === "expiring_soon"
                                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30 font-bold"
                                        : "bg-white dark:bg-[#1E1E1E] text-muted-foreground border-slate-200 dark:border-[#2E2E33] hover:text-amber-600"
                                )}
                            >
                                <span className="size-1.5 rounded-full bg-amber-500" />
                                In 3 Mos ({expiringSoonTools.length})
                            </button>
                        </div>
                    )}

                    {/* Scrollable Notification Cards List */}
                    <div className="overflow-y-auto h-[460px] overscroll-contain bg-slate-50 dark:bg-[#121212] p-3 space-y-3">
                        {loading && totalUnreadCount === 0 ? (
                            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground gap-2">
                                <RotateCw className="size-6 animate-spin text-primary" />
                                <span className="text-xs font-medium">Checking tool validity & guest compliance...</span>
                            </div>
                        ) : totalUnreadCount === 0 ? (
                            /* Global Empty State */
                            <div className="flex flex-col items-center justify-center py-12 px-6 text-center">
                                <div className="size-12 rounded-2xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-600 dark:text-emerald-400 mb-3 shadow-2xs">
                                    <CheckCircle2 className="size-6" />
                                </div>
                                <h4 className="font-bold text-sm text-foreground">
                                    No Pending Expiry Alerts
                                </h4>
                                <p className="text-xs text-muted-foreground mt-1 max-w-[280px] leading-relaxed">
                                    {(dismissedToolIds.size > 0 || dismissedGuestIds.size > 0)
                                        ? "All active alerts have been cleared."
                                        : "All equipment validities and guest user accounts are in compliance. Any tool expired or expiring within 3 months will appear here."}
                                </p>
                                {(dismissedToolIds.size > 0 || dismissedGuestIds.size > 0) && (
                                    <Button
                                        type="button"
                                        variant="outline"
                                        size="sm"
                                        onClick={handleRestoreAll}
                                        className="mt-3.5 text-xs font-semibold h-7.5 rounded-lg cursor-pointer flex items-center gap-1.5"
                                    >
                                        <RotateCw className="size-3" />
                                        <span>Restore Cleared Alerts</span>
                                    </Button>
                                )}
                            </div>
                        ) : (
                            <>
                                {/* 1. TOOLS SECTION */}
                                {(activeTab === "all" || activeTab === "tools") && (
                                    <>
                                        {activeTab === "all" && filteredTools.length > 0 && effectiveGuestsCount > 0 && (
                                            <div className="px-1 pt-0.5 text-[10.5px] font-bold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
                                                <span>Tool Validity Alerts ({filteredTools.length})</span>
                                                <button
                                                    type="button"
                                                    onClick={() => navigate("/tools?expiryStatus=expired")}
                                                    className="text-primary hover:underline font-semibold lowercase tracking-normal flex items-center gap-0.5 cursor-pointer"
                                                >
                                                    view all tools <ChevronRight className="size-3" />
                                                </button>
                                            </div>
                                        )}

                                        {filteredTools.map((tool) => {
                                            const isExpired = Boolean(tool.isExpired)
                                            const daysOverdue = tool.daysOverdue ?? 0
                                            const daysRemaining = tool.daysRemaining ?? 0
                                            const projName = tool.project?.name || tool.project?.projectCode || "Enterprise Fleet"
                                            const storeName = tool.currentSite?.name || "Main Yard"
                                            const validityText = tool.validityPeriod || "1 Year"
                                            const dueDateFormatted = tool.nextInspectionDueDate ? new Date(tool.nextInspectionDueDate).toLocaleDateString("en-IN", {
                                                month: "short",
                                                day: "numeric",
                                                year: "numeric"
                                            }) : "Pending Inspection"

                                            return (
                                                <div
                                                    key={tool._id}
                                                    onClick={() => {
                                                        setIsOpen(false)
                                                        const storeId = tool.currentSite?._id || 'all'
                                                        navigate(`/stores/${storeId}/tools?search=${encodeURIComponent(tool.toolId || '')}`)
                                                    }}
                                                    className="p-3.5 rounded-2xl border border-slate-200 dark:border-[#2E2E33] bg-white dark:bg-[#1E1E1E] shadow-xs hover:shadow-sm hover:border-indigo-200 dark:hover:border-indigo-500/40 transition-all flex flex-col gap-2.5 cursor-pointer"
                                                >
                                                    {/* Top Row: Squircle Icon + Title + ID Pill + Status Badge */}
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <div className="size-10 rounded-xl flex items-center justify-center shrink-0 bg-indigo-50 dark:bg-indigo-500/15 border border-blue-100 dark:border-indigo-500/30 text-indigo-600 dark:text-indigo-400">
                                                                <Wrench className="size-4.5" />
                                                            </div>
                                                            <div className="min-w-0 flex flex-col gap-1">
                                                                <span className="font-bold text-sm text-slate-900 dark:text-white truncate leading-tight" title={tool.description || "Equipment Unit"}>
                                                                    {tool.description || "Equipment Unit"}
                                                                </span>
                                                                <div className="flex items-center gap-1.5 min-w-0">
                                                                    <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">ID:</span>
                                                                    <span className="font-mono font-bold text-[11px] text-slate-800 dark:text-slate-200 bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md px-1.5 py-0.5 truncate" title={tool.toolId}>
                                                                        {tool.toolId || "Tool"}
                                                                    </span>
                                                                </div>
                                                            </div>
                                                        </div>

                                                        {/* Status Badge */}
                                                        <span
                                                            className={cn(
                                                                "text-[10px] font-extrabold px-2 py-0.5 rounded-md shrink-0 inline-flex items-center gap-1 border whitespace-nowrap uppercase tracking-wide",
                                                                isExpired
                                                                    ? "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30"
                                                                    : "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30"
                                                            )}
                                                        >
                                                            {isExpired ? (
                                                                <>
                                                                    <AlertTriangle className="size-2.5" />
                                                                    <span>{daysOverdue > 0 ? `Expired ${daysOverdue}d ago` : "Expired"}</span>
                                                                </>
                                                            ) : (
                                                                <>
                                                                    <Clock className="size-2.5" />
                                                                    <span>In {daysRemaining}d</span>
                                                                </>
                                                            )}
                                                        </span>
                                                    </div>

                                                    {/* Contained Inset Specs Box */}
                                                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-[11.5px]">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="text-slate-500 dark:text-slate-400 shrink-0">Project:</span>
                                                            <span className="font-bold text-slate-900 dark:text-slate-100 truncate" title={projName}>{projName}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="text-slate-500 dark:text-slate-400 shrink-0">Store:</span>
                                                            <span className="font-bold text-slate-900 dark:text-slate-100 truncate" title={storeName}>{storeName}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="text-slate-500 dark:text-slate-400 shrink-0">Validity:</span>
                                                            <span className="font-bold text-slate-900 dark:text-slate-100 truncate">{validityText}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="text-slate-500 dark:text-slate-400 shrink-0">Due:</span>
                                                            <span className="font-bold font-mono text-slate-900 dark:text-slate-100 truncate">{dueDateFormatted}</span>
                                                        </div>
                                                    </div>

                                                    {/* Bottom Action Row */}
                                                    <div className="flex items-center justify-between pt-2.5 border-t border-slate-100 dark:border-zinc-800">
                                                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                                                            <Clock className={cn("size-3.5", isExpired ? "text-rose-500" : "text-amber-500")} />
                                                            {isExpired ? "Inspection Overdue" : "Renewal Due Soon"}
                                                        </span>

                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation()
                                                                setIsOpen(false)
                                                                const storeId = tool.currentSite?._id || 'all'
                                                                navigate(`/stores/${storeId}/tools?search=${encodeURIComponent(tool.toolId || '')}`)
                                                            }}
                                                            className="px-3 py-1.5 text-xs font-bold bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-600 dark:text-indigo-400 border border-blue-100 dark:border-indigo-500/30 rounded-lg cursor-pointer inline-flex items-center gap-1 transition-colors"
                                                        >
                                                            View in Store
                                                            <ChevronRight className="size-3.5" />
                                                        </button>
                                                    </div>
                                                </div>
                                            )
                                        })}

                                        {activeTab === "tools" && filteredTools.length === 0 && (
                                            <div className="h-full flex items-center justify-center py-12 px-6 text-center text-xs text-muted-foreground">
                                                {toolSubFilter === "expiring_soon"
                                                    ? "No tools expiring within the next 3 months."
                                                    : toolSubFilter === "expired"
                                                    ? "No expired tools found."
                                                    : "No tools match the selected filter."}
                                            </div>
                                        )}
                                    </>
                                )}

                                {/* 2. GUEST USERS SECTION (hidden when filtering tools by Expired / In 3 Months) */}
                                {canManageGuests && (activeTab === "guests" || (activeTab === "all" && toolSubFilter === "all")) && (
                                    <>
                                        {activeTab === "all" && visibleGuests.length > 0 && (
                                            <div className="px-1 pt-1 text-[10.5px] font-bold text-muted-foreground uppercase tracking-wider flex items-center justify-between">
                                                <span>Guest Access Expiry (Day 14 Alerts) ({visibleGuests.length})</span>
                                                <button
                                                    type="button"
                                                    onClick={() => navigate("/users?tab=guests")}
                                                    className="text-primary hover:underline font-semibold lowercase tracking-normal flex items-center gap-0.5 cursor-pointer"
                                                >
                                                    open guests <ChevronRight className="size-3" />
                                                </button>
                                            </div>
                                        )}

                                        {visibleGuests.map((guest) => {
                                            const hoursLeft = guest.hoursRemaining ?? 24
                                            const daysLeft = guest.daysRemaining ?? 1
                                            const isExpired = Boolean(guest.isExpired)

                                            return (
                                                <div
                                                    key={guest._id}
                                                    className="p-3.5 rounded-2xl border border-slate-200 dark:border-[#2E2E33] bg-white dark:bg-[#1E1E1E] shadow-xs hover:shadow-sm transition-all flex flex-col gap-2.5"
                                                >
                                                    {/* Card Top Row: Squircle Avatar + Name + Phone Pill + Expiry Badge */}
                                                    <div className="flex items-start justify-between gap-2">
                                                        <div className="flex items-center gap-3 min-w-0">
                                                            <div className="size-10 rounded-xl flex items-center justify-center shrink-0 bg-indigo-50 dark:bg-indigo-500/15 border border-blue-100 dark:border-indigo-500/30 font-extrabold text-sm uppercase text-indigo-600 dark:text-indigo-400">
                                                                {isExpired ? (
                                                                    <ShieldAlert className="size-4.5 text-rose-500" />
                                                                ) : (
                                                                    guest.name ? guest.name.charAt(0).toUpperCase() : "G"
                                                                )}
                                                            </div>
                                                            <div className="min-w-0 flex flex-col gap-1">
                                                                <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate leading-tight">
                                                                    {guest.name}
                                                                </h4>
                                                                <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-zinc-800 border border-slate-200 dark:border-zinc-700 rounded-md px-1.5 py-0.5 font-mono truncate w-fit">
                                                                    {guest.formattedPhone || `+91 ${guest.phone}`}
                                                                </span>
                                                            </div>
                                                        </div>

                                                        {/* Expiry Pill */}
                                                        <span
                                                            className={cn(
                                                                "text-[10px] font-extrabold px-2 py-0.5 rounded-md shrink-0 inline-flex items-center gap-1 border whitespace-nowrap uppercase tracking-wide",
                                                                isExpired
                                                                    ? "bg-rose-50 dark:bg-rose-500/15 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-500/30"
                                                                    : "bg-amber-50 dark:bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-200 dark:border-amber-500/30"
                                                            )}
                                                        >
                                                            <Clock className="size-2.5" />
                                                            {isExpired
                                                                ? "Expired"
                                                                : daysLeft <= 1
                                                                ? `In ${hoursLeft}h`
                                                                : `In ${daysLeft}d`}
                                                        </span>
                                                    </div>

                                                    {/* Contained Inset Specs Box */}
                                                    <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-zinc-900 border border-slate-200 dark:border-zinc-800 text-[11.5px]">
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="text-slate-500 dark:text-slate-400 shrink-0">Org:</span>
                                                            <span className="font-bold text-slate-900 dark:text-slate-100 truncate">{guest.organization || "Independent Inspector"}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="text-slate-500 dark:text-slate-400 shrink-0">Purpose:</span>
                                                            <span className="font-bold text-slate-900 dark:text-slate-100 truncate">{guest.purpose || "Audits & Tracking"}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="text-slate-500 dark:text-slate-400 shrink-0">By:</span>
                                                            <span className="font-bold text-slate-900 dark:text-slate-100 truncate">{guest.createdBy?.name || "Admin"}</span>
                                                        </div>
                                                        <div className="flex items-center gap-1.5 min-w-0">
                                                            <span className="text-slate-500 dark:text-slate-400 shrink-0">Valid:</span>
                                                            <span className="font-bold font-mono text-slate-900 dark:text-slate-100 truncate">
                                                                {new Date(guest.expiresAt).toLocaleDateString("en-IN", {
                                                                    month: "short",
                                                                    day: "numeric",
                                                                    year: "numeric"
                                                                })}
                                                            </span>
                                                        </div>
                                                    </div>

                                                    {/* Actions: Inline Reject or Navigate to Guest Page for Extension */}
                                                    {rejectingGuestId === guest._id ? (
                                                        /* Inline Rejection Confirmation Box */
                                                        <div className="p-3 rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 space-y-2.5 animate-in fade-in-0 duration-150">
                                                            <div className="flex items-start gap-2">
                                                                <Clock className="size-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                                                                <div className="min-w-0">
                                                                    <span className="text-xs font-bold text-amber-900 dark:text-amber-200 block">
                                                                        Decline Extension Request?
                                                                    </span>
                                                                    <span className="text-[11px] text-muted-foreground leading-snug block mt-0.5">
                                                                        No extra days will be added. <strong>{guest.name}</strong> will retain active access until scheduled expiry (<strong>{new Date(guest.expiresAt).toLocaleDateString("en-IN", { month: "short", day: "numeric" })} at {new Date(guest.expiresAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" })}</strong>), after which the account will expire automatically.
                                                                    </span>
                                                                </div>
                                                            </div>

                                                            <div className="flex items-center justify-end gap-2 pt-1">
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    variant="ghost"
                                                                    onClick={() => setRejectingGuestId(null)}
                                                                    disabled={actionLoading}
                                                                    className="h-7.5 px-3 text-xs cursor-pointer"
                                                                >
                                                                    Cancel
                                                                </Button>
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    onClick={() => handleConfirmReject(guest)}
                                                                    disabled={actionLoading}
                                                                    className="h-7.5 px-3 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white shadow-2xs cursor-pointer"
                                                                >
                                                                    {actionLoading ? "Updating..." : "Decline Extension"}
                                                                </Button>
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        /* Primary Action Buttons */
                                                        <div className="flex items-center gap-2 pt-2.5 border-t border-slate-100 dark:border-zinc-800">
                                                            <button
                                                                type="button"
                                                                onClick={() => setRejectingGuestId(guest._id)}
                                                                className="flex-1 py-1.5 px-2.5 text-xs font-bold text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/15 hover:bg-rose-100 dark:hover:bg-rose-500/25 border border-rose-200 dark:border-rose-500/30 rounded-lg cursor-pointer transition-colors"
                                                            >
                                                                Reject Extension
                                                            </button>

                                                            <button
                                                                type="button"
                                                                onClick={() => handleNavigateToExtend(guest)}
                                                                className="flex-1 py-1.5 px-2.5 text-xs font-bold bg-indigo-50 dark:bg-indigo-500/15 hover:bg-indigo-100 dark:hover:bg-indigo-500/25 text-indigo-600 dark:text-indigo-400 border border-blue-100 dark:border-indigo-500/30 rounded-lg cursor-pointer inline-flex items-center justify-center gap-1 transition-colors"
                                                            >
                                                                Confirm Extension
                                                                <ChevronRight className="size-3.5" />
                                                            </button>
                                                        </div>
                                                    )}
                                                </div>
                                            )
                                        })}

                                        {activeTab === "guests" && visibleGuests.length === 0 && (
                                            <div className="py-8 text-center text-xs text-muted-foreground">
                                                No pending guest expiry alerts.
                                            </div>
                                        )}
                                    </>
                                )}
                            </>
                        )}
                    </div>

                    {/* Popover Footer */}
                    <div className="px-4 py-2.5 border-t border-border bg-muted/20 flex items-center justify-between text-[11px] text-muted-foreground">
                        {totalUnreadCount > 0 ? (
                            <button
                                type="button"
                                onClick={handleClearAll}
                                className="font-bold text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 hover:underline cursor-pointer flex items-center gap-1.5 transition-colors"
                                title="Clear all active notifications"
                            >
                                <Trash2 className="size-3.5" />
                                <span>Clear All</span>
                            </button>
                        ) : (
                            <span className="font-medium text-muted-foreground flex items-center gap-1.5">
                                <CheckCheck className="size-3.5 text-emerald-600 dark:text-emerald-400" />
                                <span>All clear</span>
                            </span>
                        )}
                        <div className="flex items-center gap-2">
                            {activeTab === "guests" ? (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsOpen(false)
                                        navigate("/users?tab=guests")
                                    }}
                                    className="font-bold text-primary hover:underline cursor-pointer flex items-center gap-1"
                                >
                                    Open Guest Management
                                    <ChevronRight className="size-3" />
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => {
                                        setIsOpen(false)
                                        navigate("/tools?expiryStatus=expired")
                                    }}
                                    className="font-bold text-primary hover:underline cursor-pointer flex items-center gap-1"
                                >
                                    View Expired Tools
                                    <ChevronRight className="size-3" />
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
