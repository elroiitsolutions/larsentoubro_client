import React, { useState, useEffect, useCallback, useRef } from "react"
import {
    Card,
    CardContent,
} from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
    SearchIcon,
    Loader2,
    RotateCcw,
    Trash2,
    CheckSquare,
    Square,
    X,
    AlertTriangle,
    ChevronUp,
    ChevronDown,
    ChevronLeft,
    ChevronRight,
    ChevronsLeft,
    ChevronsRight,
    Check
} from "lucide-react"
import toolService, { type ToolRecord } from "@/services/tool.service"
import { toast } from "sonner"
import { useAuth } from "@/contexts/AuthContext"
import { hasPagePermission } from "@/utils/navigation"
import NoAccessPage from "../NoAccessPage"

// Helper to strip internal database safety prefixes for display
const cleanToolId = (id?: string) => {
    if (!id) return '';
    return id
        .replace(/^__TRASHED_[^_]+_/, '')
        .replace(/^__RESTORE_TEMP_[^_]+_/, '');
};

const PAGE_SIZE_OPTIONS = [10, 15, 30, 50, 100, 200];
const executeBulkInChunks = async (
    ids: string[],
    actionFn: (chunkIds: string[]) => Promise<{ success?: boolean; data?: { count?: number } }>,
    chunkSize = 1000
): Promise<number> => {
    let totalProcessed = 0
    for (let i = 0; i < ids.length; i += chunkSize) {
        const chunk = ids.slice(i, i + chunkSize)
        const res = await actionFn(chunk)
        if (res?.success) {
            totalProcessed += Number(res.data?.count ?? chunk.length)
        }
    }
    return totalProcessed
}

export function TrashPage() {
    const { user } = useAuth()
    const isAdmin = user?.role === "Admin"

    const [deletedTools, setDeletedTools] = useState<ToolRecord[]>([])
    const [loading, setLoading] = useState(true)
    const [actionLoading, setActionLoading] = useState(false)

    // Selection
    const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
    const [isBulkActionsOpen, setIsBulkActionsOpen] = useState(false)
    const bulkActionsRef = useRef<HTMLDivElement>(null)

    // Close bulk actions when clicking outside
    useEffect(() => {
        const handleClickOutside = (event: MouseEvent) => {
            if (bulkActionsRef.current && !bulkActionsRef.current.contains(event.target as Node)) {
                setIsBulkActionsOpen(false)
            }
        }
        if (isBulkActionsOpen) {
            document.addEventListener("mousedown", handleClickOutside)
        }
        return () => {
            document.removeEventListener("mousedown", handleClickOutside)
        }
    }, [isBulkActionsOpen])

    useEffect(() => {
        if (selectedIds.size === 0) {
            setIsBulkActionsOpen(false)
        }
    }, [selectedIds.size])

    // Pagination & Search
    const [page, setPage] = useState(1)
    const [limit, setLimit] = useState(10)
    const [total, setTotal] = useState(0)
    const [totalPages, setTotalPages] = useState(1)
    const [search, setSearch] = useState("")

    // Dialog state
    const [dialogState, setDialogState] = useState<{
        isOpen: boolean;
        type: 'restore' | 'bulk-restore' | 'permanent' | 'bulk-permanent';
        targetId?: string;
        targetToolId?: string;
    }>({
        isOpen: false,
        type: 'restore'
    })

    const fetchDeletedTools = useCallback(async () => {
        setLoading(true)
        try {
            const res = await toolService.getDeletedTools({
                page: page.toString(),
                limit: limit.toString(),
                search
            })
            if (res?.success) {
                setDeletedTools(res.data || [])
                setTotal(res.total || 0)
                setTotalPages(res.totalPages || 1)
            }
        } catch (error: any) {
            console.error(error)
            if (error?.response?.status === 404) {
                toast.error("Trash endpoint (/api/tools/trash) not found. Please restart or deploy the backend server.")
            } else {
                toast.error(error?.response?.data?.message || "Failed to fetch deleted tools")
            }
        } finally {
            setLoading(false)
        }
    }, [page, limit, search])

    useEffect(() => {
        const timeout = setTimeout(() => {
            fetchDeletedTools()
        }, 300)
        return () => clearTimeout(timeout)
    }, [fetchDeletedTools])

    const handleToggleSelect = (id: string, e: React.MouseEvent) => {
        e.stopPropagation()
        const next = new Set(selectedIds)
        if (next.has(id)) {
            next.delete(id)
        } else {
            next.add(id)
        }
        setSelectedIds(next)
    }

    const [isSelectingAll, setIsSelectingAll] = useState(false)

    const isAllSelected = total > 0 && selectedIds.size >= total

    const handleToggleSelectAll = async () => {
        if (isAllSelected) {
            setSelectedIds(new Set())
            return
        }

        if (total <= deletedTools.length) {
            const next = new Set(deletedTools.map(t => t._id))
            setSelectedIds(next)
            return
        }

        try {
            setIsSelectingAll(true)
            const res = await toolService.getDeletedTools({
                search,
                onlyIds: "true"
            }) as any
            const allIds: string[] = Array.isArray(res?.ids)
                ? res.ids
                : Array.isArray(res?.data)
                ? res.data.map((t: any) => t._id)
                : []
            if (res?.success) {
                if (allIds.length === 0) {
                    setSelectedIds(new Set())
                    toast.info("No deleted tools remaining in Trash")
                    fetchDeletedTools()
                    return
                }
                const next = new Set<string>(allIds)
                setSelectedIds(next)
                toast.success(`Selected all ${allIds.length} deleted tools`)
                return
            }

            const collectedIds = new Set<string>()
            const pageLimit = 200

            const firstRes = await toolService.getDeletedTools({
                page: "1",
                limit: String(pageLimit),
                search
            })
            if (firstRes?.success && Array.isArray(firstRes.data)) {
                firstRes.data.forEach((t: any) => t?._id && collectedIds.add(t._id))
                const serverTotalPages = Math.max(1, Number(firstRes.totalPages || 1))
                for (let startPage = 2; startPage <= serverTotalPages; startPage += 5) {
                    const batchPages: number[] = []
                    for (let p = startPage; p < startPage + 5 && p <= serverTotalPages; p++) {
                        batchPages.push(p)
                    }
                    const batchResults = await Promise.all(
                        batchPages.map((p) =>
                            toolService.getDeletedTools({
                                page: String(p),
                                limit: String(pageLimit),
                                search
                            })
                        )
                    )
                    batchResults.forEach((pageRes) => {
                        if (pageRes?.success && Array.isArray(pageRes.data)) {
                            pageRes.data.forEach((t: any) => t?._id && collectedIds.add(t._id))
                        }
                    })
                }
            }

            if (collectedIds.size > 0) {
                setSelectedIds(collectedIds)
                toast.success(`Selected all ${collectedIds.size} deleted tools`)
            }
        } catch (err: any) {
            console.error("Error selecting all deleted tools:", err)
            const next = new Set(deletedTools.map(t => t._id))
            setSelectedIds(next)
        } finally {
            setIsSelectingAll(false)
        }
    }

    const handleClearSelection = () => {
        setSelectedIds(new Set())
        setIsBulkActionsOpen(false)
    }

    // Confirm dialog triggers
    const triggerSingleRestore = (tool: ToolRecord) => {
        setDialogState({
            isOpen: true,
            type: 'restore',
            targetId: tool._id,
            targetToolId: cleanToolId(tool.toolId) || tool._id
        })
    }

    const triggerBulkRestore = () => {
        if (selectedIds.size === 0) return
        setDialogState({
            isOpen: true,
            type: 'bulk-restore'
        })
    }

    const triggerSinglePermanent = (tool: ToolRecord) => {
        setDialogState({
            isOpen: true,
            type: 'permanent',
            targetId: tool._id,
            targetToolId: cleanToolId(tool.toolId) || tool._id
        })
    }

    const triggerBulkPermanent = () => {
        if (selectedIds.size === 0) return
        setDialogState({
            isOpen: true,
            type: 'bulk-permanent'
        })
    }

    // Execute Action after dialog confirmation
    const handleConfirmAction = async () => {
        setActionLoading(true)
        try {
            if (dialogState.type === 'restore' && dialogState.targetId) {
                const targetId = dialogState.targetId
                setDeletedTools(prev => prev.filter(t => t._id !== targetId))
                setTotal(prev => Math.max(0, prev - 1))
                setSelectedIds(prev => {
                    const next = new Set(prev)
                    next.delete(targetId)
                    return next
                })
                const res = await toolService.restoreTool(targetId)
                if (res.success) {
                    toast.success(res.message || "Tool restored successfully")
                    fetchDeletedTools()
                }
            } else if (dialogState.type === 'bulk-restore') {
                const ids = Array.from(selectedIds)
                setDeletedTools(prev => prev.filter(t => !selectedIds.has(t._id)))
                setTotal(prev => Math.max(0, prev - ids.length))
                handleClearSelection()
                const restoredTotal = await executeBulkInChunks(ids, toolService.bulkRestoreTools)
                toast.success(`Successfully restored ${restoredTotal || ids.length} tools`)
                fetchDeletedTools()
            } else if (dialogState.type === 'permanent' && dialogState.targetId) {
                const targetId = dialogState.targetId
                setDeletedTools(prev => prev.filter(t => t._id !== targetId))
                setTotal(prev => Math.max(0, prev - 1))
                setSelectedIds(prev => {
                    const next = new Set(prev)
                    next.delete(targetId)
                    return next
                })
                const res = await toolService.permanentDeleteTool(targetId)
                if (res.success) {
                    toast.success(res.message || "Tool permanently deleted")
                    fetchDeletedTools()
                }
            } else if (dialogState.type === 'bulk-permanent') {
                const ids = Array.from(selectedIds)
                setDeletedTools(prev => prev.filter(t => !selectedIds.has(t._id)))
                setTotal(prev => Math.max(0, prev - ids.length))
                handleClearSelection()
                const deletedTotal = await executeBulkInChunks(ids, toolService.bulkPermanentDeleteTools)
                toast.success(`Successfully permanently deleted ${deletedTotal || ids.length} tools`)
                fetchDeletedTools()
            }
        } catch (error: any) {
            console.error(error)
            const msg = error?.code === 'ECONNABORTED'
                ? "Request timed out — refreshing Trash to check latest status"
                : (error?.response?.data?.message || "Action failed")
            toast.error(msg)
            fetchDeletedTools()
        } finally {
            setActionLoading(false)
            setDialogState(prev => ({ ...prev, isOpen: false }))
        }
    }

    const isRestricted = Boolean(
        user &&
        user.role !== "Admin" &&
        !hasPagePermission(user.allowedPages, "/trash")
    )

    if (isRestricted) {
        return <NoAccessPage />
    }

    return (
        <div className="w-full flex flex-col space-y-3 pt-1 pb-4 animate-in fade-in duration-300">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0">
                <div>
                    <div className="flex items-center gap-2">
                        <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 dark:text-rose-400">
                            <Trash2 className="size-4" />
                        </div>
                        <h1 className="text-base sm:text-lg font-bold tracking-tight text-foreground">Deleted Tools / Trash</h1>
                    </div>
                    <p className="text-[10px] sm:text-[11px] text-muted-foreground mt-0.5">
                     {total} Deleted Items
                    </p>
                </div>
            </div>

            <Card className="flex-1 min-h-0 flex flex-col border-border/50 shadow-2xs overflow-hidden rounded-xl bg-gradient-to-b from-background to-background/50 backdrop-blur-xl">
                {/* Search Bar & Rows Per Page */}
                <div className="p-2.5 sm:p-3 border-b bg-muted/20 shrink-0">
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <div className="relative group flex-1 w-full">
                            <SearchIcon className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground group-focus-within:text-primary transition-colors pointer-events-none" />
                            <Input
                                placeholder="Search deleted tools by ID, code, or description..."
                                className="!pl-8 h-7.5 bg-background/50 border-border/60 hover:bg-background focus:bg-background transition-all shadow-2xs rounded-lg text-xs"
                                value={search}
                                onChange={(e) => { setSearch(e.target.value); setPage(1); setSelectedIds(new Set()); }}
                            />
                        </div>
                        <div className="flex items-center justify-end gap-2 shrink-0">
                            <span className="text-xs text-muted-foreground font-medium whitespace-nowrap">
                                Rows per page
                            </span>
                            <DropdownMenu>
                                <DropdownMenuTrigger
                                    render={
                                        <button
                                            type="button"
                                            className="h-7.5 px-2.5 rounded-lg border border-border/80 bg-background/50 hover:bg-background text-foreground text-xs font-bold flex items-center justify-between gap-1.5 transition-all cursor-pointer shadow-2xs focus:outline-none focus:ring-1 focus:ring-primary shrink-0"
                                            title="Rows per page"
                                        />
                                    }
                                >
                                    <span>{limit}</span>
                                    <ChevronDown className="size-3.5 text-muted-foreground stroke-[2.2]" />
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end" className="w-24 min-w-[6rem] p-1 rounded-xl shadow-lg border border-border bg-popover z-50">
                                    {PAGE_SIZE_OPTIONS.map((size) => {
                                        const isSelected = limit === size
                                        return (
                                            <DropdownMenuItem
                                                key={size}
                                                onClick={() => {
                                                    setLimit(size)
                                                    setPage(1)
                                                }}
                                                className={`flex items-center justify-between px-2.5 py-1.5 text-xs font-medium rounded-lg cursor-pointer transition-colors ${
                                                    isSelected
                                                        ? "bg-muted/80 text-foreground font-bold"
                                                        : "text-foreground/80 hover:bg-muted hover:text-foreground"
                                                }`}
                                            >
                                                <span>{size}</span>
                                                {isSelected && <Check className="size-3.5 text-foreground/80 stroke-[2.5]" />}
                                            </DropdownMenuItem>
                                        )
                                    })}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        </div>
                    </div>
                </div>

                <CardContent className="p-0 flex-1 min-h-0 flex flex-col overflow-hidden">
                    <div className="flex-1 min-h-0 overflow-hidden">
                        <div className="h-full overflow-auto">
                            <table className="w-full text-xs text-left whitespace-nowrap">
                                <thead className="sticky top-0 z-10 bg-card shadow-xs">
                                    <tr className="border-b bg-muted text-[10px] sm:text-[11px] uppercase tracking-wider text-muted-foreground font-semibold">
                                        <th className="w-10 px-2.5 py-2 select-none text-center">
                                            <button
                                                type="button"
                                                onClick={handleToggleSelectAll}
                                                disabled={deletedTools.length === 0 || isSelectingAll}
                                                className="flex items-center justify-center text-muted-foreground hover:text-primary transition-colors disabled:opacity-50"
                                                title={isAllSelected ? "Deselect all" : `Select all ${total} deleted tools`}
                                            >
                                                {isSelectingAll ? (
                                                    <Loader2 className="size-3.5 animate-spin text-primary" />
                                                ) : isAllSelected ? (
                                                    <CheckSquare className="size-3.5 text-primary" />
                                                ) : (
                                                    <Square className="size-3.5" />
                                                )}
                                            </button>
                                        </th>
                                        <th className="px-3.5 py-2">Tool ID</th>
                                        <th className="px-3.5 py-2">Description</th>
                                        <th className="px-3.5 py-2">Tool Type</th>
                                        <th className="px-3.5 py-2">Original Store / Site</th>
                                        <th className="px-3.5 py-2">Project</th>
                                        <th className="px-3.5 py-2">Deleted Date</th>
                                        <th className="px-3.5 py-2">Deleted By</th>
                                        <th className="px-3.5 py-2 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-border/40">
                                    {loading ? (
                                        Array.from({ length: Math.min(limit || 10, 8) }).map((_, idx) => (
                                            <tr key={`trash-skeleton-${idx}`} className="whitespace-nowrap">
                                                <td className="px-4 py-3.5 text-center">
                                                    <Skeleton className="size-3.5 mx-auto rounded" />
                                                </td>
                                                <td className="px-3.5 py-3">
                                                    <Skeleton className="h-4.5 w-24 rounded-md" />
                                                </td>
                                                <td className="px-3.5 py-3">
                                                    <Skeleton className="h-4 w-44 rounded" />
                                                </td>
                                                <td className="px-3.5 py-3">
                                                    <Skeleton className="h-4 w-20 rounded" />
                                                </td>
                                                <td className="px-3.5 py-3">
                                                    <Skeleton className="h-4 w-28 rounded" />
                                                </td>
                                                <td className="px-3.5 py-3">
                                                    <Skeleton className="h-4 w-28 rounded" />
                                                </td>
                                                <td className="px-3.5 py-3">
                                                    <Skeleton className="h-4 w-24 rounded" />
                                                </td>
                                                <td className="px-3.5 py-3">
                                                    <Skeleton className="h-4 w-20 rounded" />
                                                </td>
                                                <td className="px-3.5 py-3 text-right">
                                                    <Skeleton className="h-7 w-20 rounded-lg ml-auto" />
                                                </td>
                                            </tr>
                                        ))
                                    ) : deletedTools.length === 0 ? (
                                        <tr>
                                            <td colSpan={9} className="px-3.5 py-16 text-center">
                                                <div className="flex flex-col items-center justify-center max-w-sm mx-auto">
                                                    <div className="size-12 rounded-full bg-emerald-500/10 flex items-center justify-center mb-3 text-emerald-600">
                                                        <RotateCcw className="size-6" />
                                                    </div>
                                                    <h3 className="text-sm font-semibold text-foreground mb-0.5">Trash is Empty</h3>
                                                    <p className="text-xs text-muted-foreground text-balance">
                                                        No soft-deleted tools found. Deleted tools will appear here and can be restored at any time.
                                                    </p>
                                                </div>
                                            </td>
                                        </tr>
                                    ) : (
                                        deletedTools.map((t) => {
                                            const storeObj = t.currentSite || t.project
                                            const storeName = typeof storeObj === 'object' ? (storeObj.name || storeObj.location) : (t as any).storeName || '-'
                                            const projectObj = t.project
                                            const projectName = typeof projectObj === 'object' ? projectObj.name : '-'
                                            const deletedByName = t.deletedBy?.name || t.deletedBy?.email || 'User'
                                            const deletedDateStr = t.deletedAt ? new Date(t.deletedAt).toLocaleString() : '-'

                                            return (
                                                <tr
                                                    key={t._id}
                                                    className={`group hover:bg-muted/30 transition-colors duration-200 ${
                                                        selectedIds.has(t._id) ? "bg-primary/[0.05]" : ""
                                                    }`}
                                                >
                                                    <td className="px-2.5 py-2 text-center" onClick={(e) => handleToggleSelect(t._id, e)}>
                                                        <button
                                                            type="button"
                                                            className="flex items-center justify-center text-muted-foreground hover:text-primary transition-colors"
                                                        >
                                                            {selectedIds.has(t._id) ? (
                                                                <CheckSquare className="size-3.5 text-primary" />
                                                            ) : (
                                                                <Square className="size-3.5" />
                                                            )}
                                                        </button>
                                                    </td>
                                                    <td className="px-3.5 py-2 font-mono text-xs font-semibold text-rose-600 dark:text-rose-400">
                                                        <span className="bg-rose-500/10 px-1.5 py-0.5 rounded-md border border-rose-500/20 text-xs">
                                                            {cleanToolId(t.toolId)}
                                                        </span>
                                                    </td>
                                                    <td className="px-3.5 py-2 font-medium text-foreground text-xs">
                                                        {t.description || '-'}
                                                    </td>
                                                    <td className="px-3.5 py-2 text-muted-foreground text-xs">
                                                        {t.toolType || t.toolVariant || 'General'}
                                                    </td>
                                                    <td className="px-3.5 py-2 text-muted-foreground text-xs">
                                                        {storeName}
                                                    </td>
                                                    <td className="px-3.5 py-2 text-muted-foreground text-xs">
                                                        {projectName}
                                                    </td>
                                                    <td className="px-3.5 py-2 text-muted-foreground text-[11px]">
                                                        {deletedDateStr}
                                                    </td>
                                                    <td className="px-3.5 py-2 text-muted-foreground text-xs font-medium">
                                                        {deletedByName}
                                                    </td>
                                                    <td className="px-3.5 py-2 text-right">
                                                        <div className="flex items-center justify-end gap-1.5">
                                                            <Button
                                                                variant="outline"
                                                                size="sm"
                                                                className="h-7 rounded-lg gap-1 px-2 text-[11px] text-emerald-600 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 cursor-pointer"
                                                                onClick={() => triggerSingleRestore(t)}
                                                            >
                                                                <RotateCcw className="size-3" />
                                                                Restore
                                                            </Button>

                                                            {isAdmin && (
                                                                <Button
                                                                    variant="ghost"
                                                                    size="sm"
                                                                    className="h-7 rounded-lg gap-1 px-2 text-[11px] text-rose-600 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                                                                    onClick={() => triggerSinglePermanent(t)}
                                                                >
                                                                    <Trash2 className="size-3" />
                                                                    Permanent Delete
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </td>
                                                </tr>
                                            )
                                        })
                                    )}
                                </tbody>
                            </table>
                        </div>
                    </div>

                    {/* Compact Pagination Bar */}
                    <div className="flex flex-col sm:flex-row items-center justify-between px-3.5 py-1.5 border-t border-border/50 bg-muted/15 gap-2 shrink-0">
                        <div className="text-[11px] font-medium text-muted-foreground w-full sm:w-auto text-center sm:text-left">
                            Showing <span className="font-semibold text-foreground">{total === 0 ? 0 : ((page - 1) * limit) + 1}</span> to <span className="font-semibold text-foreground">{Math.min(page * limit, total)}</span> of <span className="font-semibold text-foreground">{total}</span> deleted items
                        </div>
                        <div className="flex items-center justify-center gap-1">
                            {page > 1 && (
                                <button
                                    onClick={() => setPage(1)}
                                    disabled={loading}
                                    className="h-6.5 w-6.5 rounded-md flex items-center justify-center border border-border/70 bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
                                    title="First Page"
                                >
                                    <ChevronsLeft className="size-3.5" />
                                </button>
                            )}
                            <button
                                onClick={() => setPage(p => Math.max(1, p - 1))}
                                disabled={page === 1 || loading}
                                className="h-6.5 w-6.5 rounded-md flex items-center justify-center border border-border/70 bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
                                title="Previous Page"
                            >
                                <ChevronLeft className="size-3.5" />
                            </button>
                            <span className="text-[11px] font-semibold text-muted-foreground px-2">
                                Page <span className="font-bold text-foreground">{page}</span> of <span className="font-bold text-foreground">{totalPages}</span>
                            </span>
                            <button
                                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                                disabled={page >= totalPages || loading}
                                className="h-6.5 w-6.5 rounded-md flex items-center justify-center border border-border/70 bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
                                title="Next Page"
                            >
                                <ChevronRight className="size-3.5" />
                            </button>
                            {page < totalPages && (
                                <button
                                    onClick={() => setPage(totalPages)}
                                    disabled={loading}
                                    className="h-6.5 w-6.5 rounded-md flex items-center justify-center border border-border/70 bg-background hover:bg-muted text-muted-foreground hover:text-foreground transition-all disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shadow-2xs"
                                    title="Last Page"
                                >
                                    <ChevronsRight className="size-3.5" />
                                </button>
                            )}
                        </div>
                        <div className="hidden sm:block w-full sm:w-auto text-right text-[11px] text-muted-foreground">
                            {limit} per page
                        </div>
                    </div>
                </CardContent>
            </Card>

            {/* Floating Bulk Selection Action Button & Popover (Positioned on the bottom-left to never block center pagination) */}
            {selectedIds.size > 0 && (
                <div ref={bulkActionsRef} className="fixed bottom-3 sm:bottom-5 left-4 sm:left-6 z-50 flex flex-col items-start gap-2.5 animate-in slide-in-from-bottom-5 duration-300">
                    {/* Expanded Actions Popover / Card */}
                    {isBulkActionsOpen && (
                        <div className="bg-card/95 backdrop-blur-xl p-4 rounded-2xl border border-border shadow-2xl ring-1 ring-primary/20 w-[calc(100vw-2rem)] max-w-sm sm:max-w-md animate-in slide-in-from-bottom-2 fade-in-50 duration-200 flex flex-col gap-3">
                            {/* Header row with count, label, and clear */}
                            <div className="flex items-center justify-between gap-2.5 pb-2.5 border-b border-border/60">
                                <div className="flex items-center gap-2.5 min-w-0">
                                    <div className="size-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center font-bold text-sm shrink-0">
                                        {selectedIds.size}
                                    </div>
                                    <div className="min-w-0">
                                        <h4 className="text-sm font-semibold text-foreground truncate">
                                            Selected Deleted Tools: {selectedIds.size}
                                        </h4>
                                        <p className="text-xs text-muted-foreground truncate">
                                            {isAllSelected ? "All deleted tools selected" : "Custom trash selection"}
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                    <Button
                                        variant="ghost"
                                        size="sm"
                                        className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground hover:bg-muted/80 rounded-lg gap-1 cursor-pointer"
                                        onClick={handleClearSelection}
                                        title="Clear all selected tools"
                                    >
                                        <X className="size-3.5" />
                                        <span>Clear</span>
                                    </Button>
                                    <Button
                                        variant="ghost"
                                        size="icon"
                                        className="h-8 w-8 text-muted-foreground hover:text-foreground rounded-lg cursor-pointer"
                                        onClick={() => setIsBulkActionsOpen(false)}
                                        title="Collapse"
                                    >
                                        <ChevronDown className="size-4" />
                                    </Button>
                                </div>
                            </div>

                            {/* Action Buttons */}
                            <div className="flex flex-col gap-2 w-full">
                                <Button
                                    size="sm"
                                    className="h-9 text-xs rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white shadow-md flex items-center justify-center gap-1.5 font-medium cursor-pointer w-full"
                                    onClick={() => {
                                        triggerBulkRestore()
                                        setIsBulkActionsOpen(false)
                                    }}
                                >
                                    <RotateCcw className="size-3.5" />
                                    <span>Restore Selected ({selectedIds.size})</span>
                                </Button>

                                {isAdmin && (
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        className="h-9 text-xs font-medium rounded-xl text-rose-600 border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/30 flex items-center justify-center gap-1.5 cursor-pointer w-full"
                                        onClick={() => {
                                            triggerBulkPermanent()
                                            setIsBulkActionsOpen(false)
                                        }}
                                    >
                                        <Trash2 className="size-3.5" />
                                        <span>Permanent Delete ({selectedIds.size})</span>
                                    </Button>
                                )}
                            </div>
                        </div>
                    )}

                    {/* Single Left-Side Trigger Button showing count (1, 2, 3...) - Matches second image model */}
                    <button
                        type="button"
                        onClick={() => setIsBulkActionsOpen(prev => !prev)}
                        className={`flex items-center gap-2.5 bg-card/95 backdrop-blur-md px-3.5 py-2.5 rounded-2xl border border-border shadow-2xl ring-1 transition-all cursor-pointer select-none group shrink-0 ${
                            isBulkActionsOpen ? "ring-primary shadow-primary/10 bg-accent/40" : "ring-primary/20 hover:bg-accent/60"
                        }`}
                        title={isBulkActionsOpen ? "Close actions menu" : "Open actions menu"}
                    >
                        <div className="size-7 sm:size-8 rounded-xl bg-primary/15 text-primary flex items-center justify-center font-bold text-xs sm:text-sm shrink-0 group-hover:scale-105 transition-transform">
                            {selectedIds.size}
                        </div>
                        <div className="text-left">
                            <h4 className="text-xs sm:text-sm font-semibold text-foreground flex items-center gap-1.5">
                                <span>Selected Tools ({selectedIds.size})</span>
                                <ChevronUp className={`size-3.5 text-muted-foreground transition-transform duration-200 ${isBulkActionsOpen ? "rotate-180" : ""}`} />
                            </h4>
                            <p className="text-[10px] text-muted-foreground leading-tight hidden sm:block">
                                {isBulkActionsOpen ? "Click to close" : "Click to view actions"}
                            </p>
                        </div>
                    </button>
                </div>
            )}

            {/* Confirmation Dialog */}
            <AlertDialog open={dialogState.isOpen} onOpenChange={(open) => !actionLoading && setDialogState(prev => ({ ...prev, isOpen: open }))}>
                <AlertDialogContent className="rounded-xl max-w-md p-4 sm:p-5 shadow-2xl border-border/80">
                    <AlertDialogHeader className="space-y-1.5">
                        <AlertDialogTitle className="flex items-center gap-2 text-sm sm:text-base font-bold text-foreground">
                            {dialogState.type.includes('permanent') ? (
                                <>
                                    <div className="p-1.5 rounded-lg bg-rose-500/10 text-rose-600 shrink-0">
                                        <AlertTriangle className="size-4" />
                                    </div>
                                    <span className="text-rose-600 dark:text-rose-400">Confirm Permanent Deletion</span>
                                </>
                            ) : (
                                <>
                                    <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 shrink-0">
                                        <RotateCcw className="size-4" />
                                    </div>
                                    <span>Confirm Tool Restoration</span>
                                </>
                            )}
                        </AlertDialogTitle>
                        <AlertDialogDescription className="text-xs text-muted-foreground pt-1 leading-relaxed">
                            {dialogState.type === 'restore' && (
                                <>Are you sure you want to restore tool <strong className="text-foreground font-mono">{dialogState.targetToolId}</strong>? It will return to its original Project/Store inventory with its exact Tool ID and history.</>
                            )}
                            {dialogState.type === 'bulk-restore' && (
                                <>Are you sure you want to restore <strong>{selectedIds.size}</strong> selected tools? They will return to their respective Project/Store inventories.</>
                            )}
                            {dialogState.type === 'permanent' && (
                                <span className="text-rose-600 dark:text-rose-400 font-medium">
                                    WARNING: Permanently deleting tool <strong>{dialogState.targetToolId}</strong> will erase it forever from the database. This action CANNOT be undone.
                                </span>
                            )}
                            {dialogState.type === 'bulk-permanent' && (
                                <span className="text-rose-600 dark:text-rose-400 font-medium">
                                    WARNING: Permanently deleting <strong>{selectedIds.size}</strong> tools will erase them forever from the database. This action CANNOT be undone.
                                </span>
                            )}
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter className="gap-2 sm:gap-2 pt-3 border-t border-border/60 mt-3">
                        <AlertDialogCancel disabled={actionLoading} className="h-8 rounded-lg px-4 text-xs font-semibold hover:bg-muted/60 cursor-pointer">
                            Cancel
                        </AlertDialogCancel>
                        <AlertDialogAction
                            disabled={actionLoading}
                            onClick={handleConfirmAction}
                            className={`h-8 rounded-lg px-4.5 text-xs font-semibold cursor-pointer shadow-2xs ${
                                dialogState.type.includes('permanent')
                                    ? 'bg-rose-600 hover:bg-rose-700 text-white'
                                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                            }`}
                        >
                            {actionLoading ? (
                                <Loader2 className="size-3.5 animate-spin mr-1.5" />
                            ) : null}
                            {dialogState.type.includes('permanent') ? 'Permanently Delete' : 'Restore'}
                        </AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
            </AlertDialog>
        </div>
    )
}

export default TrashPage
