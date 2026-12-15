"use client";

import * as React from "react";
import { useState, useRef, useCallback, useEffect } from "react";
import { usePermissionGuard } from "@/hooks/use-permission-guard";
import { PermissionRequiredDialog } from "@/components/shared/permission-required-dialog";
import { motion, AnimatePresence } from "framer-motion";
import {
  Camera,
  X,
  RefreshCw,
  Check,
  Sparkles,
  AlertCircle,
  Loader2,
  SwitchCamera,
  Flame,
  Zap,
  Droplet,
  Coffee,
  Sun,
  Moon,
  Apple,
  Pill,
  Plus,
  ArrowRight,
  Leaf,
  Candy,
  Waves,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useLocale } from "@/lib/i18n/locale-context";
import { apiFetch } from '@/lib/mobile-api';
import { Button } from "@/components/ui/button";

// ═══════════════════════════════════════════════════════════════
// Image Compression Utility
// Reduces camera photos from 5-20MB to ~200KB for fast upload
// ═══════════════════════════════════════════════════════════════

// Compress to stay under Groq's 4MB base64 limit.
// 640px @ 0.5 quality ≈ 50-150KB — well under the limit, good enough for food ID.
const MAX_IMAGE_DIMENSION = 640;
const JPEG_QUALITY = 0.5;
const MAX_COMPRESSED_BYTES = 3_500_000; // 3.5MB safety margin under Groq's 4MB base64 limit

function compressImage(sourceCanvas: HTMLCanvasElement): string | null {
  let { width, height } = sourceCanvas;

  // Guard: skip if canvas has no valid dimensions
  if (!width || !height || width <= 0 || height <= 0) return null;

  // Scale down if larger than max dimension
  if (width > MAX_IMAGE_DIMENSION || height > MAX_IMAGE_DIMENSION) {
    const ratio = Math.min(MAX_IMAGE_DIMENSION / width, MAX_IMAGE_DIMENSION / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = width;
  tempCanvas.height = height;
  const ctx = tempCanvas.getContext('2d');
  if (!ctx) return null;
  ctx.drawImage(sourceCanvas, 0, 0, width, height);

  // Try requested quality first; if still too large, progressively reduce
  let quality = JPEG_QUALITY;
  let dataUrl = tempCanvas.toDataURL('image/jpeg', quality);

  // If the base64 data URL exceeds our budget, reduce quality until it fits
  while (dataUrl.length > MAX_COMPRESSED_BYTES && quality > 0.2) {
    quality -= 0.1;
    dataUrl = tempCanvas.toDataURL('image/jpeg', quality);
  }

  // Release the pixel buffer immediately to free GPU memory on mobile
  tempCanvas.width = 0;
  tempCanvas.height = 0;
  return dataUrl;
}

// ═══════════════════════════════════════════════════════════════
// Types
// ═══════════════════════════════════════════════════════════════

export interface AnalyzedFood {
  name: string;
  description: string;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sugar?: number;
  sodium?: number;
  servingSize: number;
  servingUnit: string;
  confidence: number;
  detectedItems: Array<{ name: string; grams: number }>;
}

type MealType = "breakfast" | "lunch" | "dinner" | "snack" | "supplements";

interface FoodPhotoScannerProps {
  open: boolean;
  onClose: () => void;
  onSelectMeal: (food: AnalyzedFood, mealType: MealType) => Promise<void>;
  onManualAdd?: () => void;
}

type ScannerStatus = "idle" | "camera" | "capturing" | "analyzing" | "result" | "not_food" | "error";

// ═══════════════════════════════════════════════════════════════
// Meal Config
// ═══════════════════════════════════════════════════════════════

const MEAL_CONFIG = {
  breakfast: { icon: Coffee, label: "Breakfast", color: "from-amber-500/20 to-orange-500/20", borderColor: "border-amber-500/30", textColor: "text-amber-600 dark:text-amber-400" },
  lunch: { icon: Sun, label: "Lunch", color: "from-yellow-500/20 to-amber-500/20", borderColor: "border-yellow-500/30", textColor: "text-yellow-600 dark:text-yellow-400" },
  dinner: { icon: Moon, label: "Dinner", color: "from-indigo-500/20 to-purple-500/20", borderColor: "border-indigo-500/30", textColor: "text-indigo-600 dark:text-indigo-400" },
  snack: { icon: Apple, label: "Snack", color: "from-emerald-500/20 to-teal-500/20", borderColor: "border-emerald-500/30", textColor: "text-emerald-600 dark:text-emerald-400" },
  supplements: { icon: Pill, label: "Supps", color: "from-rose-500/20 to-pink-500/20", borderColor: "border-rose-500/30", textColor: "text-rose-600 dark:text-rose-400" },
};

// ═══════════════════════════════════════════════════════════════
// Food Photo Scanner Component
// ═══════════════════════════════════════════════════════════════

export function FoodPhotoScanner({
  open,
  onClose,
  onSelectMeal,
  onManualAdd,
}: FoodPhotoScannerProps) {
  const [status, setStatus] = useState<ScannerStatus>("idle");
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [analyzedFood, setAnalyzedFood] = useState<AnalyzedFood | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedMeal, setSelectedMeal] = useState<MealType | null>(null);
  const [isAdding, setIsAdding] = useState(false);
  const [customServing, setCustomServing] = useState<number | null>(null);
  const [isEditingServing, setIsEditingServing] = useState(false);
  const [servingEditText, setServingEditText] = useState('');
  // Per-item amount multipliers — each detected item defaults to 1.0 (its equal share).
  // User can adjust each item's amount; macros recalculate as sum(itemMultiplier) / itemCount * originalMacros.
  const [itemAmounts, setItemAmounts] = useState<number[]>([]);

  const { t } = useLocale();
  const mealLabel = (key: string) => {
    const map: Record<string, string> = {
      breakfast: t('foods.log.breakfast'),
      lunch: t('foods.log.lunch'),
      dinner: t('foods.log.dinner'),
      snack: t('foods.log.snack'),
      supplements: t('scanner.supps'),
    };
    return map[key] || key;
  };

  // Camera permission guard — keeps asking until granted
  const cameraGuard = usePermissionGuard('camera');

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  // Track whether component is still mounted — prevents setState on unmounted
  // component after async awaits in startCamera / capturePhoto
  const isMountedRef = useRef(true);
  // Store the capture setInterval ID so it can be cleaned up on unmount
  const captureIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  // Incremented each time camera opens — forces a fresh <video> DOM element
  // which prevents the "black screen on re-open" bug in Capacitor WebViews
  // where stale tracks block new stream acquisition on the same element.
  const [cameraKey, setCameraKey] = useState(0);

  // Cleanup on close and unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      // Clear any pending capture interval
      if (captureIntervalRef.current) {
        clearInterval(captureIntervalRef.current);
        captureIntervalRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setStatus("idle");
      setCapturedImage(null);
      setAnalyzedFood(null);
      setError(null);
      setSelectedMeal(null);
      setCustomServing(null);
    }
  }, [open]);

  // Start camera when entering camera mode
  useEffect(() => {
    if (open && status === "camera") {
      startCamera();
    }
    return () => {
      if (status === "camera") {
        stopCamera();
      }
    };
  }, [open, status]);

  const startCamera = useCallback(async () => {
    try {
      // ── Aggressive cleanup of any previous camera state ──
      // Stop ALL tracks (video + audio if any) and null out refs.
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(t => { try { t.stop(); } catch {} });
        streamRef.current = null;
      }
      if (videoRef.current) {
        videoRef.current.pause();
        videoRef.current.removeAttribute('src');
        videoRef.current.srcObject = null;
        videoRef.current.load();
      }

      // Wait for the browser/Capacitor to fully release the camera hardware.
      // 500ms is needed on some Android devices; 100ms was insufficient.
      await new Promise(r => setTimeout(r, 500));

      // If component unmounted during the wait, stop any stream we may have
      // and return early to avoid setState on unmounted component.
      if (!isMountedRef.current) {
        // Read ref via helper to break TypeScript's control-flow narrowing
        // (TS thinks current is null after the earlier streamRef.current = null on line 179,
        //  but an async gap means the ref could have been reassigned externally)
        const currentStream = (streamRef as React.MutableRefObject<MediaStream | null>).current;
        if (currentStream) {
          currentStream.getTracks().forEach(t => { try { t.stop(); } catch {} });
        }
        streamRef.current = null;
        return;
      }

      // Request back camera with a 3-tier fallback strategy.
      // On Capacitor WebView, the first request after permission grant works,
      // but subsequent requests may fail if facingMode is too strict.
      let stream: MediaStream | null = null;

      // Strategy 1: Exact back camera
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { exact: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
      } catch {
        // Strategy 2: Prefer back camera (less strict)
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment", width: { ideal: 1920 }, height: { ideal: 1080 } },
            audio: false,
          });
        } catch {
          // Strategy 3: Any available camera as last resort
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { width: { ideal: 1920 }, height: { ideal: 1080 } },
              audio: false,
            });
          } catch {
            throw new Error('No camera available');
          }
        }
      }

      streamRef.current = stream;

      if (!isMountedRef.current) {
        // Component unmounted while acquiring stream — release hardware
        stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
        streamRef.current = null;
        return;
      }

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        // Wait for the stream to be actually loaded before playing
        await new Promise<void>((resolve) => {
          videoRef.current!.onloadedmetadata = () => resolve();
          setTimeout(resolve, 3000); // Timeout fallback
        });

        if (!isMountedRef.current) {
          // Component unmounted while waiting for metadata — release stream
          stream.getTracks().forEach(t => { try { t.stop(); } catch {} });
          streamRef.current = null;
          return;
        }

        await videoRef.current.play();
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      setError(t('scanner.cameraDenied'));
      setStatus("error");
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => { try { track.stop(); } catch {} });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.pause();
      videoRef.current.removeAttribute('src');
      videoRef.current.srcObject = null;
    }
  }, []);

  const capturePhoto = useCallback(async () => {
    if (!videoRef.current || !canvasRef.current) return;

    const video = videoRef.current;
    const canvas = canvasRef.current;

    // Wait for video to have valid dimensions (camera stream may not be ready yet)
    if (!video.videoWidth || !video.videoHeight) {
      // Wait up to 2s for the video to be ready
      try {
        await new Promise<void>((resolve, reject) => {
          let elapsed = 0;
          const check = setInterval(() => {
            if (!isMountedRef.current) {
              clearInterval(check);
              captureIntervalRef.current = null;
              reject(new Error('Component unmounted'));
              return;
            }
            if (video.videoWidth > 0 && video.videoHeight > 0) {
              clearInterval(check);
              captureIntervalRef.current = null;
              resolve();
            } else if (elapsed > 2000) {
              clearInterval(check);
              captureIntervalRef.current = null;
              reject(new Error('Camera not ready'));
            }
            elapsed += 100;
          }, 100);
          captureIntervalRef.current = check;
        });
      } catch (err) {
        if (!isMountedRef.current) return;
        setError(t('scanner.cameraNotReady'));
        setStatus('error');
        return;
      }
    }

    setStatus("capturing");

    // Set canvas to video dimensions
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Draw video frame to canvas
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // Stop camera
    stopCamera();

    // Convert to base64 (full quality for display)
    const fullImageData = canvas.toDataURL("image/jpeg", 0.9);
    setCapturedImage(fullImageData);
    setStatus("analyzing");

    // Compress image for API upload (reduces payload from ~5-20MB to ~200KB)
    const compressedImage = compressImage(canvas);
    if (!compressedImage) {
      setError(t('scanner.imageProcessError'));
      setStatus('error');
      return;
    }

    // Analyze the image
    try {
      const response = await apiFetch("/api/analyze-food-photo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: compressedImage }),
      });

      // Handle non-JSON responses (504 HTML error pages, etc.)
      const contentType = response.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        if (response.status === 504) {
          throw new Error(t('scanner.timedOut'));
        }
        if (response.status >= 500) {
          throw new Error(t('scanner.serverError'));
        }
        throw new Error(t('scanner.unexpectedResponse'));
      }

      const data = await response.json();

      if (data.success && data.isFood === false) {
        // AI classified the image as non-food
        setStatus("not_food");
      } else if (data.success && data.food) {
        setAnalyzedFood(data.food);
        setCustomServing(null);
        // Initialize per-item amounts to the AI-estimated gram weight for each item.
        // The API now returns detectedItems as [{name, grams}] — use the actual
        // per-item weights, not an equal split.
        setItemAmounts(data.food.detectedItems.map((item: { name: string; grams: number }) => Math.round(item.grams) || 0));
        setStatus("result");
      } else {
        // Include the detail field (if present) so the exact Groq error shows in the UI
        const errorDetail = data.detail ? `${data.error} — ${data.detail}` : (data.error || "Failed to analyze food");
        console.error('[Food Scanner] API error:', { status: response.status, error: data.error, detail: data.detail, code: data.code });
        setError(errorDetail);
        setStatus("error");
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : t('common.error');
      setError(message);
      setStatus("error");
    }
  }, [stopCamera]);

  const handleRetake = useCallback(async () => {
    // Check camera permission before re-opening camera
    const granted = await cameraGuard.request();
    if (!granted) return; // Permission dialog will keep showing
    // Fully stop camera before re-opening to prevent black screen.
    // Also increment cameraKey to force a brand-new <video> DOM element,
    // which is the most reliable fix for Capacitor WebView camera reuse bugs.
    stopCamera();
    setCapturedImage(null);
    setAnalyzedFood(null);
    setError(null);
    setSelectedMeal(null);
    setCustomServing(null);
    setCameraKey(prev => prev + 1);
    setStatus("camera");
  }, [stopCamera, cameraGuard]);

  // Derive effective serving and proportionally-adjusted macros
  const effectiveServing = customServing ?? analyzedFood?.servingSize ?? 0;
  const servingRatio = analyzedFood && analyzedFood.servingSize > 0
    ? effectiveServing / analyzedFood.servingSize
    : 1;

  // Per-item amounts are stored in GRAMS (actual serving weights).
  // Default: split the original servingSize equally across all detected items.
  // itemRatio = totalItemGrams / originalServingSize
  //   - If user keeps defaults → totalItemGrams = servingSize → ratio = 1 (unchanged)
  //   - If user increases item grams → ratio > 1 (more food → more macros)
  //   - If user removes an item (sets to 0g) → ratio < 1 (less food → fewer macros)
  const itemCount = analyzedFood?.detectedItems.length ?? 0;
  const originalServing = analyzedFood?.servingSize ?? 0;
  const totalItemGrams = itemCount > 0 && itemAmounts.length === itemCount
    ? itemAmounts.reduce((sum, g) => sum + Math.max(0, g), 0)
    : 0;
  const itemRatio = originalServing > 0 && itemCount > 0 && itemAmounts.length === itemCount
    ? totalItemGrams / originalServing
    : 1;

  // Combined ratio = serving size × item grams
  const combinedRatio = servingRatio * itemRatio;

  const displayFood = analyzedFood ? {
    ...analyzedFood,
    calories: Math.round(analyzedFood.calories * combinedRatio),
    protein: Math.round(analyzedFood.protein * combinedRatio * 10) / 10,
    carbs: Math.round(analyzedFood.carbs * combinedRatio * 10) / 10,
    fat: Math.round(analyzedFood.fat * combinedRatio * 10) / 10,
    fiber: analyzedFood.fiber ? Math.round(analyzedFood.fiber * combinedRatio * 10) / 10 : undefined,
    sugar: analyzedFood.sugar ? Math.round(analyzedFood.sugar * combinedRatio * 10) / 10 : undefined,
    sodium: analyzedFood.sodium ? Math.round(analyzedFood.sodium * combinedRatio * 10) / 10 : undefined,
    servingSize: effectiveServing * itemRatio,
  } : null;

  // Whether this food detection should be blocked from adding
  const isBlockedFood = displayFood
    ? displayFood.confidence < 0.5 || /unknown|unidentified|could not identify|not recognizable|cannot determine/i.test(displayFood.name)
    : false;

  const handleAddToMeal = useCallback(async () => {
    if (!displayFood || !selectedMeal || isAdding || displayFood.servingSize <= 0) return;
    // Block low-confidence detections and unidentified foods
    if (isBlockedFood) return;

    setError(null);
    setIsAdding(true);
    try {
      await onSelectMeal(displayFood, selectedMeal);
      onClose();
    } catch (err) {
      setError(t('scanner.addFoodFailed'));
    } finally {
      setIsAdding(false);
    }
  }, [displayFood, selectedMeal, onSelectMeal, onClose, isBlockedFood, isAdding, t]);

  const openCamera = useCallback(async () => {
    // Check camera permission before opening camera
    const granted = await cameraGuard.request();
    if (!granted) return; // Permission dialog will keep showing
    setCustomServing(null);
    setCameraKey(prev => prev + 1);
    setStatus("camera");
  }, [cameraGuard]);

  if (!open) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 bg-black"
    >
      {/* Hidden canvas for capture */}
      <canvas ref={canvasRef} className="hidden" />

      {/* ─────────────────────────────────────────────────────────
          IDLE STATE - Initial camera button
          ───────────────────────────────────────────────────────── */}
      <AnimatePresence mode="wait">
        {status === "idle" && (
          <motion.div
            key="idle"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex flex-col"
          >
            {/* Header — safe-area-inset-top keeps the close button visible below the notch/status bar */}
            <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent" style={{ paddingTop: 'max(16px, env(safe-area-inset-top, 16px))', paddingLeft: 16, paddingRight: 16, paddingBottom: 16 }}>
              <div className="flex items-center gap-2 text-white">
                <Camera className="w-5 h-5" />
                <span className="font-medium">{t('scanner.foodScanner')}</span>
              </div>
              <button
                onClick={onClose}
                className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>

            {/* Center content */}
            <div className="flex-1 flex flex-col items-center justify-center p-6">
              <motion.div
                initial={{ scale: 0.8, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ delay: 0.1 }}
                className="w-32 h-32 rounded-full bg-gradient-to-br from-emerald-500/20 to-teal-500/20 border-2 border-emerald-500/30 flex items-center justify-center mb-6"
              >
                <Camera className="w-14 h-14 text-emerald-500" />
              </motion.div>
              
              <h2 className="text-white text-xl font-semibold mb-2">
                {t('scanner.scanYourFood')}
              </h2>
              <p className="text-white/60 text-center max-w-xs mb-8">
                {t('scanner.autoDetectInfo')}
              </p>

              <Button
                onClick={openCamera}
                className="bg-emerald-500 hover:bg-emerald-600 text-white px-8 py-6 rounded-2xl text-lg font-medium"
              >
                <Camera className="w-5 h-5 mr-2" />
                {t('scanner.openCamera')}
              </Button>
            </div>
          </motion.div>
        )}

        {/* ─────────────────────────────────────────────────────────
            CAMERA STATE - Live camera view
            ───────────────────────────────────────────────────────── */}
        {status === "camera" && (
          <motion.div
            key="camera"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0"
          >
            {/* Video feed — cameraKey forces fresh DOM element each open,
                fixing "black screen on re-open" in Capacitor WebView */}
            <video
              key={cameraKey}
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className="absolute inset-0 w-full h-full object-cover"
            />

            {/* Header — safe-area-inset-top keeps the close button visible below the notch/status bar */}
            <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent" style={{ paddingTop: 'max(16px, env(safe-area-inset-top, 16px))', paddingLeft: 16, paddingRight: 16, paddingBottom: 16 }}>
              <div className="flex items-center gap-2 text-white">
                <Camera className="w-5 h-5" />
                <span className="font-medium">{t('scanner.positionFoodFrame')}</span>
              </div>
              <button
                onClick={onClose}
                className="w-10 h-10 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>

            {/* Center targeting guide */}
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <div className="w-72 h-72 border-2 border-white/40 rounded-3xl relative">
                <div className="absolute -top-1 -left-1 w-8 h-8 border-t-3 border-l-3 border-emerald-400 rounded-tl-xl" />
                <div className="absolute -top-1 -right-1 w-8 h-8 border-t-3 border-r-3 border-emerald-400 rounded-tr-xl" />
                <div className="absolute -bottom-1 -left-1 w-8 h-8 border-b-3 border-l-3 border-emerald-400 rounded-bl-xl" />
                <div className="absolute -bottom-1 -right-1 w-8 h-8 border-b-3 border-r-3 border-emerald-400 rounded-br-xl" />
                <motion.div
                  className="absolute inset-0 border-2 border-emerald-400/50 rounded-3xl"
                  animate={{ scale: [1, 1.02, 1], opacity: [0.5, 0.8, 0.5] }}
                  transition={{ duration: 2, repeat: Infinity }}
                />
              </div>
            </div>

            {/* Bottom controls — uses safe-area-inset-bottom to stay above the
                system navigation bar on Android/iOS devices. Tab bar is hidden during scanning. */}
            <div
              className="absolute left-0 right-0 z-10 flex flex-col items-center pb-4"
              style={{ bottom: 'calc(80px + env(safe-area-inset-bottom, 0px))' }}
            >
              <button
                onClick={capturePhoto}
                className="w-[72px] h-[72px] rounded-full bg-white flex items-center justify-center shadow-lg shadow-black/40 active:scale-95 transition-transform"
                aria-label="Capture food photo"
              >
                <div className="w-14 h-14 rounded-full border-4 border-emerald-500 flex items-center justify-center">
                  <Camera className="w-6 h-6 text-emerald-500" />
                </div>
              </button>
              <p className="text-white/80 text-center text-sm mt-3 font-medium">
                {t('scanner.tapToCapture')}
              </p>
            </div>
          </motion.div>
        )}

        {/* ─────────────────────────────────────────────────────────
            ANALYZING STATE
            ───────────────────────────────────────────────────────── */}
        {status === "analyzing" && capturedImage && (
          <motion.div
            key="analyzing"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex flex-col"
          >
            {/* Captured image (dimmed) */}
            <div 
              className="absolute inset-0 bg-cover bg-center opacity-50"
              style={{ backgroundImage: `url(${capturedImage})` }}
            />

            {/* Header — safe-area-inset-top */}
            <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent" style={{ paddingTop: 'max(16px, env(safe-area-inset-top, 16px))', paddingLeft: 16, paddingRight: 16, paddingBottom: 16 }}>
              <div className="flex items-center gap-2 text-white">
                <Sparkles className="w-5 h-5" />
                <span className="font-medium">{t('scanner.analyzing')}</span>
              </div>
            </div>

            {/* Center loading */}
            <div className="flex-1 flex flex-col items-center justify-center p-6">
              <motion.div
                animate={{ rotate: 360 }}
                transition={{ duration: 2, repeat: Infinity, ease: "linear" }}
                className="w-16 h-16 rounded-full border-4 border-white/20 border-t-emerald-500 mb-4"
              />
              <p className="text-white text-lg font-medium">{t('scanner.detectingFood')}</p>
              <p className="text-white/60 text-sm mt-1">{t('scanner.fewSeconds')}</p>
            </div>
          </motion.div>
        )}

        {/* ─────────────────────────────────────────────────────────
            RESULT STATE - Show analyzed food with meal selection
            ───────────────────────────────────────────────────────── */}
        {status === "result" && displayFood && capturedImage && (
          <motion.div
            key="result"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex flex-col bg-background"
          >
            {/* Header — safe-area-inset-top for notch devices */}
            <div className="p-4 flex items-center justify-between border-b border-border" style={{ paddingTop: 'max(16px, env(safe-area-inset-top, 16px))' }}>
              <div className="flex items-center gap-2">
                <Check className="w-5 h-5 text-emerald-500" />
                <span className="font-medium">{t('scanner.foodDetected')}</span>
              </div>
              <button
                onClick={onClose}
                className="w-10 h-10 rounded-full bg-muted flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Scrollable content — overscroll-contain prevents parent scroll on mobile */}
            <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
              {/* Food image and info */}
              <div className="p-4">
                {/* Food image — h-32 (128px) saves vertical space on small screens */}
                <div 
                  className="w-full h-32 rounded-2xl bg-cover bg-center mb-4 relative"
                  style={{ backgroundImage: `url(${capturedImage})` }}
                >
                  <div className="absolute inset-0 bg-gradient-to-t from-black/60 to-transparent rounded-2xl" />
                  <div className="absolute bottom-4 left-4 right-4 pr-20">
                    <h3 className="text-white text-xl font-bold leading-tight">{displayFood.name}</h3>
                    <p className="text-white/80 text-sm">{displayFood.description}</p>
                  </div>
                  {/* Confidence badge — z-10 ensures it stays above the name on narrow screens */}
                  <div className="absolute top-3 right-3 px-3 py-1 rounded-full bg-black/50 backdrop-blur-sm z-10 max-w-[50%]">
                    <span className={cn(
                      "text-sm font-medium truncate inline-block max-w-full",
                      displayFood.confidence >= 0.8 ? "text-emerald-400" :
                      displayFood.confidence >= 0.5 ? "text-amber-400" : "text-rose-400"
                    )}>
                      {`${Math.round(displayFood.confidence * 100)}% ${t('scanner.confidence')}`}
                    </span>
                  </div>
                </div>

                {/* Macros */}
                <div className="grid grid-cols-4 gap-3 mb-3">
                  <div className="p-3 rounded-xl bg-muted/50 text-center">
                    <Flame className="w-5 h-5 mx-auto mb-1 text-rose-500" />
                    <div className="text-lg font-bold">{displayFood.calories}</div>
                    <div className="text-xs text-muted-foreground">{t('foods.kcal')}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-muted/50 text-center">
                    <Droplet className="w-5 h-5 mx-auto mb-1 text-rose-400" />
                    <div className="text-lg font-bold">{displayFood.protein}g</div>
                    <div className="text-xs text-muted-foreground">{t('foods.protein')}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-muted/50 text-center">
                    <Zap className="w-5 h-5 mx-auto mb-1 text-blue-400" />
                    <div className="text-lg font-bold">{displayFood.carbs}g</div>
                    <div className="text-xs text-muted-foreground">{t('foods.carbs')}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-muted/50 text-center">
                    <Droplet className="w-5 h-5 mx-auto mb-1 text-amber-400" />
                    <div className="text-lg font-bold">{displayFood.fat}g</div>
                    <div className="text-xs text-muted-foreground">{t('foods.fat')}</div>
                  </div>
                </div>

                {/* Additional Nutrients */}
                <div className="grid grid-cols-3 gap-3 mb-6">
                  <div className="p-3 rounded-xl bg-muted/50 text-center">
                    <Leaf className="w-5 h-5 mx-auto mb-1 text-emerald-500" />
                    <div className="text-lg font-bold">{displayFood.fiber ?? 0}g</div>
                    <div className="text-xs text-muted-foreground">{t('foods.fiber')}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-muted/50 text-center">
                    <Candy className="w-5 h-5 mx-auto mb-1 text-pink-400" />
                    <div className="text-lg font-bold">{displayFood.sugar ?? 0}g</div>
                    <div className="text-xs text-muted-foreground">{t('foods.sugar')}</div>
                  </div>
                  <div className="p-3 rounded-xl bg-muted/50 text-center">
                    <Waves className="w-5 h-5 mx-auto mb-1 text-slate-400" />
                    <div className="text-lg font-bold">{displayFood.sodium ?? 0}mg</div>
                    <div className="text-xs text-muted-foreground">{t('foods.sodium')}</div>
                  </div>
                </div>

                {/* Serving info - editable */}
                <div className="p-3 rounded-xl bg-muted/30 mb-6">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-sm text-muted-foreground shrink-0">{t('scanner.servingSize')}</span>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="decimal"
                        value={isEditingServing ? servingEditText : (customServing ?? analyzedFood!.servingSize)}
                        onChange={(e) => {
                          setServingEditText(e.target.value);
                          const val = parseFloat(e.target.value);
                          if (!isNaN(val) && val > 0) {
                            setCustomServing(val);
                          }
                        }}
                        onFocus={(e) => {
                          const current = customServing ?? analyzedFood!.servingSize;
                          setServingEditText(String(current));
                          setIsEditingServing(true);
                          setTimeout(() => e.target.select(), 0);
                        }}
                        onBlur={() => {
                          const val = parseFloat(servingEditText);
                          if (isNaN(val) || val <= 0) {
                            setCustomServing(null);
                          }
                          setIsEditingServing(false);
                        }}
                        className="w-20 text-right bg-background border border-border rounded-lg px-2 py-1 text-sm font-medium outline-none focus:ring-2 focus:ring-emerald-500/50"
                      />
                      <span className="text-sm font-medium text-muted-foreground">{analyzedFood!.servingUnit}</span>
                    </div>
                  </div>
                  {customServing !== null && customServing !== analyzedFood!.servingSize && (
                    <p className="text-xs text-emerald-500 mt-2">{`${t('scanner.macrosAdjusted')} ${customServing}${analyzedFood!.servingUnit}`}</p>
                  )}
                </div>

                {/* Detected items — editable amounts in grams */}
                {analyzedFood!.detectedItems.length > 0 && (
                  <div className="mb-6">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-sm text-muted-foreground">{t('scanner.detectedItems')}</p>
                      <button
                        type="button"
                        onClick={() => {
                          // Reset to the AI-estimated per-item gram weights
                          setItemAmounts(analyzedFood!.detectedItems.map(item => Math.round(item.grams) || 0));
                        }}
                        className="text-xs text-emerald-500 hover:text-emerald-600 font-medium"
                      >
                        {t('scanner.resetItems')}
                      </button>
                    </div>
                    <div className="space-y-2">
                      {analyzedFood!.detectedItems.map((item, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-2 p-2 rounded-lg bg-muted/50"
                        >
                          <span className="flex-1 text-sm font-medium truncate">{item.name}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => setItemAmounts(prev => prev.map((a, i) => i === idx ? Math.max(0, Math.round((a - 10))) : a))}
                              className="w-7 h-7 rounded-md bg-background flex items-center justify-center text-sm font-bold hover:bg-muted active:scale-95 transition-transform"
                              aria-label="decrease grams"
                            >
                              −
                            </button>
                            <div className="flex items-center bg-background border border-border rounded-md overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500/50">
                              <input
                                type="text"
                                inputMode="numeric"
                                value={itemAmounts[idx] ?? 0}
                                onChange={(e) => {
                                  // Strip non-digits, allow empty string while typing
                                  const cleaned = e.target.value.replace(/[^0-9]/g, '');
                                  const val = cleaned === '' ? 0 : parseInt(cleaned, 10);
                                  setItemAmounts(prev => {
                                    const next = [...prev];
                                    while (next.length <= idx) next.push(0);
                                    next[idx] = val;
                                    return next;
                                  });
                                }}
                                onFocus={(e) => {
                                  // Select all text on focus so user can immediately type a new value
                                  setTimeout(() => e.target.select(), 0);
                                }}
                                className="w-16 text-center py-1 text-sm font-medium outline-none bg-transparent"
                                aria-label={t('scanner.amount')}
                              />
                              <span className="px-2 py-1 text-xs text-muted-foreground border-l border-border">g</span>
                            </div>
                            <button
                              type="button"
                              onClick={() => setItemAmounts(prev => prev.map((a, i) => i === idx ? Math.round(a + 10) : a))}
                              className="w-7 h-7 rounded-md bg-background flex items-center justify-center text-sm font-bold hover:bg-muted active:scale-95 transition-transform"
                              aria-label="increase grams"
                            >
                              +
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                    <p className="text-xs text-muted-foreground mt-2">{t('scanner.itemMacrosRecalc')}</p>
                  </div>
                )}

                {/* Low-confidence / unidentified warning — block adding */}
                {isBlockedFood && (
                  <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 mb-4">
                    <div className="flex items-center gap-2 text-rose-600 dark:text-rose-400">
                      <AlertCircle className="w-4 h-4" />
                      <span className="text-sm font-medium">{t('scanner.lowConfidence')}</span>
                    </div>
                    <p className="text-xs text-rose-500/80 mt-1">
                      {t('scanner.lowConfidenceDesc')}
                    </p>
                  </div>
                )}

                {/* Meal selection */}
                <div className="mb-4">
                  <p className="text-sm font-medium mb-3">{t('scanner.addToWhichMeal')}</p>
                  <div className="grid grid-cols-5 gap-2">
                    {(Object.entries(MEAL_CONFIG) as [MealType, typeof MEAL_CONFIG.breakfast][]).map(([key, config]) => {
                      const Icon = config.icon;
                      const isSelected = selectedMeal === key;
                      
                      return (
                        <button
                          key={key}
                          onClick={() => setSelectedMeal(key)}
                          className={cn(
                            "p-2.5 rounded-xl border-2 transition-all",
                            isSelected 
                              ? `bg-gradient-to-br ${config.color} ${config.borderColor}`
                              : "bg-muted/30 border-transparent hover:bg-muted/50"
                          )}
                        >
                          <Icon className={cn("w-5 h-5 mx-auto mb-1", isSelected ? config.textColor : "text-muted-foreground")} />
                          <span className={cn("text-[11px] leading-tight", isSelected ? "font-medium" : "text-muted-foreground")}>
                            {mealLabel(key)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>

            {/* Bottom actions — safe-area-inset-bottom + tab bar clearance */}
            <div
              className="p-4 border-t border-border space-y-3 bg-background shrink-0"
              style={{ paddingBottom: 'max(32px, env(safe-area-inset-bottom, 32px))' }}
            >
              {error && <p role="alert" className="text-center text-sm text-red-500">{error}</p>}
              <Button
                onClick={handleAddToMeal}
                disabled={!selectedMeal || isAdding || isBlockedFood || displayFood.servingSize <= 0}
                className="w-full py-6 rounded-2xl bg-emerald-500 hover:bg-emerald-600 disabled:opacity-50"
              >
                {isAdding ? (
                  <>
                    <Loader2 className="w-5 h-5 mr-2 animate-spin" />
                    {t('scanner.addingToMeal')}
                  </>
                ) : (
                  <>
                    <Plus className="w-5 h-5 mr-2" />
                    {`${t('scanner.addToMealLabel')} ${selectedMeal ? mealLabel(selectedMeal) : t('foods.log.snack')}`}
                  </>
                )}
              </Button>
              
              <Button
                onClick={handleRetake}
                variant="outline"
                className="w-full py-4 rounded-2xl"
              >
                <RefreshCw className="w-5 h-5 mr-2" />
                {t('scanner.takeAnotherPhoto')}
              </Button>
            </div>
          </motion.div>
        )}

        {/* ─────────────────────────────────────────────────────────
            NOT FOOD STATE - Image does not contain food
            ───────────────────────────────────────────────────────── */}
        {status === "not_food" && (
          <motion.div
            key="not_food"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex flex-col bg-background"
          >
            {/* Header */}
            <div className="p-4 flex items-center justify-between border-b border-border" style={{ paddingTop: 'max(16px, env(safe-area-inset-top, 16px))' }}>
              <div className="flex items-center gap-2">
                <AlertCircle className="w-5 h-5 text-amber-500" />
                <span className="font-medium">{t('scanner.noFoodDetected')}</span>
              </div>
              <button
                onClick={onClose}
                className="w-10 h-10 rounded-full bg-muted flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Center content */}
            <div className="flex-1 flex flex-col items-center justify-center p-6">
              {capturedImage && (
                <div 
                  className="w-48 h-48 rounded-2xl bg-cover bg-center mb-6 opacity-40 relative"
                  style={{ backgroundImage: `url(${capturedImage})` }}
                >
                  <div className="absolute inset-0 rounded-2xl border-2 border-dashed border-amber-500/50" />
                </div>
              )}
              <div className="w-16 h-16 rounded-full bg-amber-500/10 flex items-center justify-center mb-4">
                <AlertCircle className="w-8 h-8 text-amber-500" />
              </div>
              <h3 className="text-lg font-semibold mb-2">{t('scanner.noFoodDetected')}</h3>
              <p className="text-muted-foreground text-center max-w-xs mb-6">
                {t('scanner.noFoodDetectedDesc')}
              </p>

              <div className="flex flex-col gap-3 w-full max-w-xs">
                <Button onClick={handleRetake} variant="outline" className="w-full">
                  <RefreshCw className="w-4 h-4 mr-2" />
                  {t('scanner.takeAnotherPhoto')}
                </Button>
                <Button onClick={onClose} variant="ghost" className="w-full">
                  {t('common.cancel')}
                </Button>
              </div>
            </div>

            {/* Safe area + tab bar clearance */}
            <div className="shrink-0" style={{ height: 'calc(56px + env(safe-area-inset-bottom, 16px))' }} />
          </motion.div>
        )}

        {/* ─────────────────────────────────────────────────────────
            ERROR STATE
            ───────────────────────────────────────────────────────── */}
        {status === "error" && (
          <motion.div
            key="error"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex flex-col items-center justify-center p-6 bg-background"
          >
            <div className="w-20 h-20 rounded-full bg-rose-500/10 flex items-center justify-center mb-4">
              <AlertCircle className="w-10 h-10 text-rose-500" />
            </div>
            <h3 className="text-lg font-semibold mb-2">{t('scanner.somethingWrong')}</h3>
            <p className="text-muted-foreground text-center mb-6">{error}</p>
            
            <div className="flex flex-col gap-3 w-full max-w-xs">
              <Button onClick={handleRetake} variant="outline" className="w-full">
                <RefreshCw className="w-4 h-4 mr-2" />
                {t('common.retry')}
              </Button>
              <Button onClick={onClose} variant="ghost" className="w-full">
                {t('common.cancel')}
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Camera Permission Dialog — keeps asking until granted */}
      <PermissionRequiredDialog
        isOpen={cameraGuard.showDialog}
        permissionType="camera"
        status={cameraGuard.status}
        isChecking={cameraGuard.isChecking}
        onRetry={cameraGuard.request}
        onOpenSettings={cameraGuard.openSettings}
        onForceRetry={cameraGuard.forceRetry}
        isNative={cameraGuard.isNative}
        isStandalone={cameraGuard.isStandalone}
        isIOSDevice={cameraGuard.isIOSDevice}
        isAndroidDevice={cameraGuard.isAndroidDevice}
        onDismiss={cameraGuard.dismiss}
      />
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════════════
// Compact Button for Integration
// ═══════════════════════════════════════════════════════════════

export function FoodPhotoButton({
  onClick,
  className,
}: {
  onClick: () => void;
  className?: string;
}) {
  const { t } = useLocale();
  return (
    <button
      onClick={onClick}
      type="button"
      aria-label="Take food photo"
      className={cn(
        "w-full py-3 px-4 rounded-xl flex items-center justify-center gap-2 transition-colors",
        "bg-gradient-to-r from-emerald-500/10 to-teal-500/10 hover:from-emerald-500/20 hover:to-teal-500/20",
        "border border-emerald-500/30 text-emerald-600 dark:text-emerald-400",
        className
      )}
    >
      <Camera className="w-5 h-5" />
      <span className="font-medium">{t('scanner.scanWithCamera')}</span>
    </button>
  );
}

export default FoodPhotoScanner;
