import * as React from "react"
import { useParams, useNavigate } from "react-router-dom"
import {
    Card,
    CardContent,
    CardDescription,
    CardHeader,
    CardTitle,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
    ShieldCheckIcon,
    FolderOpenIcon,
    StoreIcon,
    UserIcon,
    ShieldAlertIcon,
    Loader2,
    CheckIcon,
    LockIcon,
    LayoutDashboardIcon,
    UsersIcon,
    Settings2Icon,
    ArrowLeftIcon,
    SearchIcon,
    MailIcon,
    PhoneIcon,
    BadgeCheckIcon,
    XIcon,
    QrCode,
    Building2,
    ClipboardCheck,
    FileText,
    ArchiveIcon,
    BarChart3Icon,
    Trash2Icon
} from "lucide-react"
import projectService from "@/services/project.service"
import storeService from "@/services/store.service"
import userService from "@/services/user.service"
import type { UserRecord } from "@/services/user.service"
import { useAuth } from "@/contexts/AuthContext"
import { ADMIN_ALL_ALLOWED_PAGES, hasPagePermission, normalizeAllowedPages } from "@/utils/navigation"
import { toast } from "sonner"

const AVAILABLE_PAGES = [
    { title: "QR Scanner", url: "/qr-scanner", icon: QrCode, desc: "Scan tool QR codes & verify validity" },
    { title: "Dashboard", url: "/dashboard", icon: LayoutDashboardIcon, desc: "Overview analytics & KPIs" },
    { title: "Projects", url: "/projects", icon: FolderOpenIcon, desc: "Project directory, stores & tools" },
    { title: "Challan History", url: "/challans", icon: FileText, desc: "Delivery, return & transfer challans" },
    { title: "Scrap", url: "/scrap", icon: ArchiveIcon, desc: "Scrap register & tool disposal" },
    { title: "Profile Management", url: "/profiles", icon: Building2, desc: "Vendors, Subcontractors & Scrap Dealers" },
    { title: "Trash", url: "/trash", icon: Trash2Icon, desc: "Deleted tools archive & recovery" },
    { title: "Reports & Analytics", url: "/reports", icon: BarChart3Icon, desc: "Operational registers & audit manifests" },
    { title: "Users Management", url: "/users", icon: UsersIcon, desc: "Team list & access control" },
    { title: "Settings & Forms", url: "/settings", icon: Settings2Icon, desc: "System config & form builder" },
]

const avatarColors = [
    "bg-gradient-to-br from-blue-500 to-blue-700",
    "bg-gradient-to-br from-emerald-500 to-emerald-700",
    "bg-gradient-to-br from-purple-500 to-purple-700",
    "bg-gradient-to-br from-orange-500 to-orange-700",
    "bg-gradient-to-br from-red-500 to-red-700",
    "bg-gradient-to-br from-teal-500 to-teal-700",
    "bg-gradient-to-br from-yellow-500 to-yellow-700",
    "bg-gradient-to-br from-pink-500 to-pink-700",
]

export function UserAccessPage() {
    const { id } = useParams<{ id: string }>()
    const navigate = useNavigate()
    const { user: currentUser } = useAuth()

    const [userRecord, setUserRecord] = React.useState<UserRecord | null>(null)
    const [loading, setLoading] = React.useState(true)
    const [saving, setSaving] = React.useState(false)

    // Edit profile state (optional collapsible)
    const [isEditingProfile, setIsEditingProfile] = React.useState(false)
    const [name, setName] = React.useState("")
    const [email, setEmail] = React.useState("")
    const [phone, setPhone] = React.useState("")

    // Permissions and scopes state
    const [allowedPages, setAllowedPages] = React.useState<string[]>([])
    const [hasInspectionAccess, setHasInspectionAccess] = React.useState<boolean>(false)
    const [canCreateUser, setCanCreateUser] = React.useState<boolean>(false)
    const [parentUserRecord, setParentUserRecord] = React.useState<UserRecord | null>(null)
    const [allProjects, setAllProjects] = React.useState<any[]>([])
    const [allStores, setAllStores] = React.useState<any[]>([])
    const [selectedProjects, setSelectedProjects] = React.useState<string[]>([])
    const [selectedStores, setSelectedStores] = React.useState<string[]>([])

    // Search and filter states
    const [projectSearch, setProjectSearch] = React.useState("")
    const [projectFilter, setProjectFilter] = React.useState<"all" | "selected" | "unselected">("all")
    const [storeSearch, setStoreSearch] = React.useState("")
    const [storeFilter, setStoreFilter] = React.useState<"all" | "assigned" | "unassigned">("all")

    // Fetch initial user data, projects, and stores
    const loadAllData = React.useCallback(async () => {
        if (!id) return
        setLoading(true)
        try {
            const [userRes, projRes, storeRes] = await Promise.all([
                userService.getUserById(id),
                projectService.getProjects(),
                storeService.getStores(),
            ])

            if (userRes.success && userRes.data) {
                const u = userRes.data
                setUserRecord(u)
                setName(u.name || "")
                setEmail(u.email || "")
                setPhone(u.phonenumber || "")
                const initialPages = normalizeAllowedPages(
                    u.allowedPages || ["/dashboard", "/projects"]
                ).filter(p => p !== "/stores" && p !== "/tools")
                const withScanner = initialPages.includes("/qr-scanner") ? initialPages : ["/qr-scanner", ...initialPages]
                setAllowedPages(withScanner)
                setHasInspectionAccess(Boolean(u.role === "Admin" || u.hasInspectionAccess))
                setCanCreateUser(Boolean(u.role === "Admin" || u.canCreateUser))

                // If subuser, fetch parent user record to constrain options
                if (u.role === "Subuser" && u.parentUser) {
                    const parentId = typeof u.parentUser === "object" ? u.parentUser._id : u.parentUser
                    if (parentId) {
                        try {
                            const parentRes = await userService.getUserById(parentId)
                            if (parentRes.success && parentRes.data) {
                                setParentUserRecord(parentRes.data)
                            }
                        } catch (e) {
                            console.error("Failed to load parent user record", e)
                        }
                    }
                }

                const pIds = (u.projects || []).map((p: any) =>
                    typeof p === "object" ? p._id : p
                )
                setSelectedProjects(pIds)
                if (pIds.length > 0 && u.role !== "Vendor" && !withScanner.includes("/projects")) {
                    setAllowedPages([...withScanner, "/projects"])
                }

                const sIds = (u.stores || []).map((s: any) =>
                    typeof s === "object" ? s._id : s
                )
                setSelectedStores(sIds)
            } else {
                toast.error("User not found.")
                navigate("/users")
                return
            }

            if (projRes.success) {
                setAllProjects(projRes.data || [])
            }
            if (storeRes.success) {
                setAllStores(storeRes.data || [])
            }
        } catch (error: any) {
            console.error("Failed to load user permissions data:", error)
            toast.error("Could not load user permissions data.")
            navigate("/users")
        } finally {
            setLoading(false)
        }
    }, [id, navigate])

    React.useEffect(() => {
        loadAllData()
    }, [loadAllData])

    // Compute stores belonging ONLY to selected projects
    const availableStoresForProjects = React.useMemo(() => {
        if (selectedProjects.length === 0) return []
        return allStores.filter((s) => {
            const storeProjId =
                s.projectId ||
                (s.project && typeof s.project === "object"
                    ? s.project._id
                    : s.project)
            return selectedProjects.includes(String(storeProjId))
        })
    }, [allStores, selectedProjects])

    // Automatically remove stores that don't belong to selected projects
    React.useEffect(() => {
        const availableStoreIds = availableStoresForProjects.map((s) => String(s._id))
        setSelectedStores((prev) =>
            prev.filter((storeId) => availableStoreIds.includes(String(storeId)))
        )
    }, [availableStoresForProjects])

    // Filtered Projects for display
    const filteredProjects = React.useMemo(() => {
        const term = projectSearch.toLowerCase().trim()
        return allProjects.filter((p) => {
            const matchesSearch =
                p.name?.toLowerCase().includes(term) ||
                p.code?.toLowerCase().includes(term) ||
                p.location?.toLowerCase().includes(term)

            const isSelected = selectedProjects.includes(p._id)
            if (projectFilter === "selected" && !isSelected) return false
            if (projectFilter === "unselected" && isSelected) return false

            return matchesSearch
        })
    }, [allProjects, projectSearch, projectFilter, selectedProjects])

    // Filtered Stores for display
    const filteredStores = React.useMemo(() => {
        const term = storeSearch.toLowerCase().trim()
        return availableStoresForProjects.filter((s) => {
            const projectName =
                s.projectName ||
                (s.project && typeof s.project === "object"
                    ? s.project.name
                    : "Project")
            const matchesSearch =
                s.name?.toLowerCase().includes(term) ||
                s.storeName?.toLowerCase().includes(term) ||
                s.code?.toLowerCase().includes(term) ||
                projectName?.toLowerCase().includes(term)

            const isAssigned = selectedStores.includes(s._id)
            if (storeFilter === "assigned" && !isAssigned) return false
            if (storeFilter === "unassigned" && isAssigned) return false

            return matchesSearch
        })
    }, [availableStoresForProjects, storeSearch, storeFilter, selectedStores])

    // Group Stores by Project Name
    const storesGroupedByProject = React.useMemo(() => {
        const groups: Record<string, any[]> = {}
        filteredStores.forEach((s) => {
            const projectName =
                s.projectName ||
                (s.project && typeof s.project === "object"
                    ? s.project.name
                    : "Assigned Project")
            if (!groups[projectName]) {
                groups[projectName] = []
            }
            groups[projectName].push(s)
        })
        return groups
    }, [filteredStores])

    const togglePage = (url: string) => {
        if (userRecord?.role === "Admin" || userRecord?.role === "Vendor") return;
        if (url === "/qr-scanner") {
            toast.info("QR Scanner is permanently enabled for all users.")
            return;
        }
        const isCurrentlySelected = allowedPages.includes(url)
        if (url === "/projects" && isCurrentlySelected) {
            setSelectedProjects([])
            setSelectedStores([])
        }
        setAllowedPages((prev) =>
            prev.includes(url)
                ? prev.filter((p) => p !== url)
                : [...prev, url]
        )
    }

    const toggleProject = (projId: string) => {
        setSelectedProjects((prev) => {
            const exists = prev.includes(projId)
            const next = exists ? prev.filter((id) => id !== projId) : [...prev, projId]
            if (!exists && next.length > 0 && displayedAvailablePages.some((p) => p.url === "/projects")) {
                setAllowedPages((pages) => (pages.includes("/projects") ? pages : [...pages, "/projects"]))
            }
            return next
        })
    }

    const toggleStore = (storeId: string) => {
        setSelectedStores((prev) =>
            prev.includes(storeId)
                ? prev.filter((id) => id !== storeId)
                : [...prev, storeId]
        )
    }

    const handleSelectAllPages = () => {
        if (userRecord?.role === "Admin" || userRecord?.role === "Vendor") return;
        const nonScannerPages = displayedAvailablePages.filter(p => p.url !== "/qr-scanner")
        const allSelected = nonScannerPages.every(p => hasPagePermission(allowedPages, p.url));
        if (allSelected) {
            setAllowedPages(["/qr-scanner"])
            setSelectedProjects([])
            setSelectedStores([])
        } else {
            setAllowedPages(displayedAvailablePages.map((p) => p.url))
        }
    }

    const handleSelectAllFilteredProjects = () => {
        const filteredIds = filteredProjects.map((p) => p._id)
        const allFilteredSelected = filteredIds.every((id) =>
            selectedProjects.includes(id)
        )
        if (allFilteredSelected) {
            setSelectedProjects((prev) =>
                prev.filter((id) => !filteredIds.includes(id))
            )
        } else {
            setSelectedProjects((prev) =>
                Array.from(new Set([...prev, ...filteredIds]))
            )
            if (filteredIds.length > 0 && displayedAvailablePages.some((p) => p.url === "/projects")) {
                setAllowedPages((pages) => (pages.includes("/projects") ? pages : [...pages, "/projects"]))
            }
        }
    }

    const handleSelectAllFilteredStores = () => {
        const filteredIds = filteredStores.map((s) => s._id)
        const allFilteredSelected = filteredIds.every((id) =>
            selectedStores.includes(id)
        )
        if (allFilteredSelected) {
            setSelectedStores((prev) =>
                prev.filter((id) => !filteredIds.includes(id))
            )
        } else {
            setSelectedStores((prev) =>
                Array.from(new Set([...prev, ...filteredIds]))
            )
        }
    }

    // Filter displayed available pages if configuring a subuser
    const displayedAvailablePages = React.useMemo(() => {
        if (userRecord?.role === "Subuser") {
            const subuserPool = AVAILABLE_PAGES.filter(p => p.url !== "/users")
            if (parentUserRecord && parentUserRecord.role !== "Admin") {
                const parentPages = parentUserRecord.allowedPages || []
                return subuserPool.filter(p => p.url === "/qr-scanner" || hasPagePermission(parentPages, p.url))
            }
            return subuserPool
        }
        return AVAILABLE_PAGES
    }, [userRecord, parentUserRecord])

    const parentAllowsInspection = React.useMemo(() => {
        if (userRecord?.role !== "Subuser") return true
        if (!parentUserRecord) return true
        return Boolean(parentUserRecord.role === "Admin" || parentUserRecord.hasInspectionAccess)
    }, [userRecord, parentUserRecord])

    const handleSave = async () => {
        if (!userRecord) return

        setSaving(true)
        try {
            let finalAllowedPages = normalizeAllowedPages(allowedPages).filter(
                p => p !== "/stores" && p !== "/tools"
            )

            if (userRecord.role === "Admin") {
                finalAllowedPages = [...ADMIN_ALL_ALLOWED_PAGES]
            } else if (userRecord.role === "Vendor") {
                finalAllowedPages = ["/qr-scanner", "/scanner", "/stores", "/tools"]
            } else {
                if (userRecord.role === "Subuser") {
                    finalAllowedPages = finalAllowedPages.filter(p => p !== "/users")
                    if (parentUserRecord && parentUserRecord.role !== "Admin") {
                        const parentPages = parentUserRecord.allowedPages || []
                        finalAllowedPages = finalAllowedPages.filter(p => p === "/qr-scanner" || hasPagePermission(parentPages, p))
                    }
                }
                if (finalAllowedPages.includes("/projects")) {
                    finalAllowedPages.push("/stores", "/tools")
                }
            }

            if (!finalAllowedPages.includes("/qr-scanner")) {
                finalAllowedPages.unshift("/qr-scanner")
            }
            if (!finalAllowedPages.includes("/scanner")) {
                finalAllowedPages.push("/scanner")
            }

            const payload: Record<string, unknown> = {
                name: name.trim(),
                email: email.trim(),
                phonenumber: phone.trim(),
                allowedPages: Array.from(new Set(finalAllowedPages)),
                hasInspectionAccess: userRecord.role === "Admin" ? true : (parentAllowsInspection && hasInspectionAccess),
                canCreateUser: userRecord.role === "Admin" ? true : userRecord.role === "Subuser" ? false : canCreateUser,
                projects: selectedProjects,
                stores: selectedStores,
            }

            const res = (userRecord.role === "Subuser" && currentUser?.role !== "Admin")
                ? await userService.updateSubuser(userRecord._id, payload)
                : await userService.updateUser(userRecord._id, payload)
            if (res.success && res.data) {
                toast.success("User permissions and access updated successfully!")
                navigate("/users")
            } else {
                toast.error(res.message || "Failed to update user access.")
            }
        } catch (error: any) {
            const msg =
                error?.response?.data?.message ||
                error.message ||
                "Failed to save permissions."
            toast.error(msg)
        } finally {
            setSaving(false)
        }
    }

    if (loading) {
        return (
            <div className="flex flex-col items-center justify-center min-h-[70vh] gap-4">
                <div className="size-10 animate-spin rounded-full border-[3px] border-primary border-t-transparent shadow-sm" />
                <p className="font-semibold text-muted-foreground">Loading user access configuration...</p>
            </div>
        )
    }

    if (!userRecord) {
        return null
    }

    const initials = userRecord.name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .substring(0, 2)
        .toUpperCase()
    const isAdmin = userRecord.role === "Admin"

    return (
        <div className="w-full flex flex-col space-y-3 pt-1 pb-4 animate-in fade-in duration-300">
            {/* Header with Essential User Info and Actions */}
            <div className="bg-card/80 backdrop-blur-md rounded-xl border border-border/70 p-3 sm:p-3.5 shadow-2xs shrink-0">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    {/* Left: Back Button + User Essential Profile */}
                    <div className="flex items-center gap-2.5 min-w-0">
                        <Button
                            variant="outline"
                            size="icon"
                            onClick={() => navigate("/users")}
                            className="h-7.5 w-7.5 rounded-lg border-border/80 hover:bg-muted shrink-0 cursor-pointer"
                            title="Back to Users List"
                        >
                            <ArrowLeftIcon className="size-4" />
                        </Button>

                        <div
                            className={`flex size-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold text-white shadow-2xs ${
                                avatarColors[userRecord.name.length % avatarColors.length]
                            }`}
                        >
                            {initials}
                        </div>

                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h1 className="text-sm sm:text-base font-bold text-foreground truncate">
                                    {userRecord.name}
                                </h1>
                                <span className="text-[10px] bg-primary/10 text-primary px-1.5 py-0.2 rounded-full font-mono font-bold shrink-0">
                                    {userRecord.user_id}
                                </span>
                                {isAdmin ? (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-rose-600 dark:text-rose-400 bg-rose-500/10 px-1.5 py-0.2 rounded-md border border-rose-500/20">
                                        <ShieldAlertIcon className="size-2.5" />
                                        Admin (Unrestricted)
                                    </span>
                                ) : (
                                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold bg-primary/10 text-primary px-1.5 py-0.2 rounded-md">
                                        <BadgeCheckIcon className="size-2.5" />
                                        Authorized Member
                                    </span>
                                )}
                            </div>
                            <div className="flex flex-wrap items-center gap-2.5 text-[11px] text-muted-foreground mt-0.5">
                                <span className="flex items-center gap-1 truncate">
                                    <MailIcon className="size-3 text-primary/70 shrink-0" />
                                    {userRecord.email}
                                </span>
                                {userRecord.phonenumber && (
                                    <span className="flex items-center gap-1 truncate">
                                        <PhoneIcon className="size-3 text-primary/70 shrink-0" />
                                        {userRecord.phonenumber}
                                    </span>
                                )}
                            </div>
                        </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-2 shrink-0 self-end lg:self-center">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setIsEditingProfile(!isEditingProfile)}
                            className="h-7.5 rounded-lg text-[11px] font-semibold px-2.5 gap-1.5 cursor-pointer"
                        >
                            <UserIcon className="size-3 text-primary" />
                            <span>{isEditingProfile ? "Hide Profile Editor" : "Edit Profile"}</span>
                        </Button>
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={() => navigate("/users")}
                            className="h-7.5 rounded-lg px-2.5 text-[11px] font-semibold cursor-pointer"
                            disabled={saving}
                        >
                            Cancel
                        </Button>
                        <Button
                            size="sm"
                            onClick={handleSave}
                            className="h-7.5 rounded-lg px-3 text-[11px] font-bold bg-primary text-primary-foreground hover:bg-primary/90 gap-1.5 cursor-pointer shadow-xs"
                            disabled={saving}
                        >
                            {saving && <Loader2 className="size-3 animate-spin" />}
                            <span>Save Permissions & Access</span>
                        </Button>
                    </div>
                </div>

                {/* Optional Collapsible Profile & Password Editor */}
                {isEditingProfile && (
                    <div className="mt-3 pt-3 border-t border-border/60 grid grid-cols-1 sm:grid-cols-4 gap-2.5 animate-in fade-in duration-200">
                        <div>
                            <label className="text-[11px] font-bold text-foreground block mb-1">
                                Full Name
                            </label>
                            <Input
                                value={name}
                                onChange={(e) => setName(e.target.value)}
                                placeholder="Full Name"
                                className="h-7.5 rounded-lg text-xs"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-foreground block mb-1">
                                Email Address
                            </label>
                            <Input
                                type="email"
                                value={email}
                                onChange={(e) => setEmail(e.target.value)}
                                placeholder="Email Address"
                                className="h-7.5 rounded-lg text-xs"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] font-bold text-foreground block mb-1">
                                Phone Number
                            </label>
                            <Input
                                value={phone}
                                onChange={(e) => setPhone(e.target.value)}
                                placeholder="Phone Number"
                                className="h-7.5 rounded-lg text-xs"
                            />
                        </div>
                    </div>
                )}
            </div>

            {/* SECTION 1: COMPACT PAGE PERMISSIONS */}
            <Card className="rounded-xl border border-border/60 bg-card/60 backdrop-blur-xs shadow-2xs overflow-hidden shrink-0">
                <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border/50 bg-muted/20 px-3.5 py-2.5 sm:px-4 sm:py-3">
                    <div className="flex items-center gap-2">
                        <LayoutDashboardIcon className="size-4 text-primary" />
                        <CardTitle className="text-xs sm:text-sm font-bold text-foreground">
                            1. Page-Level Permissions
                        </CardTitle>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className="text-[10px] font-bold font-mono px-2 py-0.5 rounded-full bg-primary/10 text-primary">
                            {(userRecord?.role === "Admin"
                                ? displayedAvailablePages.length
                                : userRecord?.role === "Vendor"
                                    ? displayedAvailablePages.filter(p => p.url === "/qr-scanner" || p.url === "/stores" || p.url === "/tools").length
                                    : displayedAvailablePages.filter(p => p.url === "/qr-scanner" || hasPagePermission(allowedPages, p.url)).length
                            )} of {displayedAvailablePages.length} Allowed
                        </span>
                        {userRecord?.role !== "Admin" && userRecord?.role !== "Vendor" && (
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleSelectAllPages}
                                className="h-7 rounded-lg text-[11px] font-semibold px-2.5 cursor-pointer"
                            >
                                {displayedAvailablePages.filter(p => p.url !== "/qr-scanner").every(p => hasPagePermission(allowedPages, p.url))
                                    ? "Revoke All"
                                    : "Grant All"}
                            </Button>
                        )}
                    </div>
                </CardHeader>
                <CardContent className="p-3.5 space-y-3">
                    {userRecord?.role === "Admin" ? (
                        <div className="p-2.5 sm:p-3 bg-blue-500/10 border border-blue-500/30 rounded-lg flex items-center gap-2.5 text-xs text-blue-600 dark:text-blue-400">
                            <ShieldCheckIcon className="size-4 shrink-0 text-blue-500" />
                            <div>
                                <p className="font-bold text-xs">Admin Role Active — Unrestricted Access</p>
                                <p className="text-[11px] opacity-90 mt-0.5">Admins automatically have full access to all application pages, modules, and settings. Page permissions do not need to be manually assigned.</p>
                            </div>
                        </div>
                    ) : userRecord?.role === "Vendor" ? (
                        <div className="p-2.5 sm:p-3 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center gap-2.5 text-xs text-amber-700 dark:text-amber-400">
                            <ShieldCheckIcon className="size-4 shrink-0 text-amber-500" />
                            <div>
                                <p className="font-bold text-xs">Vendor Role Active — Simplified Workflow</p>
                                <p className="text-[11px] opacity-90 mt-0.5">Vendors are restricted to tool issue and return operations (/stores & /tools). Administrative modules are automatically disabled.</p>
                            </div>
                        </div>
                    ) : null}
                    {userRecord?.role === "Subuser" && parentUserRecord && (
                        <div className="p-2.5 sm:p-3 bg-purple-500/10 border border-purple-500/30 rounded-lg flex items-center gap-2.5 text-xs text-purple-600 dark:text-purple-400">
                            <ShieldCheckIcon className="size-4 shrink-0 text-purple-500" />
                            <div>
                                <p className="font-bold text-xs">Subuser Account — Constrained by Parent User ({parentUserRecord.name})</p>
                                <p className="text-[11px] opacity-90 mt-0.5">Displaying only pages and operational modules authorized for the parent user. Subuser permissions cannot exceed parent privileges.</p>
                            </div>
                        </div>
                    )}
                    <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2">
                        {displayedAvailablePages.map((page) => {
                            const isAlwaysAllowed = page.url === "/qr-scanner"
                            const isChecked = isAlwaysAllowed || (userRecord?.role === "Admin"
                                ? true
                                : userRecord?.role === "Vendor"
                                    ? (page.url === "/stores" || page.url === "/tools" || page.url === "/qr-scanner")
                                    : hasPagePermission(allowedPages, page.url))
                            const isLocked = isAlwaysAllowed || userRecord?.role === "Admin" || userRecord?.role === "Vendor"
                            const IconComponent = page.icon
                            return (
                                <div
                                    key={page.url}
                                    onClick={() => !isLocked && togglePage(page.url)}
                                    className={`flex items-center gap-2.5 p-2 sm:p-2.5 rounded-lg border transition-all ${
                                        isLocked ? "cursor-default opacity-95" : "cursor-pointer"
                                    } ${
                                        isChecked
                                            ? "bg-primary/10 border-primary text-foreground shadow-xs"
                                            : "bg-background/60 border-border/70 text-muted-foreground hover:border-border hover:text-foreground"
                                    }`}
                                >
                                    <div
                                        className={`size-3.5 rounded flex items-center justify-center border shrink-0 transition-colors ${
                                            isChecked
                                                ? "bg-primary border-primary text-primary-foreground"
                                                : "border-border/80 bg-background"
                                        }`}
                                    >
                                        {isChecked && <CheckIcon className="size-2.5" />}
                                    </div>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex items-center justify-between gap-1">
                                            <p className="text-xs font-bold flex items-center gap-1.5 text-foreground truncate">
                                                <IconComponent className="size-3.5 shrink-0 text-primary" />
                                                {page.title}
                                            </p>
                                            {isAlwaysAllowed && (
                                                <span className="text-[8.5px] font-bold px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30 shrink-0">
                                                    Always Allowed
                                                </span>
                                            )}
                                        </div>
                                        <p className="text-[10px] text-muted-foreground truncate mt-0.5">
                                            {isAlwaysAllowed ? "Always permitted to all users" : page.desc}
                                        </p>
                                    </div>
                                </div>
                            )
                        })}
                    </div>
                </CardContent>
            </Card>

            {/* SECTION: OPERATIONAL & ACTION PERMISSIONS (INSPECTION ACCESS & CREATE USER) */}
            <Card className="rounded-xl border border-border/60 bg-card/60 backdrop-blur-xs shadow-2xs overflow-hidden shrink-0">
                <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border/50 bg-muted/20 px-3.5 py-2 sm:px-4 sm:py-2.5">
                    <div className="flex items-center gap-2">
                        <ClipboardCheck className="size-4 text-primary" />
                        <CardTitle className="text-xs sm:text-sm font-bold text-foreground">
                            2. Operational & Action Permissions
                        </CardTitle>
                    </div>
                    <div className="flex items-center gap-2">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            (userRecord?.role === "Admin" || (hasInspectionAccess && parentAllowsInspection))
                                ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30"
                                : "bg-muted text-muted-foreground border-border"
                        }`}>
                            {userRecord?.role === "Admin" ? "Admin Unrestricted" : hasInspectionAccess ? "Inspection: Granted" : "Inspection: Disabled"}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                            (userRecord?.role === "Admin" || canCreateUser)
                                ? "bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/30"
                                : "bg-muted text-muted-foreground border-border"
                        }`}>
                            {userRecord?.role === "Admin" ? "Create User: Admin" : canCreateUser ? "Create User: Granted" : "Create User: Disabled"}
                        </span>
                    </div>
                </CardHeader>
                <CardContent className="p-3 sm:p-3.5 space-y-2.5">
                    {/* Tool Inspection Permission Card */}
                    <div
                        onClick={() => {
                            if (userRecord?.role !== "Admin" && parentAllowsInspection) {
                                setHasInspectionAccess(prev => !prev)
                            }
                        }}
                        className={`flex items-center justify-between gap-3 p-3 rounded-lg border transition-all ${
                            userRecord?.role === "Admin" || !parentAllowsInspection
                                ? "cursor-default opacity-95"
                                : "cursor-pointer hover:border-border"
                        } ${
                            (userRecord?.role === "Admin" || (hasInspectionAccess && parentAllowsInspection))
                                ? "bg-emerald-500/5 border-emerald-500/40 text-foreground"
                                : "bg-background/60 border-border/70 text-muted-foreground"
                        }`}
                    >
                        <div className="flex items-start gap-2.5 min-w-0">
                            <div className={`size-8 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                                (userRecord?.role === "Admin" || (hasInspectionAccess && parentAllowsInspection))
                                    ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
                                    : "bg-muted border-border text-muted-foreground"
                            }`}>
                                <ClipboardCheck className="size-4" />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h4 className="text-xs sm:text-sm font-bold text-foreground">
                                        Tool Inspection Access
                                    </h4>
                                    {(userRecord?.role === "Admin" || (hasInspectionAccess && parentAllowsInspection)) ? (
                                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-emerald-500/15 text-emerald-600 border border-emerald-500/30">
                                            Active
                                        </span>
                                    ) : (
                                        <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded-full bg-slate-500/15 text-slate-500 border border-slate-500/20">
                                            Disabled
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11px] text-muted-foreground mt-0.5 leading-normal">
                                    Authorizes the user to select tools, perform Quality Inspections, mark tools as <strong className="text-emerald-600 font-semibold">Pass</strong> (updating Validation & Expiry) or <strong className="text-rose-600 font-semibold">Fail</strong> (routing to Repair or Scrap).
                                </p>
                                {userRecord?.role === "Admin" && (
                                    <p className="text-[10px] text-blue-500 font-medium mt-0.5">
                                        Admin accounts automatically have full Inspection access.
                                    </p>
                                )}
                                {!parentAllowsInspection && (
                                    <p className="text-[10px] text-rose-500 font-medium mt-0.5">
                                        Parent user does not have Inspection access. Subusers cannot receive higher permissions than their parent user.
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* Interactive toggle control */}
                        <div className="shrink-0 flex items-center">
                            <button
                                type="button"
                                disabled={userRecord?.role === "Admin" || !parentAllowsInspection}
                                onClick={(e) => {
                                    e.stopPropagation()
                                    if (userRecord?.role !== "Admin" && parentAllowsInspection) {
                                        setHasInspectionAccess(prev => !prev)
                                    }
                                }}
                                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:cursor-not-allowed ${
                                    (userRecord?.role === "Admin" || (hasInspectionAccess && parentAllowsInspection))
                                        ? "bg-emerald-600"
                                        : "bg-muted-foreground/30"
                                }`}
                            >
                                <span
                                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                                        (userRecord?.role === "Admin" || (hasInspectionAccess && parentAllowsInspection))
                                            ? "translate-x-4"
                                            : "translate-x-0"
                                    }`}
                                />
                            </button>
                        </div>
                    </div>

                    {/* Create & Manage Subusers Permission Card */}
                    <div
                        onClick={() => {
                            if (userRecord?.role !== "Admin" && userRecord?.role !== "Subuser") {
                                setCanCreateUser(prev => !prev)
                            }
                        }}
                        className={`flex items-center justify-between gap-3 p-3 rounded-lg border transition-all ${
                            userRecord?.role === "Admin" || userRecord?.role === "Subuser"
                                ? "cursor-default opacity-95"
                                : "cursor-pointer hover:border-border"
                        } ${
                            (userRecord?.role === "Admin" || canCreateUser)
                                ? "bg-blue-500/5 border-blue-500/40 text-foreground"
                                : "bg-background/60 border-border/70 text-muted-foreground"
                        }`}
                    >
                        <div className="flex items-start gap-2.5 min-w-0">
                            <div className={`size-8 rounded-lg flex items-center justify-center shrink-0 border transition-colors ${
                                (userRecord?.role === "Admin" || canCreateUser)
                                    ? "bg-blue-500/15 border-blue-500/30 text-blue-600 dark:text-blue-400"
                                    : "bg-muted border-border text-muted-foreground"
                            }`}>
                                <UsersIcon className="size-4" />
                            </div>
                            <div>
                                <div className="flex items-center gap-2">
                                    <h4 className="text-xs sm:text-sm font-bold text-foreground">
                                        Create & Manage Subusers
                                    </h4>
                                    {(userRecord?.role === "Admin" || canCreateUser) ? (
                                        <span className="text-[9px] font-bold px-1.5 py-0.2 rounded-full bg-blue-500/15 text-blue-600 border border-blue-500/30">
                                            Active
                                        </span>
                                    ) : (
                                        <span className="text-[9px] font-semibold px-1.5 py-0.2 rounded-full bg-slate-500/15 text-slate-500 border border-slate-500/20">
                                            Disabled
                                        </span>
                                    )}
                                </div>
                                <p className="text-[11px] text-muted-foreground mt-0.5 leading-normal">
                                    Allows this user to create and manage their own subusers, assign authorized page and inventory permissions, and approve or reject subuser login requests.
                                </p>
                                {userRecord?.role === "Admin" && (
                                    <p className="text-[10px] text-blue-500 font-medium mt-0.5">
                                        Admin accounts automatically have full user and subuser creation privileges.
                                    </p>
                                )}
                                {userRecord?.role === "Subuser" && (
                                    <p className="text-[10px] text-amber-500 font-medium mt-0.5">
                                        Subuser accounts cannot create or manage other users.
                                    </p>
                                )}
                            </div>
                        </div>

                        {/* Interactive toggle control */}
                        <div className="shrink-0 flex items-center">
                            <button
                                type="button"
                                disabled={userRecord?.role === "Admin" || userRecord?.role === "Subuser"}
                                onClick={(e) => {
                                    e.stopPropagation()
                                    if (userRecord?.role !== "Admin" && userRecord?.role !== "Subuser") {
                                        setCanCreateUser(prev => !prev)
                                    }
                                }}
                                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none disabled:cursor-not-allowed ${
                                    (userRecord?.role === "Admin" || canCreateUser)
                                        ? "bg-blue-600"
                                        : "bg-muted-foreground/30"
                                }`}
                            >
                                <span
                                    className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                                        (userRecord?.role === "Admin" || canCreateUser)
                                            ? "translate-x-4"
                                            : "translate-x-0"
                                    }`}
                                />
                            </button>
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* SECTION 3: PROJECT ACCESS */}
            <Card className="rounded-xl border border-border/60 bg-card/60 backdrop-blur-xs shadow-2xs overflow-hidden shrink-0">
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/50 bg-muted/20 px-3.5 py-2 sm:px-4 sm:py-2.5">
                    <div>
                        <CardTitle className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-foreground">
                            <FolderOpenIcon className="size-4 text-primary" />
                            3. Project Access ({selectedProjects.length} of {allProjects.length} Selected)
                        </CardTitle>
                        <CardDescription className="text-[11px] text-muted-foreground mt-0.5">
                            Select authorized Projects. Only selected Projects will reveal their child Stores in Step 4 below.
                        </CardDescription>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0">
                        <Button
                            variant="outline"
                            size="sm"
                            onClick={handleSelectAllFilteredProjects}
                            className="h-7 rounded-lg text-[11px] font-semibold px-2.5 cursor-pointer"
                        >
                            {filteredProjects.length > 0 &&
                            filteredProjects.every((p) => selectedProjects.includes(p._id))
                                ? "Deselect All Filtered"
                                : "Select All Filtered"}
                        </Button>
                    </div>
                </CardHeader>
                <CardContent className="p-3 sm:p-3.5 space-y-3">
                    {/* Search and Filters Bar */}
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="relative flex-1 max-w-sm">
                            <SearchIcon className="absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                            <Input
                                placeholder="Search projects by name, code, location..."
                                value={projectSearch}
                                onChange={(e) => setProjectSearch(e.target.value)}
                                className="pl-8 h-7.5 rounded-lg bg-background border-border/70 text-xs"
                            />
                            {projectSearch && (
                                <button
                                    type="button"
                                    onClick={() => setProjectSearch("")}
                                    className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground"
                                >
                                    <XIcon className="size-3.5" />
                                </button>
                            )}
                        </div>

                        <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-xl border border-border/50 self-start sm:self-auto">
                            {(["all", "selected", "unselected"] as const).map((mode) => (
                                <button
                                    key={mode}
                                    type="button"
                                    onClick={() => setProjectFilter(mode)}
                                    className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold capitalize transition-all cursor-pointer ${
                                        projectFilter === mode
                                            ? "bg-background text-foreground shadow-xs font-bold"
                                            : "text-muted-foreground hover:text-foreground"
                                    }`}
                                >
                                    {mode === "all" ? "All Projects" : `${mode} Only`}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Projects Grid */}
                    {allProjects.length === 0 ? (
                        <div className="py-8 text-center text-muted-foreground italic text-xs">
                            No projects found in the database.
                        </div>
                    ) : filteredProjects.length === 0 ? (
                        <div className="py-8 text-center text-muted-foreground text-xs">
                            No projects match your search or filter.
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                            {filteredProjects.map((p) => {
                                const isChecked = selectedProjects.includes(p._id)
                                return (
                                    <div
                                        key={p._id}
                                        onClick={() => toggleProject(p._id)}
                                        className={`flex items-start justify-between p-2.5 rounded-lg border cursor-pointer transition-all gap-2 ${
                                            isChecked
                                                ? "bg-primary/10 border-primary text-foreground shadow-xs font-semibold"
                                                : "bg-background/60 border-border/70 text-muted-foreground hover:border-border hover:text-foreground"
                                        }`}
                                    >
                                        <div className="flex items-start gap-3 min-w-0">
                                            <div
                                                className={`size-3.5 rounded flex items-center justify-center border mt-0.5 shrink-0 transition-colors ${
                                                    isChecked
                                                        ? "bg-primary border-primary text-primary-foreground"
                                                        : "border-border/80 bg-background"
                                                }`}
                                            >
                                                {isChecked && <CheckIcon className="size-2.5" />}
                                            </div>
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold truncate text-foreground">
                                                    {p.name}
                                                </p>
                                                <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-muted-foreground font-normal">
                                                    {p.code && (
                                                        <span className="font-mono bg-muted px-1.5 py-0.2 rounded">
                                                            {p.code}
                                                        </span>
                                                    )}
                                                    {p.location && (
                                                        <span className="truncate">📍 {p.location}</span>
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                        {isChecked && (
                                            <span className="text-[9px] bg-primary/20 text-primary px-1.5 py-0.2 rounded-full font-mono uppercase font-bold shrink-0 ml-1.5">
                                                Selected
                                            </span>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </CardContent>
            </Card>

            {/* SECTION 4: STORE ACCESS (Only visible when at least 1 Project is selected) */}
            {selectedProjects.length > 0 && (
            <Card className="rounded-xl border border-border/60 bg-card/60 backdrop-blur-xs shadow-2xs overflow-hidden shrink-0 mb-4">
                <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/50 bg-muted/20 px-3.5 py-2 sm:px-4 sm:py-2.5">
                    <div>
                        <CardTitle className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-foreground">
                            <StoreIcon className="size-4 text-primary" />
                            4. Store Access ({selectedStores.length} of {availableStoresForProjects.length} Assigned)
                        </CardTitle>
                        <CardDescription className="text-[11px] text-muted-foreground mt-0.5">
                            Displays ONLY Stores belonging to selected Project(s) in Step 3 above. Stores from unselected projects are restricted.
                        </CardDescription>
                    </div>
                    {selectedProjects.length > 0 && availableStoresForProjects.length > 0 && (
                        <div className="flex items-center gap-2.5 shrink-0">
                            <Button
                                variant="outline"
                                size="sm"
                                onClick={handleSelectAllFilteredStores}
                                className="h-7 rounded-lg text-[11px] font-semibold px-2.5 cursor-pointer"
                            >
                                {filteredStores.length > 0 &&
                                filteredStores.every((s) => selectedStores.includes(s._id))
                                    ? "Deselect All Filtered"
                                    : "Assign All Filtered"}
                            </Button>
                        </div>
                    )}
                </CardHeader>
                <CardContent className="p-3 sm:p-3.5 space-y-3">
                    {selectedProjects.length === 0 ? (
                        <div className="py-8 px-4 rounded-lg border border-dashed border-border/80 bg-muted/20 text-center space-y-1.5 max-w-md mx-auto">
                            <div className="size-10 rounded-lg bg-muted/60 flex items-center justify-center mx-auto text-muted-foreground">
                                <LockIcon className="size-5 opacity-70" />
                            </div>
                            <h3 className="text-xs font-bold text-foreground">
                                Select a Project First
                            </h3>
                            <p className="text-[11px] text-muted-foreground leading-normal">
                                Store assignment is locked until you select one or more Projects in Step 3 above. Once selected, only Stores belonging to those specific Projects will appear here.
                            </p>
                        </div>
                    ) : (
                        <>
                            {/* Search and Filters Bar */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="relative flex-1 max-w-sm">
                                    <SearchIcon className="absolute left-2.5 top-2 size-3.5 text-muted-foreground" />
                                    <Input
                                        placeholder="Search stores by code, name, project..."
                                        value={storeSearch}
                                        onChange={(e) => setStoreSearch(e.target.value)}
                                        className="pl-8 h-7.5 rounded-lg bg-background border-border/70 text-xs"
                                    />
                                    {storeSearch && (
                                        <button
                                            type="button"
                                            onClick={() => setStoreSearch("")}
                                            className="absolute right-2.5 top-2 text-muted-foreground hover:text-foreground"
                                        >
                                            <XIcon className="size-3.5" />
                                        </button>
                                    )}
                                </div>

                                <div className="flex items-center gap-1 bg-muted/40 p-1 rounded-xl border border-border/50 self-start sm:self-auto">
                                    {(["all", "assigned", "unassigned"] as const).map((mode) => (
                                        <button
                                            key={mode}
                                            type="button"
                                            onClick={() => setStoreFilter(mode)}
                                            className={`px-2.5 py-0.5 rounded-md text-[11px] font-semibold capitalize transition-all cursor-pointer ${
                                                storeFilter === mode
                                                    ? "bg-background text-foreground shadow-xs font-bold"
                                                    : "text-muted-foreground hover:text-foreground"
                                            }`}
                                        >
                                            {mode === "all" ? "All Available" : `${mode} Only`}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            {/* Grouped Stores by Project */}
                            {availableStoresForProjects.length === 0 ? (
                                <div className="py-8 text-center text-muted-foreground italic text-xs">
                                    No stores found under the selected Project(s).
                                </div>
                            ) : filteredStores.length === 0 ? (
                                <div className="py-8 text-center text-muted-foreground text-xs">
                                    No stores match your search or filter.
                                </div>
                            ) : (
                                <div className="space-y-5">
                                    {Object.entries(storesGroupedByProject).map(
                                        ([projectName, projectStores]) => (
                                            <div key={projectName} className="space-y-2.5">
                                                <div className="flex items-center gap-2 px-1">
                                                    <FolderOpenIcon className="size-3 text-primary" />
                                                    <h4 className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                                                        {projectName} ({projectStores.length})
                                                    </h4>
                                                </div>
                                                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                                                    {projectStores.map((s) => {
                                                        const isChecked = selectedStores.includes(s._id)
                                                        return (
                                                            <div
                                                                key={s._id}
                                                                onClick={() => toggleStore(s._id)}
                                                                className={`flex items-start justify-between p-2.5 rounded-lg border cursor-pointer transition-all gap-2 ${
                                                                    isChecked
                                                                        ? "bg-primary/10 border-primary text-foreground shadow-xs font-semibold"
                                                                        : "bg-background/60 border-border/70 text-muted-foreground hover:border-border hover:text-foreground"
                                                                }`}
                                                            >
                                                                <div className="flex items-start gap-3 min-w-0">
                                                                    <div
                                                                        className={`size-3.5 rounded flex items-center justify-center border mt-0.5 shrink-0 transition-colors ${
                                                                            isChecked
                                                                                ? "bg-primary border-primary text-primary-foreground"
                                                                                : "border-border/80 bg-background"
                                                                        }`}
                                                                    >
                                                                        {isChecked && (
                                                                            <CheckIcon className="size-2.5" />
                                                                        )}
                                                                    </div>
                                                                    <div className="min-w-0">
                                                                        <p className="text-xs font-bold truncate text-foreground">
                                                                            {s.name || s.storeName}
                                                                        </p>
                                                                        <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-muted-foreground font-normal">
                                                                            {s.code && (
                                                                                <span className="font-mono bg-muted px-1.5 py-0.2 rounded">
                                                                                    {s.code}
                                                                                </span>
                                                                            )}
                                                                            {s.siteName && (
                                                                                <span className="truncate">
                                                                                    🏢 {s.siteName}
                                                                                </span>
                                                                            )}
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                                {isChecked && (
                                                                    <span className="text-[9px] bg-primary/20 text-primary px-1.5 py-0.2 rounded-full font-mono uppercase font-bold shrink-0 ml-1.5">
                                                                        Assigned
                                                                    </span>
                                                                )}
                                                            </div>
                                                        )
                                                    })}
                                                </div>
                                            </div>
                                        )
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </CardContent>
            </Card>
            )}
        </div>
    )
}

export default UserAccessPage;
