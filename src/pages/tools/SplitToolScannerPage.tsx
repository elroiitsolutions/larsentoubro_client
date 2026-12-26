import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import toolService from "@/services/tool.service";
import jsqr from "jsqr";
import { toast } from "sonner";
import {
    QrCode,
    Camera,
    CameraOff,
    Upload,
    Search,
    CheckCircle2,
    XCircle,
    Loader2,
    RefreshCw,
    RotateCcw,
    Layers,
    Tag,
    Store,
    X
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface ScannedPartTool {
    _id?: string;
    toolId: string;
    description: string;
    partType: "A" | "B" | null;
    partDisplay: string | null;
    assemblyFamily: string | null;
    storeKey: string;
    storeLabel: string;
    projectLabel: string;
    status: string;
    isDeleted?: boolean;
    isScrapped?: boolean;
    validityStatus?: string;
}

interface SlotState {
    tool: ScannedPartTool | null;
    loading: boolean;
    error: string | null;
    scanNonce: number;
}

interface ComparisonResult {
    signature: string;
    matched: boolean;
    title: string;
    message: string;
    tool1Id: string;
    tool2Id: string;
}

const PART_SUFFIX_REGEX = /^(.+?)(?:[\s_-]+(?:type|part)[\s_-]*|[\s_-]+)([AB])$/i;
const PAREN_PART_SUFFIX_REGEX = /^(.+?)[\s_-]*\(\s*(?:(?:type|part)[\s_-]*)?([AB])\s*\)$/i;

function classifyPartFallback(description?: string): {
    partType: "A" | "B" | null;
    partDisplay: string | null;
    assemblyFamily: string | null;
} {
    const trimmed = String(description || "").trim();
    if (!trimmed) return { partType: null, partDisplay: null, assemblyFamily: null };
    const match = trimmed.match(PART_SUFFIX_REGEX) || trimmed.match(PAREN_PART_SUFFIX_REGEX);
    if (!match) return { partType: null, partDisplay: null, assemblyFamily: null };

    const rawBase = match[1].replace(/[\s_-]+$/g, "").trim();
    const assemblyFamily = rawBase
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, "_")
        .replace(/^_+|_+$/g, "");
    const rawPart = match[2].toUpperCase();
    if (!assemblyFamily || (rawPart !== "A" && rawPart !== "B")) {
        return { partType: null, partDisplay: null, assemblyFamily: null };
    }
    return {
        partType: rawPart,
        partDisplay: `${rawPart} Tool`,
        assemblyFamily
    };
}

function extractToolCodeFromScan(rawCode: string): string {
    let extracted = String(rawCode || "").trim();
    if (extracted.includes("/vt/")) {
        extracted = extracted.split("/vt/").pop()?.split("?")[0] || extracted;
    } else if (extracted.includes("/tooldetails/")) {
        extracted = extracted.split("/tooldetails/").pop()?.split("?")[0] || extracted;
    } else if (extracted.includes("/")) {
        extracted = extracted.split("/").pop()?.split("?")[0] || extracted;
    }
    try {
        extracted = decodeURIComponent(extracted);
    } catch {
        // Keep raw trimmed string if malformed URI sequence
    }
    return extracted.trim();
}

function normalizeScannedTool(data: any): ScannedPartTool {
    const fallback = classifyPartFallback(data?.description || data?.name);
    const partType: "A" | "B" | null =
        data?.partType === "A" || data?.partType === "B" ? data.partType : fallback.partType;
    const partDisplay: string | null =
        data?.partDisplay || (partType ? `${partType} Tool` : fallback.partDisplay);
    const assemblyFamily: string | null = data?.assemblyFamily || fallback.assemblyFamily;

    const currentSiteObj = typeof data?.currentSite === "object" ? data.currentSite : null;
    const storeObj = typeof data?.store === "object" ? data.store : null;
    const projectObj = typeof data?.project === "object" ? data.project : null;

    const storeKeyRaw =
        currentSiteObj?._id ||
        currentSiteObj?.id ||
        storeObj?._id ||
        storeObj?.id ||
        (typeof data?.currentSite === "string" ? data.currentSite : "") ||
        (typeof data?.store === "string" ? data.store : "");

    const storeLabel =
        currentSiteObj?.name ||
        currentSiteObj?.siteName ||
        storeObj?.name ||
        storeObj?.siteName ||
        (typeof data?.store === "string" ? data.store : "") ||
        (typeof data?.currentSite === "string" ? data.currentSite : "") ||
        "N/A";

    const projectLabel =
        projectObj?.name ||
        projectObj?.code ||
        (typeof data?.project === "string" ? data.project : "") ||
        "N/A";

    return {
        _id: data?._id ? String(data._id) : undefined,
        toolId: String(data?.toolId || data?.toolCode || data?._id || "-"),
        description: String(data?.description || data?.name || "Tool"),
        partType,
        partDisplay,
        assemblyFamily,
        storeKey: String(storeKeyRaw || storeLabel || "").trim().toLowerCase(),
        storeLabel: String(storeLabel),
        projectLabel: String(projectLabel),
        status: String(data?.status || "Available"),
        isDeleted: Boolean(data?.isDeleted),
        isScrapped: Boolean(data?.isScrapped),
        validityStatus: data?.validityStatus
    };
}

function evaluateSplitToolMatch(
    tool1: ScannedPartTool,
    tool2: ScannedPartTool,
    sig: string
): ComparisonResult {
    const id1 = tool1.toolId;
    const id2 = tool2.toolId;
    const label1 = tool1.partDisplay || "Unclassified Tool";
    const label2 = tool2.partDisplay || "Unclassified Tool";

    if (
        (tool1._id && tool2._id && tool1._id === tool2._id) ||
        id1.trim().toUpperCase() === id2.trim().toUpperCase()
    ) {
        return {
            signature: sig,
            matched: false,
            title: "Not Matched (Same Tool Scanned Twice)",
            message: `Both Scanner 1 and Scanner 2 scanned the same tool (${id1}). Please scan two different tools (one A Tool and one B Tool).`,
            tool1Id: id1,
            tool2Id: id2
        };
    }

    if (tool1.isDeleted || tool1.isScrapped || tool2.isDeleted || tool2.isScrapped) {
        return {
            signature: sig,
            matched: false,
            title: "Not Matched (Deleted / Scrapped Tool)",
            message: `Cannot pair deleted or scrapped tools (${id1} & ${id2}).`,
            tool1Id: id1,
            tool2Id: id2
        };
    }

    if (!tool1.partType || !tool2.partType || !tool1.assemblyFamily || !tool2.assemblyFamily) {
        return {
            signature: sig,
            matched: false,
            title: "Not Matched (Not a Split A/B Tool Pair)",
            message: `${id1} (${label1}) and ${id2} (${label2}) are not both Type A / Type B split tools.`,
            tool1Id: id1,
            tool2Id: id2
        };
    }

    if (tool1.partType === tool2.partType) {
        return {
            signature: sig,
            matched: false,
            title: `Not Matched (Both Are ${tool1.partType} Tools)`,
            message: `Both scanned tools are ${tool1.partDisplay} (${id1} & ${id2}). Scan one A Tool and one B Tool to match.`,
            tool1Id: id1,
            tool2Id: id2
        };
    }

    if (tool1.assemblyFamily !== tool2.assemblyFamily) {
        return {
            signature: sig,
            matched: false,
            title: "Not Matched (Different Tool Types)",
            message: `${id1} (${tool1.description}) and ${id2} (${tool2.description}) belong to different tool families.`,
            tool1Id: id1,
            tool2Id: id2
        };
    }

    if (tool1.storeKey && tool2.storeKey && tool1.storeKey !== tool2.storeKey) {
        return {
            signature: sig,
            matched: false,
            title: "Not Matched (Different Stores)",
            message: `${id1} (${tool1.storeLabel}) and ${id2} (${tool2.storeLabel}) belong to different stores.`,
            tool1Id: id1,
            tool2Id: id2
        };
    }

    return {
        signature: sig,
        matched: true,
        title: "Tools Matched (Valid A & B Pair)",
        message: `${id1} (${label1}) and ${id2} (${label2}) match cleanly in ${tool1.storeLabel}.`,
        tool1Id: id1,
        tool2Id: id2
    };
}

interface ScannerSlotCardProps {
    slotNumber: 1 | 2;
    slotState: SlotState;
    isActive: boolean;
    facingMode: "environment" | "user";
    onActivate: () => void;
    onFlipCamera: () => void;
    onScanCode: (code: string) => void;
    onClear: () => void;
}

function ScannerSlotCard({
    slotNumber,
    slotState,
    isActive,
    facingMode,
    onActivate,
    onFlipCamera,
    onScanCode,
    onClear
}: ScannerSlotCardProps) {
    const [manualCode, setManualCode] = useState("");
    const [cameraActive, setCameraActive] = useState(false);
    const [cameraError, setCameraError] = useState<string | null>(null);

    const videoRef = useRef<HTMLVideoElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const animationFrameId = useRef<number | null>(null);

    const stopVideoTracks = useCallback(() => {
        if (animationFrameId.current) {
            cancelAnimationFrame(animationFrameId.current);
            animationFrameId.current = null;
        }
        if (videoRef.current && videoRef.current.srcObject) {
            const stream = videoRef.current.srcObject as MediaStream;
            stream.getTracks().forEach((track) => track.stop());
            videoRef.current.srcObject = null;
        }
        setCameraActive(false);
    }, []);

    const scanFrame = useCallback(() => {
        if (!videoRef.current || !canvasRef.current || !isActive || slotState.loading) return;
        const video = videoRef.current;
        const canvas = canvasRef.current;

        if (video.readyState === video.HAVE_ENOUGH_DATA) {
            const ctx = canvas.getContext("2d");
            if (ctx) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                const code = jsqr(imageData.data, imageData.width, imageData.height, {
                    inversionAttempts: "dontInvert"
                });
                if (code && code.data) {
                    stopVideoTracks();
                    onScanCode(code.data);
                    return;
                }
            }
        }

        if (isActive) {
            animationFrameId.current = requestAnimationFrame(scanFrame);
        }
    }, [isActive, slotState.loading, stopVideoTracks, onScanCode]);

    useEffect(() => {
        let cancelled = false;
        let currentStream: MediaStream | null = null;

        const startCamera = async () => {
            setCameraError(null);
            try {
                const stream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode }
                });
                if (cancelled) {
                    stream.getTracks().forEach((t) => t.stop());
                    return;
                }
                currentStream = stream;
                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    videoRef.current.setAttribute("playsinline", "true");
                    await videoRef.current.play();
                    if (!cancelled) {
                        setCameraActive(true);
                    }
                }
            } catch {
                if (!cancelled) {
                    setCameraError("Camera access unavailable. Use manual ID or upload QR image.");
                    setCameraActive(false);
                }
            }
        };

        if (isActive && !slotState.loading) {
            startCamera();
        } else {
            stopVideoTracks();
        }

        return () => {
            cancelled = true;
            if (currentStream) {
                currentStream.getTracks().forEach((t) => t.stop());
            }
            stopVideoTracks();
        };
    }, [isActive, facingMode, slotState.loading, stopVideoTracks]);

    useEffect(() => {
        if (cameraActive && isActive && !slotState.loading) {
            animationFrameId.current = requestAnimationFrame(scanFrame);
        }
        return () => {
            if (animationFrameId.current) {
                cancelAnimationFrame(animationFrameId.current);
            }
        };
    }, [cameraActive, isActive, slotState.loading, scanFrame]);

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement("canvas");
                const ctx = canvas.getContext("2d");
                canvas.width = img.width;
                canvas.height = img.height;
                if (ctx) {
                    ctx.drawImage(img, 0, 0);
                    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                    const code = jsqr(imageData.data, imageData.width, imageData.height);
                    if (code && code.data) {
                        onScanCode(code.data);
                    } else {
                        toast.error(`Scanner ${slotNumber}: No valid QR code found in image.`);
                    }
                }
            };
            img.src = event.target?.result as string;
        };
        reader.readAsDataURL(file);
        e.target.value = "";
    };

    const handleManualSubmit = (e: React.FormEvent) => {
        e.preventDefault();
        if (!manualCode.trim()) {
            toast.error(`Enter a Tool ID or QR link for Scanner ${slotNumber}.`);
            return;
        }
        onScanCode(manualCode.trim());
        setManualCode("");
    };

    const scannedTool = slotState.tool;
    const partColorClasses =
        scannedTool?.partType === "A"
            ? "bg-sky-500/15 border-sky-500/40 text-sky-700 dark:text-sky-300"
            : scannedTool?.partType === "B"
            ? "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300"
            : "bg-slate-500/15 border-slate-500/30 text-slate-600 dark:text-slate-300";

    return (
        <div
            className={`rounded-2xl border bg-card text-card-foreground shadow-sm overflow-hidden transition-all flex flex-col ${
                isActive
                    ? "border-primary ring-2 ring-primary/15"
                    : "border-border/80"
            }`}
        >
            {/* Header */}
            <div className="px-4 py-2.5 border-b border-border/60 flex items-center justify-between gap-2 bg-muted/25">
                <div className="flex items-center gap-2.5 min-w-0">
                    <span className="size-6 rounded-lg bg-primary/10 text-primary text-xs font-extrabold flex items-center justify-center shrink-0">
                        {slotNumber}
                    </span>
                    <span className="text-sm font-bold truncate">
                        Scanner {slotNumber}
                    </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                    {scannedTool?.partType && (
                        <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-black uppercase border ${partColorClasses}`}
                        >
                            <Layers className="size-3" />
                            {scannedTool.partDisplay}
                        </span>
                    )}
                    {scannedTool && !isActive && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={onActivate}
                            title={`Rescan Scanner ${slotNumber}`}
                            className="text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            <RefreshCw className="size-3.5" />
                        </Button>
                    )}
                    {(scannedTool || slotState.error || isActive) && (
                        <Button
                            type="button"
                            variant="ghost"
                            size="icon-xs"
                            onClick={onClear}
                            title={`Clear Scanner ${slotNumber}`}
                            className="text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                            <X className="size-4" />
                        </Button>
                    )}
                </div>
            </div>

            <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                {/* Active Camera Viewfinder OR Scanned Result OR Scan Trigger */}
                {isActive ? (
                    <div className="relative h-56 w-full rounded-xl bg-slate-950 border border-slate-800 overflow-hidden flex items-center justify-center">
                        <video
                            ref={videoRef}
                            className={`w-full h-full object-cover ${
                                cameraActive ? "opacity-100" : "opacity-0 absolute"
                            }`}
                        />
                        <canvas ref={canvasRef} className="hidden" />

                        {!cameraActive && (
                            <div className="flex flex-col items-center justify-center p-4 text-center gap-2 text-slate-300">
                                {cameraError ? (
                                    <CameraOff className="size-6 text-amber-400" />
                                ) : (
                                    <Camera className="size-6 text-emerald-400 animate-pulse" />
                                )}
                                <p className="text-xs text-slate-400 max-w-[230px]">
                                    {cameraError || "Starting camera..."}
                                </p>
                            </div>
                        )}

                        {cameraActive && (
                            <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
                                <div className="relative size-36 border-2 border-emerald-500/70 rounded-xl">
                                    <div className="w-full h-0.5 bg-emerald-400/80 animate-pulse absolute top-1/2 -translate-y-1/2" />
                                </div>
                            </div>
                        )}

                        {/* Floating Camera Controls */}
                        <div className="absolute bottom-2.5 right-2.5 flex items-center gap-2 z-10">
                            <button
                                type="button"
                                onClick={onFlipCamera}
                                title="Flip Camera"
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/85 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer backdrop-blur-xs"
                            >
                                <RefreshCw className="size-3.5" />
                                Flip
                            </button>
                            <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-900/85 hover:bg-slate-800 border border-slate-700 text-[11px] font-semibold text-slate-200 cursor-pointer backdrop-blur-xs">
                                <Upload className="size-3.5" />
                                Upload
                                <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={handleFileUpload}
                                />
                            </label>
                        </div>

                        {slotState.loading && (
                            <div className="absolute inset-0 bg-slate-950/80 flex flex-col items-center justify-center gap-2 z-20">
                                <Loader2 className="size-6 animate-spin text-emerald-400" />
                                <span className="text-xs font-semibold text-emerald-300">
                                    Checking...
                                </span>
                            </div>
                        )}
                    </div>
                ) : scannedTool ? (
                    <div className="rounded-xl border border-border/70 bg-muted/25 p-3.5 space-y-2 text-xs">
                        <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-bold text-foreground truncate" title={scannedTool.description}>
                                {scannedTool.description}
                            </p>
                            <span className="text-[11px] font-semibold text-muted-foreground shrink-0">
                                {scannedTool.status}
                            </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-background border border-border font-mono text-xs font-bold">
                                <Tag className="size-3 text-primary" />
                                {scannedTool.toolId}
                            </span>
                            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground truncate">
                                <Store className="size-3.5 text-primary shrink-0" />
                                <span className="truncate font-medium text-foreground">
                                    {scannedTool.storeLabel}
                                </span>
                            </span>
                        </div>
                    </div>
                ) : (
                    <div className="flex items-center gap-2.5">
                        <button
                            type="button"
                            onClick={onActivate}
                            disabled={slotState.loading}
                            className="flex-1 h-28 rounded-xl border border-dashed border-border hover:border-primary/60 bg-muted/15 hover:bg-primary/5 px-4 flex items-center justify-center gap-3 transition-colors cursor-pointer"
                        >
                            {slotState.loading ? (
                                <>
                                    <Loader2 className="size-5 animate-spin text-primary" />
                                    <span className="text-xs font-semibold text-muted-foreground">
                                        Loading...
                                    </span>
                                </>
                            ) : (
                                <>
                                    <div className="size-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
                                        <QrCode className="size-5" />
                                    </div>
                                    <div className="text-left">
                                        <span className="text-sm font-bold text-foreground block">
                                            Scan Tool {slotNumber}
                                        </span>
                                        <span className="text-[11px] text-muted-foreground block">
                                            Tap to open camera
                                        </span>
                                    </div>
                                </>
                            )}
                        </button>
                        <label
                            title="Upload QR Image"
                            className="h-28 w-24 rounded-xl border border-border/80 bg-muted/15 hover:bg-accent px-2.5 flex flex-col items-center justify-center gap-1.5 cursor-pointer transition-colors shrink-0"
                        >
                            <Upload className="size-5 text-muted-foreground" />
                            <span className="text-[11px] font-semibold text-muted-foreground">
                                Image
                            </span>
                            <input
                                type="file"
                                accept="image/*"
                                className="hidden"
                                onChange={handleFileUpload}
                            />
                        </label>
                    </div>
                )}

                {/* Inline Error */}
                {slotState.error && (
                    <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 flex items-center gap-2 text-xs text-rose-700 dark:text-rose-300">
                        <XCircle className="size-4 shrink-0" />
                        <span className="truncate">{slotState.error}</span>
                    </div>
                )}

                {/* Manual Entry */}
                <form onSubmit={handleManualSubmit} className="flex gap-2">
                    <Input
                        type="text"
                        placeholder={`Manual Tool ID ${slotNumber}...`}
                        value={manualCode}
                        onChange={(e) => setManualCode(e.target.value)}
                        className="h-9 text-xs rounded-xl"
                    />
                    <Button
                        type="submit"
                        size="sm"
                        variant="secondary"
                        disabled={slotState.loading || !manualCode.trim()}
                        className="h-9 px-3.5 rounded-xl text-xs cursor-pointer shrink-0"
                    >
                        <Search className="size-3.5 mr-1" />
                        Check
                    </Button>
                </form>
            </div>
        </div>
    );
}

const INITIAL_SLOT: SlotState = {
    tool: null,
    loading: false,
    error: null,
    scanNonce: 0
};

export function SplitToolScannerPage() {
    const { user } = useAuth();
    const [activeSlot, setActiveSlot] = useState<1 | 2 | null>(null);
    const [facingMode, setFacingMode] = useState<"environment" | "user">("environment");
    const [slot1, setSlot1] = useState<SlotState>(INITIAL_SLOT);
    const [slot2, setSlot2] = useState<SlotState>(INITIAL_SLOT);
    const lastNotifiedSigRef = useRef<string>("");

    const lookupForSlot = useCallback(
        async (slotNumber: 1 | 2, rawCode: string) => {
            const extractedToolId = extractToolCodeFromScan(rawCode);
            if (!extractedToolId) {
                toast.error(`Scanner ${slotNumber}: Invalid QR code.`);
                return;
            }

            const setSlot = slotNumber === 1 ? setSlot1 : setSlot2;
            setSlot((prev) => ({ ...prev, loading: true, error: null }));
            setActiveSlot(null);

            try {
                let rawData: any = null;
                if (user && user.role !== "Guest") {
                    const res = await toolService.getToolById(extractedToolId);
                    if (res?.success && res?.data) {
                        rawData = res.data;
                    } else {
                        throw new Error(res?.message || "Tool not found.");
                    }
                } else {
                    const res = await toolService.lookupToolValidity(extractedToolId);
                    if (res?.success && res?.data) {
                        rawData = res.data;
                    } else {
                        throw new Error(res?.message || "Invalid QR code or Tool Not Found.");
                    }
                }

                const normalized = normalizeScannedTool(rawData);
                setSlot((prev) => ({
                    tool: normalized,
                    loading: false,
                    error: null,
                    scanNonce: prev.scanNonce + 1
                }));
            } catch (error: any) {
                const msg =
                    error?.response?.data?.message ||
                    error?.message ||
                    "Invalid QR Code or Tool Not Found.";
                setSlot((prev) => ({
                    ...prev,
                    tool: null,
                    loading: false,
                    error: msg,
                    scanNonce: prev.scanNonce + 1
                }));
                toast.error(`Scanner ${slotNumber}: ${msg}`);
            }
        },
        [user]
    );

    const comparison = useMemo<ComparisonResult | null>(() => {
        if (!slot1.tool || !slot2.tool) return null;
        const sig = `${slot1.tool.toolId}:${slot1.scanNonce}|${slot2.tool.toolId}:${slot2.scanNonce}`;
        return evaluateSplitToolMatch(slot1.tool, slot2.tool, sig);
    }, [slot1.tool, slot1.scanNonce, slot2.tool, slot2.scanNonce]);

    // Trigger green/red toast notification automatically when both tools finish scanning
    useEffect(() => {
        if (!comparison) {
            lastNotifiedSigRef.current = "";
            return;
        }
        if (lastNotifiedSigRef.current === comparison.signature) return;
        lastNotifiedSigRef.current = comparison.signature;

        if (comparison.matched) {
            toast.success(`${comparison.title} — ${comparison.tool1Id} & ${comparison.tool2Id}`);
        } else {
            toast.error(`${comparison.title} — ${comparison.tool1Id} & ${comparison.tool2Id}`);
        }
    }, [comparison]);

    const handleResetAll = () => {
        setActiveSlot(null);
        setSlot1(INITIAL_SLOT);
        setSlot2(INITIAL_SLOT);
        lastNotifiedSigRef.current = "";
    };

    const handleClearSlot = (slotNumber: 1 | 2) => {
        if (activeSlot === slotNumber) setActiveSlot(null);
        if (slotNumber === 1) {
            setSlot1(INITIAL_SLOT);
        } else {
            setSlot2(INITIAL_SLOT);
        }
        lastNotifiedSigRef.current = "";
    };

    return (
        <div className="p-4 sm:p-5 max-w-4xl mx-auto space-y-4">
            {/* Top Controls */}
            <div className="flex items-center justify-between gap-3">
                <span className="text-xs sm:text-sm text-muted-foreground font-medium">
                    Scan Tool 1 (A or B), then scan Tool 2 to verify same-store pair compatibility.
                </span>
                {(slot1.tool || slot2.tool || slot1.error || slot2.error || activeSlot !== null) && (
                    <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleResetAll}
                        className="rounded-xl text-xs cursor-pointer shrink-0"
                    >
                        <RotateCcw className="size-3.5 mr-1.5" />
                        Reset
                    </Button>
                )}
            </div>

            {/* Match / Mismatch Notification Banner */}
            {comparison && (
                <div
                    role="status"
                    className={`rounded-2xl border px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-xs ${
                        comparison.matched
                            ? "bg-emerald-500/12 border-emerald-500/40 text-emerald-800 dark:text-emerald-200"
                            : "bg-rose-500/12 border-rose-500/40 text-rose-800 dark:text-rose-200"
                    }`}
                >
                    <div className="flex items-center gap-3 min-w-0">
                        {comparison.matched ? (
                            <CheckCircle2 className="size-6 text-emerald-600 dark:text-emerald-300 shrink-0" />
                        ) : (
                            <XCircle className="size-6 text-rose-600 dark:text-rose-300 shrink-0" />
                        )}
                        <div className="min-w-0">
                            <p className="text-sm font-extrabold uppercase tracking-wide leading-tight">
                                {comparison.title}
                            </p>
                            <p className="text-xs opacity-90 leading-snug mt-0.5">
                                {comparison.message}
                            </p>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 font-mono text-[11px] font-bold">
                        <span className="px-2.5 py-1 rounded-md bg-background/80 border border-current/20">
                            1: {comparison.tool1Id} ({slot1.tool?.partDisplay || "N/A"})
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-background/80 border border-current/20">
                            2: {comparison.tool2Id} ({slot2.tool?.partDisplay || "N/A"})
                        </span>
                    </div>
                </div>
            )}

            {/* Balanced Side-by-Side Scanners */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <ScannerSlotCard
                    slotNumber={1}
                    slotState={slot1}
                    isActive={activeSlot === 1}
                    facingMode={facingMode}
                    onActivate={() => setActiveSlot(1)}
                    onFlipCamera={() =>
                        setFacingMode((prev) => (prev === "environment" ? "user" : "environment"))
                    }
                    onScanCode={(code) => lookupForSlot(1, code)}
                    onClear={() => handleClearSlot(1)}
                />

                <ScannerSlotCard
                    slotNumber={2}
                    slotState={slot2}
                    isActive={activeSlot === 2}
                    facingMode={facingMode}
                    onActivate={() => setActiveSlot(2)}
                    onFlipCamera={() =>
                        setFacingMode((prev) => (prev === "environment" ? "user" : "environment"))
                    }
                    onScanCode={(code) => lookupForSlot(2, code)}
                    onClear={() => handleClearSlot(2)}
                />
            </div>
        </div>
    );
}

export default SplitToolScannerPage;
