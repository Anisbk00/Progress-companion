"use client";

/**
 * Workouts Page - Premium iOS-Grade Experience v2
 * 
 * A comprehensive workout tracking experience with:
 * - Live GPS tracking with big real-time map
 * - Route following mode
 * - Heart Rate monitor pairing (BLE)
 * - Photo attachments
 * - Background GPS optimization (Capacitor)
 * - Real-time metrics with haptic feedback
 * - Post-workout AI insights
 * 
 * @module components/fitness/workouts-page-v2
 */

import { routeGeometry } from './live-map-motion';
import { streetStyle, StreetCredit } from './workout-basemap';
import { requestPhoneHeading } from './phone-heading';
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { usePermissionGuard } from "@/hooks/use-permission-guard";
import { PermissionRequiredDialog } from "@/components/shared/permission-required-dialog";
import { createPortal } from "react-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useLocale } from "@/lib/i18n/locale-context";
import { lockScroll, forceUnlockScroll } from "@/lib/scroll-lock";
import {
  Play, Pause, Square, MapPin, Timer, Flame, Activity,
  TrendingUp, ChevronRight, Award, Heart, Zap, Mountain,
  CheckCircle, Flag, Navigation, Share2, Download, Camera,
  FileText, X, Loader2, WifiOff, Lock, Unlock, Trophy,
  Target, Coffee, Sunrise, Sunset, Moon, RefreshCw,
  Bluetooth, BluetoothOff, Battery, Image as ImageIcon, Trash2, Plus,
  BluetoothSearching, AlertCircle, Calendar, Clock, Ruler, Check, Gauge,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { apiFetch } from '@/lib/mobile-api';
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { Tooltip, TooltipContent, TooltipTrigger, TooltipProvider } from "@/components/ui/tooltip";
import { useApp } from "@/contexts/app-context";
import { useSupabaseAuth } from "@/lib/supabase/auth-context";
import { useGPSTracking } from "@/hooks/use-gps-tracking";
import { usePhotoCapture, WorkoutPhoto } from "@/hooks/use-photo-capture";
import { useHeartRateMonitor } from "@/hooks/use-heart-rate-monitor";
import { useBackgroundGPS } from "@/hooks/use-background-gps";
import {
  formatDuration, formatDistance, formatPace, formatSpeed,
  MetricsSnapshot, GPSPoint, TrackingSession, generateGPX,
} from "@/lib/gps-tracking";
import dynamic from "next/dynamic";

// Dynamic import for LiveTrackingMap — defers maplibre-gl (~800KB) until needed
const LiveTrackingMap = dynamic(
  () => import("@/components/fitness/live-tracking-map").then(mod => mod.LiveTrackingMap),
  {
    ssr: false,
    loading: () => (
      <div className="w-full h-[300px] bg-muted/20 rounded-2xl flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
      </div>
    ),
  }
);

// Type-only import for GeoPoint — zero runtime cost
import type { GeoPoint } from "@/components/fitness/live-tracking-map";
import { ProvenanceTag } from "@/components/fitness/provenance-tag";
import type { TranslationKey } from "@/lib/i18n/translations";

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

export interface Workout {
  id: string;
  activityType: string;
  workoutType: string;
  name: string | null;
  startedAt: string;
  completedAt: string | null;
  durationMinutes: number | null;
  activeDuration: number | null; // in seconds
  distanceMeters: number | null;
  routeData: string | null;
  elevationGain: number | null;
  elevationLoss?: number | null;
  avgPace: number | null;
  maxPace?: number | null;
  avgSpeed?: number | null;
  maxSpeed?: number | null;
  avgHeartRate: number | null;
  maxHeartRate: number | null;
  caloriesBurned: number | null;
  trainingLoad?: number | null;
  isPR: boolean;
  prType: string | null;
  notes: string | null;
  rating: number | null;
  photoUrls?: string[] | null;
  splits?: any;
  weatherData?: any;
  deviceSource?: string | null;
}

interface ActivityType {
  id: string;
  name: string;
  icon: React.ReactNode;
  met: number;
  color: string;
}

// ═══════════════════════════════════════════════════════════════
// CONSTANTS
// ═══════════════════════════════════════════════════════════════

const ACTIVITY_TYPES: ActivityType[] = [
  { id: "run", name: "Run", icon: <Activity className="w-5 h-5" />, met: 9.8, color: "#10b981" },
  { id: "cycle", name: "Ride", icon: <Navigation className="w-5 h-5" />, met: 7.5, color: "#3b82f6" },
  { id: "walk", name: "Walk", icon: <MapPin className="w-5 h-5" />, met: 3.5, color: "#22c55e" },
  { id: "hike", name: "Hike", icon: <Mountain className="w-5 h-5" />, met: 6.0, color: "#f59e0b" },
  { id: "swim", name: "Swim", icon: <Zap className="w-5 h-5" />, met: 8.0, color: "#06b6d4" },
  { id: "other", name: "Other", icon: <Target className="w-5 h-5" />, met: 5.0, color: "#6b7280" },
];

// Helper to get translated activity name
function getActivityNameById(id: string, t: (key: TranslationKey) => string): string {
  switch (id) {
    case 'run': return t('workouts.activity.run');
    case 'cycle': return t('workouts.activity.cycle');
    case 'walk': return t('workouts.activity.walk');
    case 'hike': return t('workouts.activity.hike');
    case 'swim': return t('workouts.activity.swim');
    case 'other': return t('workouts.activity.other');
    default: return id;
  }
}

// Maximum number of photos allowed per workout
const MAX_PHOTOS = 4;

// Helper function to get Tailwind background color class for activity
const getActivityBgClass = (activityId: string) => {
  switch (activityId) {
    case "run": return "bg-emerald-500";
    case "cycle": return "bg-blue-500";
    case "walk": return "bg-green-500";
    case "hike": return "bg-amber-500";
    case "swim": return "bg-cyan-500";
    case "other": return "bg-gray-500";
    default: return "bg-gray-500";
  }
};

// ═══════════════════════════════════════════════════════════════
// WORKOUT DETAIL SHEET
// ═══════════════════════════════════════════════════════════════

function WorkoutDetailSheet({
  workout,
  onClose,
}: {
  workout: Workout | null;
  onClose: () => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const { t, bcp47 } = useLocale();
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  
  // Lock body scroll when sheet is open
  useEffect(() => {
    if (!workout) return;
    
    const unlock = lockScroll();
    return () => unlock();
  }, [workout]);
  
  const activity = workout ? ACTIVITY_TYPES.find(a => a.id === workout.activityType) : null;
  
  // Parse route data for map
  const routePoints = useMemo((): GeoPoint[] => {
    if (!workout?.routeData) return [];
    try {
      // Handle if routeData is already an object or a string
      const parsed = typeof workout.routeData === 'string' 
        ? JSON.parse(workout.routeData) 
        : workout.routeData;
      
      // Handle different route data formats
      if (Array.isArray(parsed)) {
        return parsed.map((p: any) => ({
          lat: p.lat ?? p.latitude,
          lon: p.lon ?? p.lng ?? p.longitude,
          elevation: p.altitude || p.elevation,
          segmentStart: p.segmentStart,
          timestamp: p.timestamp,
          heartRate: p.heartRate,
        }));
      }
      if (parsed.points) {
        return parsed.points.map((p: any) => ({
          lat: p.lat ?? p.latitude,
          lon: p.lon ?? p.lng ?? p.longitude,
          elevation: p.altitude || p.elevation,
          segmentStart: p.segmentStart,
          timestamp: p.timestamp,
        }));
      }
      if (parsed.coordinates) {
        return parsed.coordinates.map((p: any) => ({
          lat: p.lat || p[1],
          lon: p.lon || p[0],
        }));
      }
      return [];
    } catch {
      return [];
    }
     
  }, [workout]);
  
  // Format date
  const formatDate = (dateStr: string | null | undefined) => {
    if (!dateStr) return t('workouts.unknownDate');
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return t('workouts.invalidDate');
    return date.toLocaleDateString(bcp47, {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
    });
  };
  
  const formatTime = (dateStr: string | null | undefined) => {
    if (!dateStr) return '--:--';
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return '--:--';
    return date.toLocaleTimeString(bcp47, {
      hour: '2-digit',
      minute: '2-digit',
    });
  };

  // Use activeDuration (seconds) when available, otherwise convert durationMinutes (minutes)
  const getDurationSeconds = () => {
    if (!workout) return 0;
    if (workout.activeDuration != null && workout.activeDuration > 0) return workout.activeDuration;
    if (workout.durationMinutes != null && workout.durationMinutes > 0) return workout.durationMinutes * 60;
    return 0;
  };

  const formatDurationDetail = (seconds: number) => {
    if (seconds <= 0) return '0:00';
    const hrs = Math.floor(seconds / 3600);
    const mins = Math.floor((seconds % 3600) / 60);
    const secs = Math.round(seconds % 60);
    if (hrs > 0) {
      return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatDistance = (meters: number | null) => {
    if (meters == null || meters <= 0) return '--';
    const km = meters / 1000;
    if (km < 1) return `${Math.round(meters)} m`;
    return `${km.toFixed(2)} km`;
  };

  const formatPace = (pace: number | null) => {
    if (pace == null || pace <= 0) return '--:--';
    const mins = Math.floor(pace);
    const secs = Math.round((pace - mins) * 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  if (!workout) return null;

  return (
    <>
    <AnimatePresence>
      {workout && (
        <>
          {/* Backdrop */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50"
          />
          
          {/* Sheet */}
          <motion.div
            initial={{ y: "100%" }}
            animate={{ y: 0 }}
            exit={{ y: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="fixed bottom-0 left-0 right-0 z-50 bg-background rounded-t-3xl shadow-2xl"
            style={{ 
              top: '5vh',
              maxHeight: '95vh',
              display: 'flex',
              flexDirection: 'column'
            }}
          >
            {/* Handle */}
            <div className="shrink-0 pt-3 pb-2">
              <div className="flex justify-center">
                <div className="w-10 h-1 bg-muted rounded-full" />
              </div>
            </div>
            
            {/* Header */}
            <div className="px-5 pb-4 border-b border-border/50 shrink-0">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div 
                    className={cn(
                      "w-12 h-12 rounded-xl flex items-center justify-center text-white shadow-lg",
                      activity ? getActivityBgClass(activity.id) : "bg-gray-500"
                    )}
                  >
                    {activity?.icon || <Activity className="w-5 h-5" />}
                  </div>
                  <div>
                    <h2 className="text-lg font-bold">
                      {workout.name || getActivityNameById(workout.activityType, t) || t('workouts.workoutFallback')}
                    </h2>
                    <p className="text-sm text-muted-foreground">
                      {formatDate(workout.startedAt)}
                    </p>
                  </div>
                </div>
                <button
                  onClick={onClose}
                  className="w-10 h-10 rounded-full bg-muted/50 flex items-center justify-center hover:bg-muted transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              
              {/* PR Badge */}
              {workout.isPR && (
                <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20">
                  <Trophy className="w-5 h-5 text-amber-500" />
                  <span className="text-sm font-medium text-amber-600 dark:text-amber-400">
                    {t('workouts.personalRecord')} {workout.prType ? `• ${workout.prType}` : ''}
                  </span>
                </div>
              )}
            </div>
            
            {/* Scrollable content area */}
            <div className="flex-1 overflow-y-auto overscroll-contain" style={{ WebkitOverflowScrolling: 'touch' }}>
            {/* Route Map */}
            {routePoints.length > 0 && (
              <div className="px-5 pt-4">
                <h3 className="text-sm font-medium text-muted-foreground mb-2 flex items-center gap-2">
                  <MapPin className="w-4 h-4" />
                  {t('workouts.route')}
                </h3>
                <div className="rounded-2xl overflow-hidden border border-border/30">
                  <WorkoutRouteMap routePoints={routePoints} />
                </div>
              </div>
            )}
            
            {/* Time Info */}
            <div className="px-5 pt-4">
              <div className="flex items-center gap-4 text-sm text-muted-foreground">
                <div className="flex items-center gap-1">
                  <Calendar className="w-4 h-4" />
                  <span>{formatDate(workout.startedAt)}</span>
                </div>
                <div className="flex items-center gap-1">
                  <Clock className="w-4 h-4" />
                  <span>{formatTime(workout.startedAt)}</span>
                </div>
              </div>
            </div>
            
            {/* Stats Grid */}
            <div className="px-5 pt-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
              <Card className="bg-card/50 border-border/30">
                <CardContent className="pt-4 pb-3">
                  <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                    <Timer className="w-3 h-3" /> {t('workouts.duration')}
                  </p>
                  <p className="text-2xl font-bold">{formatDurationDetail(getDurationSeconds())}</p>
                </CardContent>
              </Card>
              <Card className="bg-card/50 border-border/30">
                <CardContent className="pt-4 pb-3">
                  <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                    <Ruler className="w-3 h-3" /> {t('workouts.distance')}
                  </p>
                  <p className="text-2xl font-bold">{formatDistance(workout.distanceMeters)}</p>
                </CardContent>
              </Card>
              <Card className="bg-card/50 border-border/30">
                <CardContent className="pt-4 pb-3">
                  <p className="text-xs text-muted-foreground mb-1 flex items-center gap-1">
                    <Flame className="w-3 h-3 text-orange-500" /> {t('workouts.calories')}
                  </p>
                  <p className="text-2xl font-bold text-orange-500">{workout.caloriesBurned ? Math.round(workout.caloriesBurned) : '--'}<span className="text-xs text-muted-foreground ml-1">{t('workouts.kcal')}</span></p>
                </CardContent>
              </Card>
            </div>
            
            {/* Additional Stats - only show if there's any content */}
            {(workout.avgHeartRate || workout.maxHeartRate || workout.elevationGain || workout.elevationLoss || workout.avgPace || workout.maxPace || workout.avgSpeed || workout.maxSpeed || workout.trainingLoad || workout.deviceSource) && (
              <div className="px-5 pt-4">
                <Card className="bg-card/50 border-border/30">
                  <CardContent className="py-4 space-y-3">
                    {workout.avgHeartRate && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground flex items-center gap-2">
                          <Heart className="w-4 h-4 text-red-500" /> {t('workouts.avg') + ' ' + t('workouts.heartRate')}
                        </span>
                        <span className="font-medium">{Math.round(workout.avgHeartRate)} {t('workouts.bpm').toLowerCase()}</span>
                      </div>
                    )}
                    {workout.maxHeartRate && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{t('workouts.max') + ' ' + t('workouts.heartRate')}</span>
                        <span className="font-medium">{workout.maxHeartRate} {t('workouts.bpm').toLowerCase()}</span>
                      </div>
                    )}
                    {workout.avgPace && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{t('workouts.avgPace')}</span>
                        <span className="font-medium">{formatPace(workout.avgPace)} /{t('workouts.km')}</span>
                      </div>
                    )}
                    {workout.maxPace && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{t('workouts.bestPace')}</span>
                        <span className="font-medium">{formatPace(workout.maxPace)} /{t('workouts.km')}</span>
                      </div>
                    )}
                    {workout.avgSpeed && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{t('workouts.avgSpeed')}</span>
                        <span className="font-medium">{(workout.avgSpeed * 3.6).toFixed(1)} km/h</span>
                      </div>
                    )}
                    {workout.maxSpeed && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{t('workouts.maxSpeed')}</span>
                        <span className="font-medium">{(workout.maxSpeed * 3.6).toFixed(1)} km/h</span>
                      </div>
                    )}
                    {workout.elevationGain && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground flex items-center gap-2">
                          <Mountain className="w-4 h-4" /> {t('workouts.elevationGain')}
                        </span>
                        <span className="font-medium">{Math.round(workout.elevationGain)} m</span>
                      </div>
                    )}
                    {workout.elevationLoss && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground flex items-center gap-2">
                          <Mountain className="w-4 h-4 rotate-180" /> {t('workouts.elevationLoss')}
                        </span>
                        <span className="font-medium">{Math.round(workout.elevationLoss)} m</span>
                      </div>
                    )}
                    {workout.trainingLoad && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{t('workouts.trainingLoad')}</span>
                        <span className="font-medium">{workout.trainingLoad}</span>
                      </div>
                    )}
                    {workout.deviceSource && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">{t('workouts.device')}</span>
                        <span className="font-medium">{workout.deviceSource}</span>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
            
            {/* Photos */}
            {(() => {
              // Parse photo URLs - handle various formats
              let photos: string[] = [];
              if (workout.photoUrls) {
                if (Array.isArray(workout.photoUrls)) {
                  photos = workout.photoUrls;
                } else if (typeof workout.photoUrls === 'string') {
                  try {
                    photos = JSON.parse(workout.photoUrls);
                  } catch { /* ignore */ }
                }
              }
              return photos.length > 0 ? (
                <div className="px-5 pt-4">
                  <h3 className="text-sm font-medium text-muted-foreground mb-2 flex items-center gap-2">
                    <ImageIcon className="w-4 h-4" />
                    {t('workouts.photos')} ({photos.length})
                  </h3>
                  <div className="grid grid-cols-3 gap-2">
                    {photos.map((url, i) => (
                      <div key={i} className="aspect-square rounded-xl overflow-hidden bg-muted cursor-pointer" onClick={() => setLightboxUrl(url)}>
                        <img 
                          src={url} 
                          alt={t('workouts.photoAlt').replace('{n}', String(i + 1))}
                          className="w-full h-full object-cover"
                          onError={(e) => {
                            // Hide broken image
                            (e.target as HTMLImageElement).style.display = 'none';
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : null;
            })()}
            
            {/* Rating */}
            {workout.rating && (
              <div className="px-5 pt-4">
                <h3 className="text-sm font-medium text-muted-foreground mb-2">{t('workouts.rating')}</h3>
                <div className="flex items-center justify-center gap-1 py-2">
                  {[1, 2, 3, 4, 5].map((r) => (
                    <span
                      key={r}
                      className={cn(
                        "text-2xl",
                        r <= workout.rating! ? "" : "opacity-30"
                      )}
                    >
                      {r <= workout.rating! ? "⭐" : "☆"}
                    </span>
                  ))}
                </div>
              </div>
            )}
            
            {/* Notes */}
            {workout.notes && (
              <div className="px-5 pt-4">
                <h3 className="text-sm font-medium text-muted-foreground mb-2 flex items-center gap-2">
                  <FileText className="w-4 h-4" />
                  {t('workouts.notes')}
                </h3>
                <Card className="bg-card/50 border-border/30">
                  <CardContent className="py-3">
                    <p className="text-sm">{workout.notes}</p>
                  </CardContent>
                </Card>
              </div>
            )}
            
            {/* Bottom padding for scroll - ensure notes are fully visible */}
            <div className="h-24" style={{ minHeight: 'calc(96px + env(safe-area-inset-bottom, 0px))' }} />
            
            </div>{/* end scrollable content area */}
          </motion.div>
        </>
      )}
    </AnimatePresence>

    {/* Photo Lightbox - fixed overlay, no portal needed */}
    <AnimatePresence>
      {lightboxUrl && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-[9999] bg-black/90 flex items-center justify-center"
          onClick={() => setLightboxUrl(null)}
        >
          <button
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 z-10 w-10 h-10 rounded-full bg-white/10 flex items-center justify-center text-white"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
          <motion.img
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.9, opacity: 0 }}
            transition={{ duration: 0.2 }}
            src={lightboxUrl}
            alt="Workout photo"
            className="max-w-[90vw] max-h-[85vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
        </motion.div>
      )}
    </AnimatePresence>
    </>
  );
}

// ═══════════════════════════════════════════════════════════════
// WORKOUT ROUTE MAP (for historical route display in bottom sheet)
// ═══════════════════════════════════════════════════════════════

function WorkoutRouteMap({ routePoints }: { routePoints: GeoPoint[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<any>(null);
  const isInitializedRef = useRef(false);

  useEffect(() => {
    if (!containerRef.current || routePoints.length === 0) return;

    let cancelled = false;

    // Dynamic import of maplibre-gl (~800KB) — only loaded when this component renders
    import("maplibre-gl").then((maplibregl) => {
      if (cancelled || !containerRef.current) return;

      // Small delay to let the bottom sheet animation settle so container has proper size
      const timer = setTimeout(() => {
        if (cancelled || !containerRef.current) return;

        // If already initialized, just update data and resize
        if (isInitializedRef.current && mapRef.current) {
          mapRef.current.resize();
          const coordinates = routePoints.map(p => [p.lon, p.lat] as [number, number]);
          const source = mapRef.current.getSource('route') as maplibregl.GeoJSONSource | undefined;
          if (source) {
            source.setData({
              type: 'Feature',
              properties: {},
              geometry: routeGeometry(routePoints),
            });
          }
          const segSource = mapRef.current.getSource('route-segments') as maplibregl.GeoJSONSource | undefined;
          if (segSource) {
          const features: GeoJSON.Feature[] = [];
          for (let i = 1; i < routePoints.length; i++) {
            const prev = routePoints[i - 1];
            const curr = routePoints[i];
            if (curr.segmentStart) continue;
            const speed = curr.speed ?? 5;
            let color = '#10b981';
            if (speed * 3.6 > 20) color = '#ef4444';
            else if (speed * 3.6 > 15) color = '#eab308';
            else if (speed * 3.6 > 10) color = '#84cc16';
            features.push({
              type: 'Feature',
              properties: { color },
              geometry: {
                type: 'LineString',
                coordinates: [[prev.lon, prev.lat], [curr.lon, curr.lat]],
              },
            });
          }
          segSource.setData({ type: 'FeatureCollection', features });
        }
        const bounds = new maplibregl.LngLatBounds();
        coordinates.forEach(c => bounds.extend(c));
        mapRef.current.fitBounds(bounds, { padding: 30, maxZoom: 16, duration: 0 });
        return;
      }

      isInitializedRef.current = true;

      const bounds = new maplibregl.LngLatBounds();
      const coordinates = routePoints.map(p => {
        bounds.extend([p.lon, p.lat]);
        return [p.lon, p.lat] as [number, number];
      });
      const center = bounds.getCenter().toArray();

      const map = new maplibregl.Map({
        container: containerRef.current,
        style: streetStyle(),
        center,
        zoom: 14,
        minZoom: 2,
        maxZoom: 18,
        attributionControl: false,
        trackResize: true,
        dragPan: false,
        scrollZoom: false,
        touchZoomRotate: false,
        doubleClickZoom: false,
      });

      let raster = false;
      map.on('error', event => {
        if (raster || map.getSource('route') || !('sourceId' in event && event.sourceId === 'streets')) return;
        raster = true;
        map.setStyle(streetStyle(true), { diff: false });
      });
      map.once('load', () => {
        map.addSource('route', {
          type: 'geojson',
          data: { type: 'Feature', properties: {}, geometry: routeGeometry(routePoints) },
        });

        // Route glow
        map.addLayer({
          id: 'route-glow',
          type: 'line',
          source: 'route',
          paint: { 'line-color': '#10b981', 'line-width': 8, 'line-blur': 4, 'line-opacity': 0.3 },
        });

        // Route line
        map.addLayer({
          id: 'route-line',
          type: 'line',
          source: 'route',
          paint: { 'line-color': '#10b981', 'line-width': 4, 'line-opacity': 0.9 },
        });

        // Speed-colored segments
        map.addSource('route-segments', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
        map.addLayer({
          id: 'route-segments-layer',
          type: 'line',
          source: 'route-segments',
          paint: { 'line-color': ['get', 'color'], 'line-width': 4 },
        });

        // Build segments
        const features: GeoJSON.Feature[] = [];
        for (let i = 1; i < routePoints.length; i++) {
          const prev = routePoints[i - 1];
          const curr = routePoints[i];
          if (curr.segmentStart) continue;
          const speed = curr.speed ?? 5;
          let color = '#10b981';
          if (speed * 3.6 > 20) color = '#ef4444';
          else if (speed * 3.6 > 15) color = '#eab308';
          else if (speed * 3.6 > 10) color = '#84cc16';
          features.push({
            type: 'Feature',
            properties: { color },
            geometry: { type: 'LineString', coordinates: [[prev.lon, prev.lat], [curr.lon, curr.lat]] },
          });
        }
        const segSource = map.getSource('route-segments') as maplibregl.GeoJSONSource | undefined;
        if (segSource) segSource.setData({ type: 'FeatureCollection', features });

        // Add start/end markers
        if (routePoints.length > 0) {
          const startEl = document.createElement('div');
          Object.assign(startEl.style, {
            width: '12px', height: '12px', borderRadius: '50%',
            background: '#10b981', border: '2px solid white',
            boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
          });
          new maplibregl.Marker({ element: startEl })
            .setLngLat([routePoints[0].lon, routePoints[0].lat])
            .addTo(map);

          const endEl = document.createElement('div');
          Object.assign(endEl.style, {
            width: '12px', height: '12px', borderRadius: '50%',
            background: '#ef4444', border: '2px solid white',
            boxShadow: '0 1px 4px rgba(0,0,0,0.3)',
          });
          const lastPt = routePoints[routePoints.length - 1];
          new maplibregl.Marker({ element: endEl })
            .setLngLat([lastPt.lon, lastPt.lat])
            .addTo(map);
        }

        map.fitBounds(bounds, { padding: 30, maxZoom: 16, duration: 0 });
      });

      mapRef.current = map;
      }, 300); // Wait for bottom sheet animation
    }); // end import("maplibre-gl").then()

    return () => {
      cancelled = true;
    };
  }, [routePoints]);

  // Cleanup map on unmount
  useEffect(() => {
    return () => {
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
      }
      isInitializedRef.current = false;
    };
  }, []);

  return (
    <div className="relative">
      <div ref={containerRef} style={{ height: 'clamp(160px, 40vw, 200px)', width: '100%', touchAction: 'pan-y' }} />
      <StreetCredit />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// CAMERA MODAL
// ═══════════════════════════════════════════════════════════════

function CameraModal({
  isOpen,
  onClose,
  onCapture,
}: {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (dataUrl: string) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { t } = useLocale();

  // Start camera when modal opens
  useEffect(() => {
    if (!isOpen) {
      // Stop camera when modal closes
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
      return;
    }

    const startCamera = async () => {
      setIsLoading(true);
      setError(null);

      // Stop any previous stream from the ref before starting a new one
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
      
      try {
        const mediaStream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode, width: { ideal: 1920 }, height: { ideal: 1080 } },
          audio: false,
        });
        
        streamRef.current = mediaStream;
        if (videoRef.current) {
          videoRef.current.srcObject = mediaStream;
        }
      } catch (err) {
        setError(t('workouts.cameraUnavailable'));
      } finally {
        setIsLoading(false);
      }
    };

    startCamera();

    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach(track => track.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen, facingMode]);

  const [flash, setFlash] = useState(false);
  const [captured, setCaptured] = useState(false);
  const [photoCount, setPhotoCount] = useState(0);
  const [showSaved, setShowSaved] = useState(false);

  const handleCapture = useCallback(() => {
    if (!videoRef.current || !streamRef.current || captured) return;

    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1920;
    canvas.height = video.videoHeight || 1080;
    
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Flash effect
    setFlash(true);
    setCaptured(true);

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.8);
    // Release the pixel buffer immediately to free ~8MB GPU memory
    canvas.width = 0;
    canvas.height = 0;
    
    setTimeout(() => {
      setFlash(false);
      onCapture(dataUrl);
      setPhotoCount(prev => prev + 1);
      // Show saved confirmation briefly
      setShowSaved(true);
      setTimeout(() => {
        setShowSaved(false);
        // Reset captured state so user can take another photo
        setCaptured(false);
      }, 400);
    }, 200);
  }, [onCapture, captured]);

  const toggleCamera = useCallback(() => {
    setFacingMode(prev => prev === 'user' ? 'environment' : 'user');
  }, []);

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="fixed inset-0 z-50 bg-black"
      >
        {/* Camera Preview */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className="w-full h-full object-cover"
        />

        {/* Camera Flash Effect */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: flash ? 1 : 0 }}
          transition={{ duration: 0.15 }}
          className="absolute inset-0 bg-white z-30 pointer-events-none"
        />

        {/* Loading Overlay */}
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/50 z-20">
            <div className="text-center">
              <div className="w-12 h-12 border-4 border-white border-t-transparent rounded-full animate-spin mx-auto mb-4" />
              <p className="text-white">{t('workouts.startingCamera')}</p>
            </div>
          </div>
        )}

        {/* Error Overlay */}
        {error && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 z-20">
            <div className="text-center p-6">
              <AlertCircle className="w-12 h-12 text-red-500 mx-auto mb-4" />
              <p className="text-white mb-4">{error}</p>
              <Button onClick={onClose} variant="outline">{t('workouts.close')}</Button>
            </div>
          </div>
        )}

        {/* Top Controls */}
        <div className="absolute top-4 left-0 right-0 flex justify-between px-4 z-10" style={{ paddingTop: 'env(safe-area-inset-top, 0px)' }}>
          <button
            onClick={onClose}
            className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center"
          >
            <X className="w-6 h-6 text-white" />
          </button>
          
          <button
            onClick={toggleCamera}
            className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center"
          >
            <RefreshCw className="w-5 h-5 text-white" />
          </button>
        </div>

        {/* Bottom Controls - positioned higher for mobile */}
        <div className="absolute left-0 right-0 flex justify-center z-10" style={{ bottom: 'calc(100px + env(safe-area-inset-bottom, 0px))' }}>
          <button
            onClick={handleCapture}
            disabled={isLoading || !!error || captured}
            className="w-20 h-20 rounded-full bg-white flex items-center justify-center shadow-lg disabled:opacity-50 active:scale-90 transition-transform"
          >
            <div className="w-[68px] h-[68px] rounded-full border-[3px] border-gray-300" />
          </button>
        </div>

        {/* Photo Saved Indicator */}
        <AnimatePresence>
          {showSaved && (
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.8 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.9 }}
              className="absolute left-1/2 -translate-x-1/2 z-10"
              style={{ bottom: 'calc(200px + env(safe-area-inset-bottom, 0px))' }}
            >
              <div className="bg-black/60 backdrop-blur-md rounded-full px-4 py-2 flex items-center gap-2">
                <Check className="w-4 h-4 text-emerald-400" />
                <span className="text-white text-sm font-medium">{t('workouts.photoSaved').replace('{n}', String(photoCount)).replace('{plural}', photoCount !== 1 ? 's' : '')}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

      </motion.div>
    </AnimatePresence>
  );
}

// ═══════════════════════════════════════════════════════════════
// WORKOUT HISTORY SECTION
// ═══════════════════════════════════════════════════════════════

function WorkoutHistorySection() {
  const { t, bcp47 } = useLocale();
  const { workouts: contextWorkouts, workoutsLoading } = useApp();
  const [selectedWorkout, setSelectedWorkout] = useState<Workout | null>(null);
  const [isLoadingDetail, setIsLoadingDetail] = useState(false);

  // Map context WorkoutData to local Workout type (excludes routeData — lazy-loaded on detail open)
  const workouts: Workout[] = useMemo(() => 
    contextWorkouts.map(w => ({
      id: w.id,
      activityType: w.activityType ?? '',
      workoutType: w.workoutType ?? '',
      name: w.name ?? null,
      startedAt: w.startedAt ?? '',
      completedAt: w.completedAt ?? null,
      durationMinutes: w.durationMinutes ?? null,
      activeDuration: w.activeDuration ?? null,
      distanceMeters: w.distanceMeters ?? null,
      routeData: null, // Lazy-loaded when detail sheet opens
      elevationGain: null,
      elevationLoss: null,
      avgPace: w.avgPace ?? null,
      maxPace: null,
      avgSpeed: null,
      maxSpeed: null,
      avgHeartRate: w.avgHeartRate ?? null,
      maxHeartRate: w.maxHeartRate ?? null,
      caloriesBurned: w.caloriesBurned ?? null,
      trainingLoad: w.trainingLoad ?? null,
      isPR: w.isPR ?? false,
      prType: w.prType ?? null,
      notes: w.notes ?? null,
      rating: w.rating ?? null,
      photoUrls: w.photos ?? null,
      splits: w.splits ?? null,
      weatherData: null,
      deviceSource: w.deviceSource ?? null,
    })),
  [contextWorkouts]);

  // Lazy-load route_data only when a workout detail is opened
  const handleWorkoutSelect = useCallback(async (workout: Workout) => {
    setSelectedWorkout(workout);
    if (!workout.routeData || !workout.photoUrls) {
      setIsLoadingDetail(true);
      try {
        const response = await apiFetch(`/api/workouts?id=${workout.id}`);
        if (response.ok) {
          const data = await response.json();
          if (data.workout) {
            setSelectedWorkout(prev => prev ? {
              ...prev,
              routeData: data.workout.route_data ?? prev.routeData,
              photoUrls: data.workout.photo_urls ?? data.workout.photos ?? prev.photoUrls,
            } : prev);
          }
        }
      } catch {
        // Detail fetch failed — sheet shows without map/photos
      } finally {
        setIsLoadingDetail(false);
      }
    }
  }, []);

  if (workoutsLoading && contextWorkouts.length === 0) {
    return (
      <div>
        <div className="flex items-center justify-center py-10">
          <div className="w-8 h-8 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
        </div>
      </div>
    );
  }

  if (workouts.length === 0) {
    return (
      <div>
        <div className="py-10 text-center bg-muted/20 rounded-2xl border border-dashed border-border/30">
          <Activity className="w-10 h-10 mx-auto text-muted-foreground/20 mb-3" />
          <p className="text-sm text-muted-foreground/70">{t('workouts.noWorkouts')}</p>
          <p className="text-xs text-muted-foreground/50 mt-1">{t('workouts.startFirst')}</p>
        </div>
      </div>
    );
  }

  const formatDate = (dateStr: string) => {
    if (!dateStr) return t('workouts.unknownDate');
    
    const date = new Date(dateStr);
    
    // Check if date is valid
    if (isNaN(date.getTime())) {
      return t('workouts.invalidDate');
    }
    
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    const toLocalDateStr = (d: Date) => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
    const dateOnly = toLocalDateStr(date);
    const todayOnly = toLocalDateStr(today);
    const yesterdayOnly = toLocalDateStr(yesterday);

    if (dateOnly === todayOnly) return t('workouts.today');
    if (dateOnly === yesterdayOnly) return t('workouts.yesterday');

    return date.toLocaleDateString(bcp47, {
      weekday: 'short',
      month: 'short',
      day: 'numeric'
    });
  };

  // Relative time formatter (e.g., "2h ago", "5m ago")
  const formatRelativeTime = (dateStr: string) => {
    if (!dateStr) return '';
    const date = new Date(dateStr);
    if (isNaN(date.getTime())) return '';
    
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMins / 60);
    const diffDays = Math.floor(diffHours / 24);

    if (diffMins < 1) return t('workouts.justNow');
    if (diffMins < 60) return t('workouts.minutesAgo').replace('{n}', String(diffMins));
    if (diffHours < 24) return t('workouts.hoursAgo').replace('{n}', String(diffHours));
    if (diffDays === 1) return t('workouts.yesterday');
    if (diffDays < 7) return t('workouts.daysAgo').replace('{n}', String(diffDays));
    return formatDate(dateStr);
  };

  const formatWorkoutDuration = (workout: Workout) => {
    // Use activeDuration (in seconds) if available, otherwise convert durationMinutes
    const totalSeconds = workout.activeDuration ?? (workout.durationMinutes ? workout.durationMinutes * 60 : 0);
    if (!totalSeconds) return '--:--';
    
    const hours = Math.floor(totalSeconds / 3600);
    const mins = Math.floor((totalSeconds % 3600) / 60);
    const secs = Math.round(totalSeconds % 60);
    
    if (hours > 0) {
      return `${hours}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const formatWorkoutDistance = (meters: number | null) => {
    if (!meters) return null;
    const km = meters / 1000;
    return `${km.toFixed(2)} km`;
  };

  return (
    <div className="space-y-2.5">
      {workouts.map((workout, index) => {
        const activity = ACTIVITY_TYPES.find(a => a.id === workout.activityType) || ACTIVITY_TYPES[5];
        
        return (
          <motion.button
            key={workout.id}
            initial={{ opacity: 0, x: -12 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ delay: index * 0.04 }}
            onClick={() => handleWorkoutSelect(workout)}
            className="w-full group relative overflow-hidden rounded-2xl bg-card/70 border border-border/20 hover:border-border/40 transition-all text-left shadow-sm hover:shadow-md active:scale-[0.98]"
          >
            {/* Activity color accent - left edge */}
            <div
              className="absolute left-0 top-0 bottom-0 w-1 rounded-l-2xl"
              style={{ backgroundColor: activity.color }}
            />

            <div className="flex items-center gap-3.5 p-3.5 pl-5">
              {/* Activity Icon - Gradient background */}
              <div
                className="w-11 h-11 rounded-xl flex items-center justify-center text-white shrink-0"
                style={{
                  background: `linear-gradient(135deg, ${activity.color}, ${activity.color}bb)`,
                  boxShadow: `0 2px 8px ${activity.color}25`,
                }}
              >
                {activity.icon}
              </div>

              {/* Workout Info */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-sm truncate">{getActivityNameById(activity.id, t)}</span>
                  {workout.isPR && (
                    <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 border-amber-500/40 text-amber-500 bg-amber-500/10 shrink-0">
                      <Trophy className="w-2.5 h-2.5 mr-0.5" />{t('workouts.pr')}
                    </Badge>
                  )}
                </div>
                <span className="text-xs text-muted-foreground/70">{formatRelativeTime(workout.startedAt)}</span>
              </div>

              {/* Stats - compact pill layout */}
              <div className="flex flex-col items-end gap-1 shrink-0">
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 text-xs text-muted-foreground">
                    <Timer className="w-3 h-3" />
                    <span className="tabular-nums">{formatWorkoutDuration(workout)}</span>
                  </div>
                  {formatWorkoutDistance(workout.distanceMeters) && (
                    <div className="flex items-center gap-1 text-xs text-muted-foreground">
                      <MapPin className="w-3 h-3" />
                      <span className="tabular-nums">{formatWorkoutDistance(workout.distanceMeters)}</span>
                    </div>
                  )}
                </div>
                {workout.caloriesBurned && (
                  <span className="text-[11px] text-orange-500/80 flex items-center gap-0.5">
                    <Flame className="w-2.5 h-2.5" />
                    {Math.round(workout.caloriesBurned)} {t('workouts.kcal')}
                  </span>
                )}
              </div>

              {/* Chevron */}
              <ChevronRight className="w-4 h-4 text-muted-foreground/30 group-hover:text-muted-foreground/60 transition-colors shrink-0" />
            </div>
          </motion.button>
        );
      })}

      {/* Bottom padding for nav bar */}
      <div className="h-2" />

      {/* Workout Detail Sheet */}
      <WorkoutDetailSheet
        workout={selectedWorkout}
        onClose={() => setSelectedWorkout(null)}
      />
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// UTILITY FUNCTIONS
// ═══════════════════════════════════════════════════════════════

function getTimeOfDay(): "morning" | "afternoon" | "evening" | "night" {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

function getTimeIcon() {
  const time = getTimeOfDay();
  switch (time) {
    case "morning": return <Sunrise className="w-4 h-4" />;
    case "afternoon": return <Coffee className="w-4 h-4" />;
    case "evening": return <Sunset className="w-4 h-4" />;
    case "night": return <Moon className="w-4 h-4" />;
  }
}

function getGreeting(name: string, t: (key: TranslationKey) => string): string {
  const time = getTimeOfDay();
  const greetings = {
    morning: [t('workouts.greeting.morning1').replace('{name}', name), t('workouts.greeting.morning2').replace('{name}', name)],
    afternoon: [t('workouts.greeting.afternoon1').replace('{name}', name), t('workouts.greeting.afternoon2').replace('{name}', name)],
    evening: [t('workouts.greeting.evening1').replace('{name}', name), t('workouts.greeting.evening2').replace('{name}', name)],
    night: [t('workouts.greeting.night1').replace('{name}', name), t('workouts.greeting.night2').replace('{name}', name)],
  };
  return greetings[time][Math.floor(Math.random() * 2)];
}

// ═══════════════════════════════════════════════════════════════
// ACTIVITY SELECTOR
// ═══════════════════════════════════════════════════════════════

function ActivitySelector({
  selected,
  onSelect,
  disabled,
}: {
  selected: string;
  onSelect: (id: string) => void;
  disabled?: boolean;
}) {
  const prefersReducedMotion = useReducedMotion();

  return (
    <div className="grid grid-cols-3 gap-2.5">
      {ACTIVITY_TYPES.map((activity, index) => {
        const isSelected = selected === activity.id;
        return (
          <motion.button
            key={activity.id}
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ delay: index * 0.03 }}
            whileTap={disabled || prefersReducedMotion ? {} : { scale: 0.95 }}
            onClick={() => !disabled && onSelect(activity.id)}
            disabled={disabled}
            className={cn(
              "relative p-3 rounded-2xl transition-all flex flex-col items-center gap-2 border",
              isSelected
                ? "border-transparent shadow-md"
                : "border-border/20 bg-card/40 hover:bg-card/70",
              disabled && "opacity-50 cursor-not-allowed"
            )}
            style={isSelected ? {
              borderColor: `${activity.color}40`,
              backgroundColor: `${activity.color}10`,
              boxShadow: `0 4px 16px ${activity.color}18`,
            } : {}}
            aria-label={`Select ${activity.name}`}
          >
            <div
              className={cn(
                "w-10 h-10 rounded-xl flex items-center justify-center text-white transition-shadow",
                getActivityBgClass(activity.id),
                isSelected && "shadow-lg"
              )}
              style={isSelected ? {
                background: `linear-gradient(135deg, ${activity.color}, ${activity.color}cc)`,
                boxShadow: `0 4px 12px ${activity.color}35`,
              } : {}}
            >
              {activity.icon}
            </div>
            <span className={cn(
              "text-xs font-semibold transition-colors",
              isSelected ? "" : "text-muted-foreground"
            )}
            style={isSelected ? { color: activity.color } : {}}
            >
              {activity.name}
            </span>
            {/* Active indicator dot */}
            {isSelected && (
              <motion.div
                layoutId="activity-indicator"
                className="absolute -bottom-0.5 w-5 h-1 rounded-full"
                style={{ backgroundColor: activity.color }}
                transition={{ type: "spring", stiffness: 500, damping: 30 }}
              />
            )}
          </motion.button>
        );
      })}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// HEART RATE WIDGET
// ═══════════════════════════════════════════════════════════════

function HeartRateWidget({
  heartRate,
  isConnected,
  isConnecting,
  device,
  onConnect,
  onDisconnect,
  stats,
}: {
  heartRate: number | null;
  isConnected: boolean;
  isConnecting: boolean;
  device: { name: string } | null;
  onConnect: () => void;
  onDisconnect: () => void;
  stats: { min: number; max: number; average: number };
}) {
  const { t } = useLocale();
  
  const getZone = (hr: number) => {
    if (hr < 120) return { name: t('workouts.hrZone.recovery'), color: 'text-blue-400' };
    if (hr < 140) return { name: t('workouts.hrZone.endurance'), color: 'text-green-400' };
    if (hr < 160) return { name: t('workouts.hrZone.tempo'), color: 'text-yellow-400' };
    if (hr < 180) return { name: t('workouts.hrZone.threshold'), color: 'text-orange-400' };
    return { name: t('workouts.hrZone.vo2max'), color: 'text-red-400' };
  };

  if (!isConnected) {
    return (
      <motion.button
        whileTap={{ scale: 0.98 }}
        onClick={onConnect}
        disabled={isConnecting}
        className="w-full p-4 rounded-2xl bg-card/80 border border-border/30 flex items-center justify-between"
      >
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-muted flex items-center justify-center">
            {isConnecting ? (
              <BluetoothSearching className="w-5 h-5 text-blue-500 animate-pulse" />
            ) : (
              <BluetoothOff className="w-5 h-5 text-muted-foreground" />
            )}
          </div>
          <div className="text-left">
            <p className="text-sm font-medium">{t('workouts.hrMonitor')}</p>
            <p className="text-xs text-muted-foreground">
              {isConnecting ? t('workouts.connecting') : t('workouts.tapToPair')}
            </p>
          </div>
        </div>
        <Bluetooth className="w-5 h-5 text-muted-foreground" />
      </motion.button>
    );
  }

  const zone = heartRate ? getZone(heartRate) : null;

  return (
    <div className="p-4 rounded-2xl bg-card/80 border border-border/30">
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <motion.div
            animate={{ scale: [1, 1.1, 1] }}
            transition={{ duration: 0.8, repeat: Infinity }}
            className="w-3 h-3 rounded-full bg-red-500"
          />
          <span className="text-sm font-medium">{device?.name || t('workouts.hrMonitor')}</span>
        </div>
        <Button
          size="sm"
          variant="ghost"
          onClick={onDisconnect}
          className="h-7 px-2 text-xs text-muted-foreground"
        >
          {t('workouts.hrDisconnect')}
        </Button>
      </div>

      <div className="flex items-end gap-4">
        <div className="flex-1">
          <p className={cn("text-5xl font-bold tabular-nums", zone?.color || 'text-red-500')}>
            {heartRate || '--'}
          </p>
          <p className="text-xs text-muted-foreground">{t('workouts.bpm')} {zone && `• ${zone.name}`}</p>
        </div>
        <div className="text-right text-sm text-muted-foreground">
          <div className="flex gap-4">
            <div>
              <p className="text-xs">{t('workouts.min')}</p>
              <p className="font-medium tabular-nums">{stats.min || '--'}</p>
            </div>
            <div>
              <p className="text-xs">{t('workouts.avg')}</p>
              <p className="font-medium tabular-nums">{stats.average || '--'}</p>
            </div>
            <div>
              <p className="text-xs">{t('workouts.max')}</p>
              <p className="font-medium tabular-nums">{stats.max || '--'}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// PHOTO GALLERY
// ═══════════════════════════════════════════════════════════════

function PhotoGallery({
  photos,
  isCapturing,
  onCapture,
  onRemove,
}: {
  photos: WorkoutPhoto[];
  isCapturing: boolean;
  onCapture: () => void;
  onRemove: (id: string) => void;
}) {
  const [selectedPhoto, setSelectedPhoto] = useState<WorkoutPhoto | null>(null);
  const isAtLimit = photos.length >= MAX_PHOTOS;
  const { t } = useLocale();

  // Prevent body scroll when modal is open - uses reference-counted lock
  useEffect(() => {
    if (!selectedPhoto) return;
    
    const unlock = lockScroll();
    return () => unlock();
  }, [selectedPhoto]);

  // Photo preview modal content - rendered via portal
  const photoModal = (
    <AnimatePresence>
      {selectedPhoto && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-[99999] bg-black/95 flex items-center justify-center"
          onClick={() => setSelectedPhoto(null)}
        >
          <img
            src={selectedPhoto.dataUrl}
            alt="Workout photo"
            className="max-w-full max-h-full object-contain"
          />
          <button
            onClick={() => setSelectedPhoto(null)}
            className="absolute top-4 right-4 w-12 h-12 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center border-2 border-white shadow-lg z-10"
            style={{ top: 'calc(16px + env(safe-area-inset-top, 0px))' }}
            aria-label="Close photo preview"
          >
            <X className="w-6 h-6 text-gray-800 stroke-[2.5]" />
          </button>
        </motion.div>
      )}
    </AnimatePresence>
  );

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">{t('workouts.photos')} ({photos.length}/{MAX_PHOTOS})</p>
        <Button
          size="sm"
          variant="outline"
          onClick={onCapture}
          disabled={isCapturing || isAtLimit}
          className="h-8"
        >
          {isCapturing ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : isAtLimit ? (
            <>
              <Camera className="w-4 h-4 mr-1.5 opacity-50" />
              {t('workouts.limitReached')}
            </>
          ) : (
            <>
              <Camera className="w-4 h-4 mr-1.5" />
              {t('workouts.addPhoto')}
            </>
          )}
        </Button>
      </div>

      {isAtLimit && (
        <p className="text-xs text-amber-500 text-center">{t('workouts.maxPhotosAllowed').replace('{max}', String(MAX_PHOTOS))}</p>
      )}

      {photos.length > 0 ? (
        <div className="flex gap-2 overflow-x-auto pb-2">
          {photos.map((photo) => (
            <motion.button
              key={photo.id}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              onClick={() => setSelectedPhoto(photo)}
              className="relative shrink-0 w-20 h-20 rounded-xl overflow-hidden group"
            >
              <img
                src={photo.thumbnail}
                alt="Workout photo"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <ImageIcon className="w-5 h-5 text-white" />
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onRemove(photo.id);
                }}
                className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-white border-[2.5px] border-red-500 flex items-center justify-center shadow-[0_2px_8px_rgba(239,68,68,0.4)] hover:bg-red-50 active:bg-red-100 transition-colors z-20"
                aria-label="Remove photo"
              >
                <X className="w-4 h-4 text-red-500 stroke-[2.5]" />
              </button>
            </motion.button>
          ))}
        </div>
      ) : (
        <div className="flex items-center justify-center p-6 rounded-xl bg-muted/30 border border-dashed border-border/50">
          <div className="text-center">
            <Camera className="w-8 h-8 text-muted-foreground/40 mx-auto mb-2" />
            <p className="text-xs text-muted-foreground">{t('workouts.noPhotos')}</p>
          </div>
        </div>
      )}

      {/* Photo Preview Modal - rendered via portal to escape Card overflow */}
      {typeof window !== 'undefined' && createPortal(photoModal, document.body)}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// METRICS DISPLAY
// ═══════════════════════════════════════════════════════════════

function MetricsDisplay({
  metrics,
  elapsedTime,
  heartRate,
  activityType,
}: {
  metrics: MetricsSnapshot | null;
  elapsedTime: number;
  heartRate: number | null;
  activityType: string;
}) {
  const activity = ACTIVITY_TYPES.find(a => a.id === activityType);
  const { t } = useLocale();

  const mainMetrics = [
    { label: t('workouts.distance'), value: metrics ? formatDistance(metrics.distance) : '0.00', unit: 'km', icon: MapPin, color: 'text-emerald-500' },
    { label: t('workouts.duration'), value: formatDuration(elapsedTime), unit: '', icon: Timer, color: 'text-blue-500' },
    { label: t('workouts.pace'), value: metrics ? formatPace(metrics.avgPace) : '--:--', unit: '/km', icon: TrendingUp, color: 'text-purple-500' },
    { label: t('workouts.calories'), value: metrics ? Math.round(metrics.calories).toString() : '0', unit: 'kcal', icon: Flame, color: 'text-orange-500' },
  ];

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
      {mainMetrics.map((metric) => (
        <div key={metric.label} className="text-center">
          <metric.icon className={cn("w-4 h-4 mx-auto mb-1", metric.color)} />
          <p className="text-xl font-bold tabular-nums">{metric.value}</p>
          <p className="text-[10px] text-muted-foreground">{metric.label}</p>
        </div>
      ))}
    </div>
  );
}

// ═══════════════════════════════════════════════════════════════
// MAIN WORKOUTS PAGE COMPONENT
// ═══════════════════════════════════════════════════════════════

export function WorkoutsPage() {
  const prefersReducedMotion = useReducedMotion();
  const { latestWeight, addWorkout } = useApp();
  const { profile } = useSupabaseAuth();
  const { t } = useLocale();

  // Helper to translate activity names
  const getActivityName = useCallback((activityId: string): string => {
    switch (activityId) {
      case 'run': return t('workouts.run');
      case 'cycle': return t('workouts.ride');
      case 'walk': return t('workouts.walk');
      case 'hike': return t('workouts.hike');
      case 'swim': return t('workouts.swim');
      case 'other': return t('workouts.other');
      default: return activityId;
    }
  }, [t]);

  // State
  const [selectedActivity, setSelectedActivity] = useState('run');
  const [showPostWorkout, setShowPostWorkout] = useState(false);
  const [completedSession, setCompletedSession] = useState<TrackingSession | null>(null);
  const [notes, setNotes] = useState('');
  const [rating, setRating] = useState<number | null>(null);
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'offline-saved' | 'error'>('idle');
  const [showOfflineBanner, setShowOfflineBanner] = useState(false);
  const [isLocked, setIsLocked] = useState(false);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [showCamera, setShowCamera] = useState(false);
  const [mapFullscreen, setMapFullscreen] = useState(false);

  // Camera permission guard — keeps asking until granted
  const cameraGuard = usePermissionGuard('camera');
  // Location permission guard — keeps asking until granted
  const locationGuard = usePermissionGuard('geolocation');
  const [selectedPhoto, setSelectedPhoto] = useState<WorkoutPhoto | null>(null);

  // Ref to track handleSave setTimeout IDs so they can be cleaned up on unmount
  const saveTimeoutsRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  // Cleanup save timeouts on unmount
  useEffect(() => {
    return () => {
      saveTimeoutsRef.current.forEach(id => clearTimeout(id));
      saveTimeoutsRef.current = [];
    };
  }, []);

  // Prevent body scroll when photo preview modal is open - uses reference-counted lock
  useEffect(() => {
    if (!selectedPhoto) return;
    
    const unlock = lockScroll();
    return () => unlock();
  }, [selectedPhoto]);

  // Hooks
  const {
    session,
    metrics,
    isTracking,
    isPaused,
    isOffline,
    gpsError,
    startTracking,
    pauseTracking,
    resumeTracking,
    stopTracking,
    addLap,
    fusionEngineRef,
  } = useGPSTracking(latestWeight?.value || 70) as any;
  
  // Sync tracking state to localStorage for main page navigation lock
  // Also dispatch a custom event so same-tab listeners detect the change
  // without needing polling (StorageEvent only fires in other tabs)
  useEffect(() => {
    localStorage.setItem('workout-tracking', isTracking ? 'true' : 'false');
    window.dispatchEvent(new CustomEvent('workout-tracking-changed', { detail: { active: isTracking } }));
  }, [isTracking]);

  const {
    photos,
    isCapturing: isCapturingPhoto,
    captureFromCamera,
    selectFromGallery,
    addPhoto,
    removePhoto,
    clearPhotos,
  } = usePhotoCapture();

  const {
    isConnected: hrConnected,
    isConnecting: hrConnecting,
    device: hrDevice,
    heartRate,
    stats: hrStats,
    connect: connectHR,
    disconnect: disconnectHR,
  } = useHeartRateMonitor();

  const {
    isTracking: isBackgroundTracking,
    trackingState,
    activityState,
    startBackgroundTracking,
    stopBackgroundTracking,
  } = useBackgroundGPS();

  // Timer - depends on session.startedAt (a constant number), NOT the session object,
  // so the interval isn't destroyed/recreated on every GPS update
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;
    if (isTracking && !isPaused && session?.startedAt) {
      const startedAt = session.startedAt;
      interval = setInterval(() => {
        setElapsedTime(Math.floor((Date.now() - startedAt) / 1000));
      }, 1000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isTracking, isPaused, session?.startedAt]);

  // Start workout
  const handleStart = useCallback(async () => {
    void requestPhoneHeading();
    // Request location permission — on PWA, call getCurrentPosition() FIRST
    // directly to trigger the browser prompt within the user gesture context.
    // Then proceed with the hook's request() which handles state updates.
    // If denied, we still start the workout without GPS.
    if (locationGuard.isStandalone && !locationGuard.isNative && navigator.geolocation) {
      // On PWA: call getCurrentPosition() directly in the click handler
      // to preserve the browser's user gesture context. The async chain
      // through the hook breaks the gesture context.
      try {
        await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 10000,
            maximumAge: 0,
          });
        });
        // Granted! Update the hook's state
        locationGuard.forceRetry();
      } catch {
        // Denied or unavailable — dismiss any dialog, start without GPS
        locationGuard.dismiss();
      }
    } else {
      // Non-PWA or native: use the normal hook flow
      await locationGuard.request();
      locationGuard.dismiss();
    }
    await startTracking(selectedActivity);
    startBackgroundTracking();
    setElapsedTime(0);
  }, [selectedActivity, startTracking, startBackgroundTracking, locationGuard]);

  // Stop workout
  const handleStop = useCallback(async () => {
    const completed = await stopTracking();
    stopBackgroundTracking();
    if (completed) {
      // Force unlock scroll before showing post-workout screen
      forceUnlockScroll();
      setCompletedSession(completed);
      setShowPostWorkout(true);
    }
  }, [stopTracking, stopBackgroundTracking]);

  // Save workout
  const handleSave = useCallback(async () => {
    if (!completedSession) return;

    // Check if offline
    const offline = !navigator.onLine;
    setShowOfflineBanner(offline);

    if (offline) {
      // Workout is already saved to offline storage by stopTracking()
      // Just show confirmation and close
      setSaveStatus('offline-saved');
      const t1 = setTimeout(() => {
        forceUnlockScroll();
        setShowPostWorkout(false);
        setCompletedSession(null);
        clearPhotos();
        setNotes('');
        setRating(null);
        setElapsedTime(0);
        setSaveStatus('idle');
      }, 2000);
      saveTimeoutsRef.current.push(t1);
      return;
    }

    setSaveStatus('saving');
    try {
      // Prepare route data from session points
      const routeDataForDb = completedSession.points.length > 0 ? {
        points: completedSession.points.map(p => ({
          lat: p.lat,
          lon: p.lon,
          elevation: p.altitude,
          segmentStart: p.segmentStart,
          timestamp: p.timestamp,
          heartRate: p.heartRate,
          speed: p.speed,
        }))
      } : null;

      // Prepare photo URLs (base64 data URLs)
      const photoUrls = photos.length > 0 ? photos.map(p => p.dataUrl) : null;

      await addWorkout({
        activityType: completedSession.activityType,
        workoutType: 'cardio',
        name: `${getActivityNameById(completedSession.activityType, t)}`,
        startedAt: new Date(completedSession.startedAt).toISOString(),
        completedAt: new Date(completedSession.startedAt + completedSession.totalDuration * 1000).toISOString(),
        durationMinutes: Math.ceil(elapsedTime / 60) || 1,
        activeDuration: elapsedTime, // exact duration in seconds
        distanceMeters: completedSession.totalDistance,
        caloriesBurned: completedSession.calories,
        avgPace: completedSession.avgPace,
        avgHeartRate: completedSession.avgHeartRate || 0,
        maxHeartRate: hrStats?.max || 0,
        avgSpeed: completedSession.avgSpeed,
        elevationGain: completedSession.elevationGain,
        elevationLoss: completedSession.elevationLoss,
        routeData: routeDataForDb,
        photos: photoUrls,
        notes: notes,
        rating: rating,
        source: 'manual',
      });
      setSaveStatus('saved');
      const t2 = setTimeout(() => {
        forceUnlockScroll();
        setShowPostWorkout(false);
        setCompletedSession(null);
        clearPhotos();
        setNotes('');
        setRating(null);
        setElapsedTime(0);
        setSaveStatus('idle');
      }, 1500);
      saveTimeoutsRef.current.push(t2);
    } catch (err) {
      // Save failed (could be network) — workout is already in offline storage
      setSaveStatus('offline-saved');
      const t3 = setTimeout(() => {
        forceUnlockScroll();
        setShowPostWorkout(false);
        setCompletedSession(null);
        clearPhotos();
        setNotes('');
        setRating(null);
        setElapsedTime(0);
        setSaveStatus('idle');
      }, 2500);
      saveTimeoutsRef.current.push(t3);
    }
  }, [completedSession, photos, notes, rating, hrStats, clearPhotos, addWorkout, elapsedTime, t]);

  // Discard workout
  const handleDiscard = useCallback(() => {
    forceUnlockScroll();
    setShowPostWorkout(false);
    setCompletedSession(null);
    clearPhotos();
    setNotes('');
    setRating(null);
    setElapsedTime(0);
  }, [clearPhotos]);

  // Export GPX
  const handleExportGPX = useCallback(() => {
    if (!completedSession) return;
    const gpx = generateGPX(completedSession.points);
    const blob = new Blob([gpx], { type: 'application/gpx+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `workout-${new Date().toISOString().split('T')[0]}.gpx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [completedSession]);

  // Convert session points to GeoPoints for map
  const routeData = useMemo((): { points: GeoPoint[] } | null => {
    if (!session || session.points.length === 0) return null;
    return {
      points: session.points.map((p: any) => ({
        lat: p.lat,
        lon: p.lon,
        elevation: p.altitude ?? undefined,
        segmentStart: p.segmentStart,
        timestamp: p.timestamp,
        heartRate: p.heartRate ?? undefined,
        speed: p.speed ?? undefined,
        heading: p.heading ?? undefined,
        accuracy: p.accuracy ?? undefined,
      })),
    };
  }, [session]);

  // Current position for map
  const currentPosition = useMemo((): GeoPoint | null => {
    if (!session || session.points.length === 0) return null;
    const lastPoint = session.points[session.points.length - 1];
    return {
      lat: lastPoint.lat,
      lon: lastPoint.lon,
      heading: lastPoint.heading ?? undefined,
      speed: lastPoint.speed ?? undefined,
      accuracy: lastPoint.accuracy ?? undefined,
    };
  }, [session]);

  const activity = ACTIVITY_TYPES.find(a => a.id === selectedActivity);

  // ═══════════════════════════════════════════════════════════════
  // POST-WORKOUT SUMMARY - Full screen overlay
  // ═══════════════════════════════════════════════════════════════

  if (showPostWorkout && completedSession) {
    return (
      <motion.div
        initial={prefersReducedMotion ? false : { opacity: 0 }}
        animate={{ opacity: 1 }}
        className="fixed inset-0 z-50 bg-background overflow-y-auto"
      >
        <div className="p-4 pb-[calc(80px+env(safe-area-inset-bottom,0px))]">
          {/* Header */}
          <div className="text-center py-6">
            <motion.div
              initial={prefersReducedMotion ? false : { scale: 0 }}
              animate={{ scale: 1 }}
              className={cn(
                "w-20 h-20 mx-auto rounded-full flex items-center justify-center mb-4",
                activity ? getActivityBgClass(activity.id) : "bg-gray-500"
              )}
            >
              <CheckCircle className="w-10 h-10 text-white" />
            </motion.div>
            <h1 className="text-2xl font-bold">{t('workouts.complete')}</h1>
            <p className="text-muted-foreground mt-1">{activity ? getActivityNameById(activity.id, t) : ''}</p>
          </div>

          {/* Stats Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
            {[
              { label: t('workouts.distance'), value: formatDistance(metrics?.distance || 0), unit: 'km' },
              { label: t('workouts.duration'), value: formatDuration(elapsedTime), unit: '' },
              { label: t('workouts.avgPace'), value: formatPace(metrics?.avgPace || 0), unit: '/km' },
              { label: t('workouts.calories'), value: Math.round(metrics?.calories || 0).toString(), unit: 'kcal' },
            ].map((stat) => (
              <Card key={stat.label} className="bg-card/50">
                <CardContent className="pt-4 pb-3">
                  <p className="text-xs text-muted-foreground">{stat.label}</p>
                  <p className="text-2xl font-bold tabular-nums">
                    {stat.value}
                    <span className="text-xs text-muted-foreground ml-1">{stat.unit}</span>
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>

          {/* Heart Rate Summary */}
          {hrConnected && (
            <Card className="bg-card/50 mb-4">
              <CardContent className="py-4">
                <div className="flex items-center gap-2 mb-3">
                  <Heart className="w-4 h-4 text-red-500" />
                  <p className="text-sm font-medium">{t('workouts.heartRate')}</p>
                </div>
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <p className="text-xs text-muted-foreground">{t('workouts.min')}</p>
                    <p className="text-xl font-bold tabular-nums">{hrStats.min || '--'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">{t('workouts.avg')}</p>
                    <p className="text-xl font-bold tabular-nums">{hrStats.average || '--'}</p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">{t('workouts.max')}</p>
                    <p className="text-xl font-bold tabular-nums">{hrStats.max || '--'}</p>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {/* Photos */}
          <Card className="bg-card/50 mb-4">
            <CardContent className="py-4">
              <p className="text-sm font-medium mb-3">{t('workouts.photos')} ({photos.length}/{MAX_PHOTOS})</p>

              {/* Photo Actions - Upload only */}
              {photos.length < MAX_PHOTOS && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => selectFromGallery()}
                  disabled={isCapturingPhoto}
                  className="w-full"
                >
                  {isCapturingPhoto ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <ImageIcon className="w-4 h-4 mr-2" />
                  )}
                  {isCapturingPhoto ? t('workouts.processing') : t('workouts.uploadPhoto')}
                </Button>
              )}

              {photos.length >= MAX_PHOTOS && (
                <p className="text-xs text-amber-500 text-center">{t('workouts.maxPhotosAllowed').replace('{max}', String(MAX_PHOTOS))}</p>
              )}

              {/* Photo Gallery */}
              {photos.length > 0 ? (
                <div className="flex gap-2 overflow-x-auto pb-2">
                  {photos.map((photo) => (
                    <motion.button
                      key={photo.id}
                      type="button"
                      onClick={() => setSelectedPhoto(photo)}
                      className="relative shrink-0 w-20 h-20 rounded-xl overflow-hidden group"
                      whileHover={{ scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                    >
                      <img
                        src={photo.thumbnail}
                        alt="Workout"
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <ImageIcon className="w-5 h-5 text-white" />
                      </div>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removePhoto(photo.id);
                        }}
                        className="absolute -top-2 -right-2 w-7 h-7 rounded-full bg-white border-[2.5px] border-red-500 flex items-center justify-center z-20 shadow-[0_2px_8px_rgba(239,68,68,0.4)] hover:bg-red-50 active:bg-red-100 transition-colors"
                      >
                        <X className="w-4 h-4 text-red-500 stroke-[2.5]" />
                      </button>
                    </motion.button>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground text-center py-4">
                  {t('workouts.addPhotosReminder')}
                </p>
              )}
            </CardContent>
          </Card>

          {/* Rating */}
          <Card className="bg-card/50 mb-4">
            <CardContent className="py-4">
              <p className="text-sm font-medium mb-3">{t('workouts.howDidItFeel')}</p>
              <div className="flex gap-2">
                {['😫', '😔', '😐', '😊', '🤩'].map((emoji, i) => (
                  <button
                    key={i}
                    onClick={() => setRating(i + 1)}
                    className={cn(
                      "flex-1 h-12 rounded-xl border-2 text-xl transition-all",
                      rating === i + 1
                        ? "border-emerald-500 bg-emerald-500/10"
                        : "border-border hover:border-muted-foreground"
                    )}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Notes + Actions */}
          <Card className="bg-card/50">
            <CardContent className="py-4">
              <p className="text-sm font-medium mb-2">{t('workouts.notes')}</p>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t('workouts.notesPlaceholder')}
                className="w-full h-24 p-3 rounded-xl bg-muted resize-none border-none focus:ring-2 focus:ring-emerald-500 outline-none text-sm"
              />
            </CardContent>
            <CardContent className="pt-0">
              {/* Offline indicator */}
              {(!navigator.onLine || showOfflineBanner) && (
                <div className="flex items-center gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/20 mb-3">
                  <WifiOff className="w-4 h-4 text-amber-500" />
                  <span className="text-sm text-amber-600 dark:text-amber-400">{t('workouts.offlineSaveMsg')}</span>
                </div>
              )}

              {/* Save status feedback */}
              <AnimatePresence>
                {saveStatus === 'saving' && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex items-center justify-center gap-2 py-2 mb-3"
                  >
                    <Loader2 className="w-4 h-4 animate-spin text-emerald-500" />
                    <span className="text-sm text-muted-foreground">{t('workouts.savingWorkout')}</span>
                  </motion.div>
                )}
                {saveStatus === 'saved' && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex items-center justify-center gap-2 py-2 mb-3"
                  >
                    <CheckCircle className="w-4 h-4 text-emerald-500" />
                    <span className="text-sm text-emerald-600 dark:text-emerald-400">{t('workouts.workoutSaved')}</span>
                  </motion.div>
                )}
                {saveStatus === 'offline-saved' && (
                  <motion.div
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    className="flex items-center justify-center gap-2 py-2 mb-3"
                  >
                    <WifiOff className="w-4 h-4 text-amber-500" />
                    <span className="text-sm text-amber-600 dark:text-amber-400">{t('workouts.savedOffline')}</span>
                  </motion.div>
                )}
              </AnimatePresence>

              <div className="flex gap-3">
                <Button variant="outline" onClick={handleDiscard} className="flex-1" disabled={saveStatus !== 'idle'}>
                  {t('workouts.discard')}
                </Button>
                <Button onClick={handleSave} className="flex-1 bg-emerald-500 hover:bg-emerald-600" disabled={saveStatus !== 'idle'}>
                  {saveStatus === 'saving' ? (
                    <><Loader2 className="w-4 h-4 mr-2 animate-spin" />{t('workouts.saving')}</>
                  ) : saveStatus === 'saved' ? (
                    <><CheckCircle className="w-4 h-4 mr-2" />{t('workouts.workoutSaved')}</>
                  ) : saveStatus === 'offline-saved' ? (
                    <><WifiOff className="w-4 h-4 mr-2" />{t('workouts.savedOffline')}</>
                  ) : (
                    t('workouts.save')
                  )}
                </Button>
              </div>

            </CardContent>
          </Card>
        </div>

        {/* Camera Modal */}
        <CameraModal
          isOpen={showCamera}
          onClose={() => setShowCamera(false)}
          onCapture={(dataUrl) => {
            addPhoto(dataUrl);
          }}
        />

        {/* Photo Preview Modal - rendered via portal */}
        {typeof window !== 'undefined' && createPortal(
          <AnimatePresence>
            {selectedPhoto && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="fixed inset-0 z-[99999] bg-black/95 flex items-center justify-center"
                onClick={() => setSelectedPhoto(null)}
              >
                <img
                  src={selectedPhoto.dataUrl}
                  alt="Workout photo"
                  className="max-w-full max-h-full object-contain"
                />
                <button
                  onClick={() => setSelectedPhoto(null)}
                  className="absolute top-4 right-4 w-12 h-12 rounded-full bg-white/90 backdrop-blur-sm flex items-center justify-center border-2 border-white shadow-lg z-10"
                  style={{ top: 'calc(16px + env(safe-area-inset-top, 0px))' }}
                  aria-label="Close photo preview"
                >
                  <X className="w-6 h-6 text-gray-800 stroke-[2.5]" />
                </button>
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
      </motion.div>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // TRACKING SCREEN - Full screen, overlay the entire app
  // ═══════════════════════════════════════════════════════════════

  if (isTracking) {
    return (
      <div className="fixed inset-0 z-[100] h-screen bg-background overflow-y-auto" style={{ paddingTop: 'env(safe-area-inset-top, 0px)', WebkitOverflowScrolling: 'touch' }}>
        {/* Big Map - Full width */}
        <div>
          <LiveTrackingMap
            route={routeData}
            currentPosition={currentPosition}
            gpsError={gpsError}
            defaultZoom={17}
            height="45vh"
            showControls={true}
            showFollowingControls={true}
            isTracking={isTracking}
            isPaused={isPaused}
            totalDistance={session?.totalDistance || metrics?.distance || 0}
            totalDuration={session?.totalDuration || metrics?.duration || elapsedTime || 0}
            elevationGain={session?.elevationGain || metrics?.elevationGain || 0}
            calories={metrics?.calories || 0}
            fusionEngineRef={fusionEngineRef}
            onPause={pauseTracking}
            onResume={resumeTracking}
            onStop={handleStop}
            onFullscreenChange={setMapFullscreen}
          />
        </div>

        {/* Metrics Dashboard - scrolls with content */}
        <div className="relative z-10 px-4 mt-2">
          <motion.div
            initial={prefersReducedMotion ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-card/95 backdrop-blur-xl rounded-2xl shadow-xl border border-border/30 p-4"
          >
            {/* Activity header */}
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <div
                  className={cn(
                    "w-8 h-8 rounded-lg flex items-center justify-center",
                    activity ? getActivityBgClass(activity.id) : "bg-gray-500"
                  )}
                >
                  {activity?.icon}
                </div>
                <div>
                  <p className="font-medium">{activity ? getActivityNameById(activity.id, t) : ''}</p>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span>{formatDuration(elapsedTime)}</span>
                    {isPaused && <Badge variant="outline" className="text-amber-500 border-amber-500/50">{t('workouts.paused')}</Badge>}
                  </div>
                </div>
              </div>
              <motion.div
                animate={isPaused ? {} : { scale: [1, 1.2, 1] }}
                transition={{ duration: 1, repeat: isPaused ? 0 : Infinity }}
                className={cn("w-3 h-3 rounded-full", isPaused ? "bg-amber-500" : "bg-red-500")}
              />
            </div>

            {/* Main Metrics */}
            <MetricsDisplay
              metrics={metrics}
              elapsedTime={elapsedTime}
              heartRate={heartRate}
              activityType={selectedActivity}
            />
          </motion.div>
        </div>

        {/* Content area - scrollable, leaves room for sticky controls */}
        <div className="px-4 py-4 pb-4 space-y-4">
          {/* Heart Rate */}
          <HeartRateWidget
            heartRate={heartRate}
            isConnected={hrConnected}
            isConnecting={hrConnecting}
            device={hrDevice}
            onConnect={connectHR}
            onDisconnect={disconnectHR}
            stats={hrStats}
          />

          {/* Photos */}
          <Card className="bg-card/50">
            <CardContent className="py-4">
              <PhotoGallery
                photos={photos}
                isCapturing={isCapturingPhoto}
                onCapture={async () => {
                  const granted = await cameraGuard.request();
                  if (granted) setShowCamera(true);
                }}
                onRemove={removePhoto}
              />
            </CardContent>
          </Card>

          {/* Laps */}
          {session && session.laps.length > 0 && (
            <Card className="bg-card/50">
              <CardContent className="py-4">
                <p className="text-sm font-medium mb-3 flex items-center gap-2">
                  <Flag className="w-4 h-4 text-muted-foreground" />
                  {t('workouts.laps')} ({session.laps.length})
                </p>
                <div className="space-y-2 max-h-32 overflow-y-auto">
                  {session.laps.map((lap: any, i: number) => (
                    <div key={i} className="flex items-center justify-between p-2 rounded-lg bg-muted/50">
                      <Badge variant="outline" className="text-xs">{t('workouts.lap')} {lap.lapNumber}</Badge>
                      <span className="text-sm tabular-nums">{formatDuration(lap.duration)}</span>
                      <span className="text-sm text-muted-foreground tabular-nums">
                        {lap.distance > 0 && `${(lap.distance / 1000).toFixed(2)}km`}
                      </span>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Controls Card - Sticky at bottom, always visible */}
        <div className="sticky bottom-0 z-20 px-4 pt-2 pb-[max(8px,env(safe-area-inset-bottom,16px))] bg-gradient-to-t from-background via-background/95 to-transparent">
          <Card className="bg-card/80 backdrop-blur-xl border-border/50">
            <CardContent className="py-3 space-y-2">
              <div className="flex gap-3">
                {/* Lap */}
                <Button
                  variant="outline"
                  size="lg"
                  onClick={addLap}
                  disabled={isPaused || isLocked}
                  className="w-14 h-14 rounded-2xl"
                >
                  <Flag className="w-5 h-5" />
                </Button>

                {/* Pause/Resume */}
                <Button
                  size="lg"
                  onClick={isPaused ? resumeTracking : pauseTracking}
                  disabled={isLocked}
                  className="flex-1 h-14 rounded-2xl text-lg font-semibold border-0"
                  style={{
                    backgroundColor: isPaused ? activity?.color : '#f59e0b',
                  }}
                >
                  {isPaused ? (
                    <>
                      <Play className="w-5 h-5 mr-2" fill="currentColor" />
                      {t('workouts.resume')}
                    </>
                  ) : (
                    <>
                      <Pause className="w-5 h-5 mr-2" />
                      {t('workouts.pause')}
                    </>
                  )}
                </Button>

                {/* Stop */}
                <Button
                  size="lg"
                  onClick={handleStop}
                  disabled={isLocked}
                  className="w-14 h-14 rounded-2xl bg-red-500 hover:bg-red-600 disabled:opacity-50 border-0"
                >
                  <Square className="w-5 h-5" fill="currentColor" />
                </Button>
              </div>

              {/* Lock toggle */}
              <button
                onClick={() => setIsLocked(!isLocked)}
                className="w-full py-0.5 flex items-center justify-center gap-2 text-xs text-muted-foreground"
              >
                {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                {isLocked ? t('workouts.controlsLocked') : t('workouts.tapToLock')}
              </button>
            </CardContent>
          </Card>
        </div>

        {/* Camera Modal - premium camera viewfinder */}
        <CameraModal
          isOpen={showCamera}
          onClose={() => setShowCamera(false)}
          onCapture={(dataUrl) => {
            addPhoto(dataUrl);
          }}
        />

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

        {/* Location Permission Dialog — shows instructions for granting */}
        <PermissionRequiredDialog
          isOpen={locationGuard.showDialog}
          permissionType="geolocation"
          status={locationGuard.status}
          isChecking={locationGuard.isChecking}
          onRetry={locationGuard.request}
          onOpenSettings={locationGuard.openSettings}
          onForceRetry={locationGuard.forceRetry}
          isNative={locationGuard.isNative}
          isStandalone={locationGuard.isStandalone}
          isIOSDevice={locationGuard.isIOSDevice}
          isAndroidDevice={locationGuard.isAndroidDevice}
          onDismiss={locationGuard.dismiss}
        />
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // START SCREEN
  // ═══════════════════════════════════════════════════════════════

  return (
    <div className="min-h-screen bg-background">
      <div className="px-4 pb-6 space-y-5">
        {/* ─── Hero Section ─── */}
        <div className="relative overflow-hidden rounded-3xl pt-6 pb-5 px-5" style={{
          background: `linear-gradient(135deg, ${activity?.color}18 0%, transparent 60%)`,
        }}>
          {/* Subtle decorative circle */}
          <div className="absolute -top-10 -right-10 w-40 h-40 rounded-full opacity-[0.07]" style={{ background: activity?.color }} />

          <div className="relative flex items-start justify-between">
            <div className="flex-1">
              <div className="flex items-center gap-1.5 text-muted-foreground mb-1.5">
                {getTimeIcon()}
                <span className="text-xs font-medium uppercase tracking-wider">{t((('workouts.timeOfDay.' + getTimeOfDay()) as TranslationKey))}</span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight leading-tight">
                {getGreeting(profile?.name || 'there', t).replace(/!$/, '')}
              </h1>
              <p className="text-muted-foreground text-sm mt-1">{t('workouts.readyToTrack')}</p>
            </div>
            {/* Activity Ring Badge */}
            <div
              className="w-14 h-14 rounded-2xl flex items-center justify-center shadow-lg shrink-0"
              style={{
                background: `linear-gradient(135deg, ${activity?.color}, ${activity?.color}cc)`,
                boxShadow: `0 4px 20px ${activity?.color}30`,
              }}
            >
              {activity?.icon}
            </div>
          </div>
        </div>

        {/* ─── Activity Selector ─── */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">{t('workouts.chooseActivity')}</p>
          <ActivitySelector
            selected={selectedActivity}
            onSelect={setSelectedActivity}
          />
        </div>

        {/* ─── Heart Rate Pairing ─── */}
        <HeartRateWidget
          heartRate={null}
          isConnected={hrConnected}
          isConnecting={hrConnecting}
          device={hrDevice}
          onConnect={connectHR}
          onDisconnect={disconnectHR}
          stats={hrStats}
        />

        {/* GPS Status */}
        {gpsError && (
          <div className="flex items-center gap-3 p-3.5 rounded-2xl bg-red-500/10 border border-red-500/20">
            <AlertCircle className="w-5 h-5 text-red-500 shrink-0" />
            <div>
              <p className="text-sm font-medium text-red-500">{t('workouts.gpsError')}</p>
              <p className="text-xs text-muted-foreground">{gpsError}</p>
            </div>
          </div>
        )}

        {/* ─── Start Button - Hero CTA ─── */}
        <div className="pt-1 pb-1">
          <motion.button
            whileTap={prefersReducedMotion ? {} : { scale: 0.97 }}
            onClick={handleStart}
            disabled={!!gpsError}
            className="relative w-full h-16 rounded-2xl text-white font-bold text-lg flex items-center justify-center gap-3 disabled:opacity-50 overflow-hidden"
            style={{
              background: `linear-gradient(135deg, ${activity?.color}, ${activity?.color}dd)`,
              boxShadow: `0 8px 32px ${activity?.color}35, 0 2px 8px ${activity?.color}20`,
            }}
          >
            {/* Animated shimmer overlay */}
            <motion.div
              className="absolute inset-0 opacity-20"
              style={{
                background: `linear-gradient(90deg, transparent 0%, rgba(255,255,255,0.4) 50%, transparent 100%)`,
                backgroundSize: '200% 100%',
              }}
              animate={{ backgroundPosition: ['200% 0', '-200% 0'] }}
              transition={{ duration: 3, repeat: Infinity, ease: 'linear' }}
            />
            <Play className="w-6 h-6 relative z-10" fill="currentColor" />
            <span className="relative z-10">{t('workouts.start')} {getActivityName(selectedActivity)}</span>
          </motion.button>

          <p className="text-center text-xs text-muted-foreground/70 mt-2.5">
            {t('workouts.autoPauseGps')}
          </p>
        </div>

        {/* ─── Features Hint - Subtle pill badges ─── */}
        <div className="flex flex-wrap justify-center gap-2">
          {[
            { icon: Bluetooth, label: hrConnected ? t('workouts.connected') : t('workouts.bleHeartRate'), active: hrConnected },
            { icon: Camera, label: t('workouts.photoAttach'), active: false },
            { icon: Navigation, label: t('workouts.routeFollowing'), active: false },
            { icon: WifiOff, label: t('workouts.offlineReady'), active: false },
          ].map((feature, i) => (
            <div
              key={i}
              className={cn(
                "flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border transition-colors",
                feature.active
                  ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-600 dark:text-emerald-400"
                  : "bg-card/60 border-border/30 text-muted-foreground"
              )}
            >
              <feature.icon className="w-3.5 h-3.5" />
              {feature.label}
            </div>
          ))}
        </div>

        {/* ─── Section Divider ─── */}
        <div className="flex items-center gap-3 pt-2">
          <div className="flex-1 h-px bg-border/40" />
          <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/50">{t('workouts.recent')}</span>
          <div className="flex-1 h-px bg-border/40" />
        </div>

        {/* ─── Recent Workout History ─── */}
        <WorkoutHistorySection />
      </div>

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

      {/* Location Permission Dialog — shows instructions for granting */}
      <PermissionRequiredDialog
        isOpen={locationGuard.showDialog}
        permissionType="geolocation"
        status={locationGuard.status}
        isChecking={locationGuard.isChecking}
        onRetry={locationGuard.request}
        onOpenSettings={locationGuard.openSettings}
        onForceRetry={locationGuard.forceRetry}
        isNative={locationGuard.isNative}
        isStandalone={locationGuard.isStandalone}
        isIOSDevice={locationGuard.isIOSDevice}
        isAndroidDevice={locationGuard.isAndroidDevice}
        onDismiss={locationGuard.dismiss}
      />
    </div>
  );
}

export default WorkoutsPage;
