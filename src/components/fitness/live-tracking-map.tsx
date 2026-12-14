"use client";

/**
 * Live Tracking Map - Premium Uber-like Implementation
 * 
 * Features:
 * - Theme-aware UI (dark/light mode support)
 * - Real-time GPS with immediate position display
 * - Live HUD: speed, elevation, distance, time
 * - Gradient trajectory line (color-coded by speed)
 * - Professional button styling with proper contrast
 * - Smart GPS acquisition with fallback
 * 
 * @module components/fitness/live-tracking-map
 */

import { useState, useEffect, useRef, useCallback, useMemo, type MutableRefObject } from "react";
import { retarget, sample, validFix, type Motion } from './live-map-motion';
import { usePermissionGuard } from "@/hooks/use-permission-guard";
import maplibregl, { type Map, type Marker, type GeoJSONSource } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useTheme } from "next-themes";
import { 
  MapPin, 
  Wifi, 
  WifiOff, 
  Loader2, 
  Compass,
  Locate,
  Maximize2,
  Minimize2,
  Navigation,
  Crosshair,
  AlertCircle,
  Gauge,
  Mountain,
  Route,
  TrendingUp,
  Play,
  Pause,
  Square,
  Flame,
  Settings,
} from "lucide-react";
import { motion, AnimatePresence } from "framer-motion";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import type { GPSFusionEngine } from "@/lib/gps-fusion-engine";

// ═══════════════════════════════════════════════════════════════
// TYPES
// ═══════════════════════════════════════════════════════════════

export interface GeoPoint {
  lat: number;
  lon: number;
  elevation?: number;
  timestamp?: number;
  heartRate?: number;
  speed?: number;
  heading?: number;
  accuracy?: number;
}

export interface RouteData {
  points: GeoPoint[];
  startTime?: string;
  endTime?: string;
  totalDistance?: number;
}

interface LiveTrackingMapProps {
  route?: RouteData | null;
  currentPosition?: GeoPoint | null;
  gpsError?: string | null;
  fusionEngineRef?: MutableRefObject<GPSFusionEngine | null>;
  isTracking?: boolean;
  className?: string;
  height?: number | string;
  showControls?: boolean;
  showFollowingControls?: boolean;
  defaultZoom?: number;
  onMapReady?: () => void;
  // Live metrics from tracking
  totalDistance?: number;
  totalDuration?: number;
  elevationGain?: number;
  calories?: number;
  // Fullscreen callback
  onFullscreenChange?: (isFullscreen: boolean) => void;
  // Embedded controls for fullscreen mode
  isPaused?: boolean;
  onPause?: () => void;
  onResume?: () => void;
  onStop?: () => void;
}

type MapMode = 'north-up' | 'heading-up';

// ═══════════════════════════════════════════════════════════════
// THEME CONFIGURATION
// ═══════════════════════════════════════════════════════════════

type AppTheme = 'light' | 'dark' | 'gymbro' | 'gymgirl';

interface ThemeColors {
  isDark: boolean;
  primary: string;
  primaryGlow: string;
  accent: string;
  accentGlow: string;
  gold: string;
  bg: string;
  bgCard: string;
  border: string;
  text: string;
  textMuted: string;
}

function getThemeColors(theme: AppTheme): ThemeColors {
  switch (theme) {
    case 'gymbro':
      return {
        isDark: true,
        primary: '#EF4444',
        primaryGlow: 'rgba(239, 68, 68, 0.4)',
        accent: '#DC2626',
        accentGlow: 'rgba(220, 38, 38, 0.3)',
        gold: '#B45309',
        bg: '#050607',
        bgCard: 'rgba(10, 12, 14, 0.9)',
        border: 'rgba(239, 68, 68, 0.3)',
        text: '#FAFAFA',
        textMuted: '#9CA3AF',
      };
    case 'gymgirl':
      return {
        isDark: true,
        primary: '#E84393',
        primaryGlow: 'rgba(232, 67, 147, 0.3)',
        accent: '#6B7BF7',
        accentGlow: 'rgba(107, 123, 247, 0.2)',
        gold: '#F472B6',
        bg: '#12102B',
        bgCard: 'rgba(26, 23, 64, 0.9)',
        border: 'rgba(232, 67, 147, 0.25)',
        text: '#E4E0F5',
        textMuted: '#8B85B5',
      };
    case 'dark':
      return {
        isDark: true,
        primary: '#10b981',
        primaryGlow: 'rgba(16, 185, 129, 0.3)',
        accent: '#22c55e',
        accentGlow: 'rgba(34, 197, 94, 0.2)',
        gold: '#4D7C0F',
        bg: '#0f172a',
        bgCard: 'rgba(15, 23, 42, 0.9)',
        border: 'rgba(255, 255, 255, 0.1)',
        text: '#FAFAFA',
        textMuted: '#9CA3AF',
      };
    default: // light
      return {
        isDark: false,
        primary: '#2563EB',
        primaryGlow: 'rgba(37, 99, 235, 0.2)',
        accent: '#10B981',
        accentGlow: 'rgba(16, 185, 129, 0.2)',
        gold: '#B45309',
        bg: '#FFFFFF',
        bgCard: 'rgba(255, 255, 255, 0.9)',
        border: 'rgba(0, 0, 0, 0.1)',
        text: '#0F1724',
        textMuted: '#6B7280',
      };
  }
}

// ═══════════════════════════════════════════════════════════════
// MAP STYLE - Theme-aware styles
// ═══════════════════════════════════════════════════════════════

const createMapStyle = (theme: AppTheme) => {
  const colors = getThemeColors(theme);
  const isDark = colors.isDark || theme === 'gymbro';
  const styleName = isDark ? 'dark' : 'light';
  
  // Use our server-side tile proxy to bypass CORS issues entirely.
  // MapLibre GL JS v5+ uses fetch() for raster tiles, which requires
  // CORS headers from the tile server. CARTO's CDN doesn't always provide
  // correct CORS headers, causing "Failed to fetch" errors.
  // The proxy also provides automatic server fallback and caching.
  const proxyTile = `/api/map-tiles?style=${styleName}&z={z}&x={x}&y={y}`;
  
  // Direct CARTO URLs as fallback for Capacitor/mobile (static export, no API routes)
  const darkDirectTiles = [
    "https://a.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
    "https://b.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
    "https://c.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
    "https://d.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png",
  ];
  
  const lightDirectTiles = [
    "https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
    "https://b.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
    "https://c.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
    "https://d.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png",
  ];
  
  // Use proxy on web (Vercel), direct tiles on mobile (Capacitor static export)
  const isMobileBuild = typeof window !== 'undefined' && 
    (window.location.protocol === 'capacitor:' || 
     window.location.protocol === 'file:' ||
     document.documentElement.getAttribute('data-capacitor') === 'true');
  
  const tiles = isMobileBuild 
    ? (isDark ? darkDirectTiles : lightDirectTiles)
    : [proxyTile];
  
  return {
    version: 8 as const,
    name: isDark ? "Dark Premium" : "Light Premium",
    sources: {
      "carto-tiles": {
        type: "raster" as const,
        tiles,
        tileSize: 256,
        attribution: "© OpenStreetMap © CARTO",
      },
    },
    layers: [
      {
        id: "carto-base",
        type: "raster" as const,
        source: "carto-tiles",
        minzoom: 2,
        maxzoom: 18,
      },
    ],
  };
};

// ═══════════════════════════════════════════════════════════════
// UTILITY FUNCTIONS
// ═══════════════════════════════════════════════════════════════

/**
 * Calculate bearing (course-over-ground) between two lat/lon points.
 * Returns heading in degrees (0=North, 90=East, 180=South, 270=West).
 * This is the most reliable way to determine movement direction on web
 * where DeviceOrientation is unavailable and GPS heading is often null.
 */
function calculateBearing(
  lat1: number, lon1: number,
  lat2: number, lon2: number
): number {
  const toRad = Math.PI / 180;
  const toDeg = 180 / Math.PI;
  const dLon = (lon2 - lon1) * toRad;
  const lat1Rad = lat1 * toRad;
  const lat2Rad = lat2 * toRad;
  const y = Math.sin(dLon) * Math.cos(lat2Rad);
  const x = Math.cos(lat1Rad) * Math.sin(lat2Rad) -
            Math.sin(lat1Rad) * Math.cos(lat2Rad) * Math.cos(dLon);
  return (Math.atan2(y, x) * toDeg + 360) % 360;
}

/**
 * Smooth angle transition (handles 359° → 1° correctly)
 */
function smoothAngleTransition(current: number, target: number, factor: number): number {
  let diff = target - current;
  if (diff > 180) diff -= 360;
  if (diff < -180) diff += 360;
  return (current + diff * factor + 360) % 360;
}

// Format duration as HH:MM:SS
function formatDuration(seconds: number): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  
  if (hrs > 0) {
    return `${hrs}:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  }
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

// Format distance - smart formatting
function formatDistance(meters: number): string {
  if (meters <= 0) return '0 m';
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  const km = meters / 1000;
  if (km < 10) {
    return `${km.toFixed(1)} km`;
  }
  return `${km.toFixed(2)} km`;
}

// Get speed color for trajectory (theme-aware)
function getSpeedColor(speed: number, theme: AppTheme): string {
  const kmh = speed * 3.6;
  
  if (theme === 'gymbro') {
    // Gymbro: blood red gradient
    if (kmh < 5) return '#DC2626'; // Dark red - walking
    if (kmh < 10) return '#EF4444'; // Red - jogging
    if (kmh < 15) return '#F59E0B'; // Gold - running
    if (kmh < 20) return '#D97706'; // Amber - fast
    if (kmh < 30) return '#B91C1C'; // Deep red - cycling
    return '#991B1B'; // Very dark red
  }
  
  if (theme === 'gymgirl') {
    // Gymsis: purple-blue gradient
    if (kmh < 5) return '#A5B4FC'; // Light indigo
    if (kmh < 10) return '#818CF8'; // Medium indigo
    if (kmh < 15) return '#6D5DF6'; // Primary indigo
    if (kmh < 20) return '#4F46E5'; // Deep indigo
    if (kmh < 30) return '#3730A3'; // Dark indigo
    return '#1E3A8A'; // Midnight blue
  }
  
  // Default dark/light theme
  if (kmh < 5) return '#22c55e'; // Green - walking/slow
  if (kmh < 10) return '#84cc16'; // Lime - jogging
  if (kmh < 15) return '#eab308'; // Yellow - running
  if (kmh < 20) return '#f97316'; // Orange - fast running
  if (kmh < 30) return '#ef4444'; // Red - cycling speed
  return '#dc2626'; // Dark red - very fast
}

// ═══════════════════════════════════════════════════════════════
// LIVE HUD COMPONENT - Premium metrics overlay (theme-aware)
// ═══════════════════════════════════════════════════════════════

function LiveHUD({
  speed,
  elevation,
  distance,
  duration,
  elevationGain,
  calories,
  heading,
  isTracking,
  isPaused,
  isFullscreen,
  theme,
}: {
  speed?: number;
  elevation?: number;
  calories?: number;
  distance: number;
  duration: number;
  elevationGain?: number;
  heading?: number;
  isTracking: boolean;
  isPaused?: boolean;
  isFullscreen?: boolean;
  theme: AppTheme;
}) {
  const speedKmh = speed ? Math.round(speed * 3.6) : 0;
  const colors = getThemeColors(theme);
  const isGymbro = theme === 'gymbro';
  const isGymgirl = theme === 'gymgirl';
  const isDark = colors.isDark;
  
  // Theme-aware colors
  const primaryColor = colors.primary;
  const accentColor = colors.accent;
  const goldColor = colors.gold;
  const bgColor = colors.bgCard;
  const borderColor = colors.border;
  const textColor = colors.text;
  const mutedColor = colors.textMuted;
  
  // In non-fullscreen mode, show compact 3-card stats row (mobile friendly)
  if (!isFullscreen) {
    return (
      <motion.div
        initial={{ opacity: 0, y: -10 }}
        animate={{ opacity: 1, y: 0 }}
        className="absolute left-2 right-2 z-10 sm:left-3 sm:right-3"
        style={{ top: 'calc(8px + env(safe-area-inset-top, 0px))' }}
      >
        {/* Compact stats row - responsive */}
        <div className="flex gap-1.5 sm:gap-2 justify-center">
          {/* Elevation Card */}
          <div 
            className="flex-1 backdrop-blur-xl rounded-lg sm:rounded-xl border shadow-lg p-1.5 sm:p-2"
            style={{ 
              backgroundColor: bgColor,
              borderColor: borderColor,
              maxWidth: 'calc(50% - 3px)'
            }}
          >
            <div className="flex items-center gap-1 mb-0.5">
              <div 
                className="w-4 h-4 sm:w-5 sm:h-5 rounded flex items-center justify-center"
                style={{ backgroundColor: isGymbro ? `${colors.accent}20` : '#06b6d420' }}
              >
                <Mountain className="w-2.5 h-2.5 sm:w-3 sm:h-3" style={{ color: isGymbro ? colors.accent : '#06b6d4' }} />
              </div>
              <span className="text-[10px] sm:text-[11px] font-medium uppercase" style={{ color: mutedColor }}>Elev</span>
            </div>
            <div className="flex items-baseline gap-0.5">
              <span className="text-sm sm:text-base font-bold" style={{ color: textColor }}>{elevationGain ? Math.round(elevationGain) : 0}</span>
              <span className="text-[10px] sm:text-[11px]" style={{ color: mutedColor }}>m</span>
            </div>
          </div>
        </div>
      </motion.div>
    );
  }

  // Fullscreen mode - compact stats (theme-aware, mobile responsive)
  const displayElevGain = elevationGain || 0;
  const displayDistance = distance || 0;
  
  return (
    <motion.div
      initial={{ opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      className="absolute left-2 right-2 z-10 sm:left-3 sm:right-3"
      style={{ top: 'calc(8px + env(safe-area-inset-top, 0px))' }}
    >
      <div className="flex gap-1.5 sm:gap-2 justify-center flex-wrap">
        {/* Distance Card */}
        <div 
          className="flex-1 backdrop-blur-xl rounded-lg sm:rounded-xl border shadow-lg p-1.5 sm:p-2"
          style={{ backgroundColor: bgColor, borderColor: borderColor, maxWidth: '110px' }}
        >
          <div className="flex items-center gap-1 mb-0.5">
            <div className="w-4 h-4 sm:w-5 sm:h-5 rounded flex items-center justify-center" style={{ backgroundColor: `${accentColor}20` }}>
              <Route className="w-2.5 h-2.5 sm:w-3 sm:h-3" style={{ color: accentColor }} />
            </div>
            <span className="text-[10px] sm:text-[11px] font-medium uppercase" style={{ color: mutedColor }}>Dist</span>
          </div>
          <div className="flex items-baseline gap-0.5">
            <span className="text-base sm:text-lg font-bold" style={{ color: textColor }}>{formatDistance(displayDistance)}</span>
          </div>
        </div>

        {/* Speed Card */}
        <div 
          className="flex-1 backdrop-blur-xl rounded-lg sm:rounded-xl border shadow-lg p-1.5 sm:p-2"
          style={{ backgroundColor: bgColor, borderColor: borderColor, maxWidth: '110px' }}
        >
          <div className="flex items-center gap-1 mb-0.5">
            <div className="w-4 h-4 sm:w-5 sm:h-5 rounded flex items-center justify-center" style={{ backgroundColor: `${primaryColor}20` }}>
              <Gauge className="w-2.5 h-2.5 sm:w-3 sm:h-3" style={{ color: primaryColor }} />
            </div>
            <span className="text-[10px] sm:text-[11px] font-medium uppercase" style={{ color: mutedColor }}>Speed</span>
          </div>
          <div className="flex items-baseline gap-0.5">
            <span className="text-base sm:text-lg font-bold" style={{ color: textColor }}>{speedKmh}</span>
            <span className="text-[10px] sm:text-[11px]" style={{ color: mutedColor }}>km/h</span>
          </div>
        </div>
        
        {/* Elevation Card */}
        <div
          className="flex-1 backdrop-blur-xl rounded-lg sm:rounded-xl border shadow-lg p-1.5 sm:p-2"
          style={{ backgroundColor: bgColor, borderColor: borderColor, maxWidth: '110px' }}
        >
          <div className="flex items-center gap-1 mb-0.5">
            <div className="w-4 h-4 sm:w-5 sm:h-5 rounded flex items-center justify-center" style={{ backgroundColor: isGymbro ? `${colors.accent}20` : '#06b6d420' }}>
            <Mountain className="w-2.5 h-2.5 sm:w-3 sm:h-3" style={{ color: isGymbro ? colors.accent : '#06b6d4' }} />
            </div>
            <span className="text-[10px] sm:text-[11px] font-medium uppercase" style={{ color: mutedColor }}>Elev</span>
          </div>
          <div className="flex items-baseline gap-0.5">
            <span className="text-base sm:text-lg font-bold" style={{ color: textColor }}>{displayElevGain > 0 ? Math.round(displayElevGain) : 0}</span>
            <span className="text-[10px] sm:text-[11px]" style={{ color: mutedColor }}>m</span>
          </div>
        </div>

        {/* Calories Card */}
        <div 
          className="flex-1 backdrop-blur-xl rounded-lg sm:rounded-xl border shadow-lg p-1.5 sm:p-2"
          style={{ backgroundColor: bgColor, borderColor: borderColor, maxWidth: '110px' }}
        >
          <div className="flex items-center gap-1 mb-0.5">
            <div className="w-4 h-4 sm:w-5 sm:h-5 rounded flex items-center justify-center" style={{ backgroundColor: '#f9731620' }}>
              <Flame className="w-2.5 h-2.5 sm:w-3 sm:h-3" style={{ color: '#f97316' }} />
            </div>
            <span className="text-[10px] sm:text-[11px] font-medium uppercase" style={{ color: mutedColor }}>Cal</span>
          </div>
          <div className="flex items-baseline gap-0.5">
            <span className="text-base sm:text-lg font-bold" style={{ color: textColor }}>{calories ? Math.round(calories) : 0}</span>
            <span className="text-[10px] sm:text-[11px]" style={{ color: mutedColor }}>kcal</span>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

// ═══════════════════════════════════════════════════════════════
// LIVE TRACKING MAP COMPONENT
// ═══════════════════════════════════════════════════════════════

export function LiveTrackingMap({
  route: routeProp,
  currentPosition,
  gpsError,
  fusionEngineRef,
  isTracking = false,
  className,
  height = 300,
  showControls = true,
  showFollowingControls = true,
  defaultZoom = 15,
  onMapReady,
  totalDistance = 0,
  totalDuration = 0,
  elevationGain = 0,
  calories = 0,
  onFullscreenChange,
  isPaused = false,
  onPause,
  onResume,
  onStop,
}: LiveTrackingMapProps) {
  
  // Location permission guard — keeps asking until granted
  const locationGuard = usePermissionGuard('geolocation');

  // When location permission transitions to 'granted' (e.g., user granted it
  // in system settings and came back), reset gpsAttemptedRef so the map
  // can re-attempt GPS acquisition on the next render cycle.
  useEffect(() => {
    if (locationGuard.status === 'granted' && gpsAttemptedRef.current) {
      gpsAttemptedRef.current = false;
      // Also reset GPS status so the map knows to retry
      setGpsStatus('idle');
    }
  }, [locationGuard.status]);

  // Theme support - detect actual theme including gymbro/gymgirl
  const { theme } = useTheme();
  
  // Determine the actual app theme
  const getAppTheme = useCallback((): AppTheme => {
    if (typeof window === 'undefined') return 'light';
    const html = document.documentElement;
    if (html.classList.contains('gymbro')) return 'gymbro';
    if (html.classList.contains('gymgirl')) return 'gymgirl';
    if (html.classList.contains('dark')) return 'dark';
    return 'light';
  }, []);
  
  // Initialize theme synchronously to avoid race condition with map creation
  const [appTheme, setAppTheme] = useState<AppTheme>(() => {
    if (typeof window === 'undefined') return 'light';
    const html = document.documentElement;
    if (html.classList.contains('gymbro')) return 'gymbro';
    if (html.classList.contains('gymgirl')) return 'gymgirl';
    if (html.classList.contains('dark')) return 'dark';
    return 'light';
  });

  // Memoized theme colors to avoid unnecessary object recreation (F-LTM-4.10)
  const colors = useMemo(() => getThemeColors(appTheme), [appTheme]);
  const isDark = colors.isDark;
  
  // Update theme on change
  useEffect(() => {
    const updateTheme = () => setAppTheme(getAppTheme());
    updateTheme();
    
    // Observer for class changes on html element
    const observer = new MutationObserver(updateTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    
    return () => observer.disconnect();
  }, [getAppTheme]);
  
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<Map | null>(null);
  const positionMarkerRef = useRef<Marker | null>(null);
  const animationFrameRef = useRef<number | null>(null);
  const isInitializedRef = useRef(false);
  // Course-over-ground: bearing calculated from consecutive GPS positions
  // This is the most reliable heading source on web (no compass, GPS heading often null)
  const cogRef = useRef<number | null>(null);
  const prevPosForCogRef = useRef<{ lat: number; lon: number; timestamp: number } | null>(null);
  const gpsAttemptedRef = useRef(false);
  // Track style loaded state explicitly - map.isStyleLoaded() is unreliable
  const styleLoadedRef = useRef(false);
  // rAF throttle for route update effect (coalesce rapid GPS updates) (F-LTM-4.5)
  const routeUpdateRafRef = useRef<number | null>(null);
  // GPS retry timer cleanup (F-LTM-4.1)
  const gpsRetryTimerRef = useRef<NodeJS.Timeout | null>(null);
  // GPS watchPosition ID for cleanup
  const gpsWatchIdRef = useRef<number | null>(null);
  // Track isFollowing in ref for use inside rAF callbacks (F-LTM-4.15)
  const isFollowingRef = useRef(true);
  // Direction arrow container ref for heading rotation
  const directionArrowRef = useRef<HTMLDivElement | null>(null);
  // Device orientation heading (compass) - direct from sensor, separate from fusion engine
  const deviceHeadingRef = useRef<number | null>(null);
  // Device orientation event handler ref for cleanup
  const deviceOrientationHandlerRef = useRef<((e: DeviceOrientationEvent) => void) | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'acquiring' | 'acquired' | 'error'>('idle');
  const [sourcesReady, setSourcesReady] = useState(false);
  
  // Map state
  const [mapMode, setMapMode] = useState<MapMode>('north-up');
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isFollowing, setIsFollowing] = useState(true);
  // Keep isFollowingRef in sync for use inside rAF callbacks
  useEffect(() => { isFollowingRef.current = isFollowing; }, [isFollowing]);
  const [userPosition, setUserPosition] = useState<GeoPoint | null>(null);
  // Track isTracking in ref for GPS acquisition callbacks (avoids stale closure)
  const isTrackingRef = useRef(isTracking);
  useEffect(() => { isTrackingRef.current = isTracking; }, [isTracking]);

  // Local timer state for fullscreen mode - keeps duration ticking even when parent doesn't re-render
  const trackingStartRef = useRef<number | null>(null);
  const [localDuration, setLocalDuration] = useState(0);
  const [localSpeed, setLocalSpeed] = useState<number>(0);
  const [localElevation, setLocalElevation] = useState<number | undefined>(undefined);
  // Track local elevation gain (derived from altitude readings)
  const lastAltitudeRef = useRef<number | undefined>(undefined);
  const [localElevationGain, setLocalElevationGain] = useState<number>(0);

  // Anchor the wall-clock timer when tracking state changes
  // FIX: Don't gate behind totalDuration > 0 — use Date.now() when totalDuration is 0
  useEffect(() => {
    if (isTracking && !isPaused) {
      if (totalDuration > 0) {
        trackingStartRef.current = Date.now() - (totalDuration * 1000);
      } else {
        // Just started — anchor to now so timer begins ticking immediately
        trackingStartRef.current = Date.now();
      }
    } else {
      trackingStartRef.current = null;
    }
  }, [isTracking, isPaused, totalDuration]);

  useEffect(() => {
    if (!isTracking || isPaused || !trackingStartRef.current) return;
    const startRef = trackingStartRef.current; // capture for closure
    const interval = setInterval(() => {
      const elapsed = (Date.now() - startRef) / 1000;
      setLocalDuration(Math.max(0, elapsed));
      // Also read live speed/elevation from fusion engine
      if (fusionEngineRef?.current) {
        try {
          const state = fusionEngineRef.current.getInterpolatedState();
          if (state) {
            setLocalSpeed(state.speed || 0);
            setLocalElevation(state.altitude || undefined);
            // Compute local elevation gain from altitude delta
            const alt = state.altitude;
            if (alt != null && lastAltitudeRef.current != null && alt > lastAltitudeRef.current) {
              const gain = alt - lastAltitudeRef.current;
              // Only count gains > 0.5m to filter noise
              if (gain > 0.5) {
                setLocalElevationGain(prev => prev + gain);
              }
            }
            if (alt != null) lastAltitudeRef.current = alt;
          }
        } catch {}
      }
    }, 1000);
    return () => clearInterval(interval);
  }, [isTracking, isPaused]);

  // Track previous isTracking for resetting local elevation gain on stop
  const prevIsTrackingRef = useRef(isTracking);
  useEffect(() => {
    if (prevIsTrackingRef.current && !isTracking) {
      // Tracking stopped — schedule reset after render to avoid lint rule
      queueMicrotask(() => {
        setLocalElevationGain(0);
        lastAltitudeRef.current = undefined;
      });
    }
    prevIsTrackingRef.current = isTracking;
  }, [isTracking]);

  const route = routeProp;
  const points = route?.points || [];

  // Track previous theme to detect changes
  const prevThemeRef = useRef(appTheme);

  // Update map style when theme changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    
    // Only update if theme actually changed
    if (prevThemeRef.current !== appTheme) {
      prevThemeRef.current = appTheme;
      // Mark style as NOT loaded before switching - prevents stale route updates
      styleLoadedRef.current = false;
      queueMicrotask(() => setSourcesReady(false));
      map.setStyle(createMapStyle(appTheme));
    }
  }, [appTheme]);

  // ═══════════════════════════════════════════════════════════════
  // INITIALIZE MAP
  // ═══════════════════════════════════════════════════════════════

  // FIX 12: Ref to track current colors for styledata handler
  const colorsRef = useRef(colors);
  useEffect(() => { colorsRef.current = colors; }, [colors]);

  // FIX 9: Stabilize onMapReady with ref to prevent map teardown
  const onMapReadyRef = useRef(onMapReady);
  useEffect(() => { onMapReadyRef.current = onMapReady; }, [onMapReady]);

  useEffect(() => {
    if (!mapContainerRef.current || isInitializedRef.current) return;
    
    isInitializedRef.current = true;
    prevThemeRef.current = appTheme;

    // Get initial center from route data, localStorage, or use default
    let initialCenter: [number, number] = [9.5375, 33.8869]; // Default: Tunis
    let storedPosition: GeoPoint | null = null;
    
    // Priority 1: Use route data center if available (historical route view)
    if (!isTracking && points.length > 0) {
      const bounds = new maplibregl.LngLatBounds();
      points.forEach(p => bounds.extend([p.lon, p.lat]));
      initialCenter = bounds.getCenter().toArray();
    } else {
      // Priority 2: Use stored last-known position
      try {
        const stored = localStorage.getItem('progress-companion-last-position');
        if (stored) {
          const data = JSON.parse(stored);
          initialCenter = [data.lon, data.lat];
          storedPosition = { lat: data.lat, lon: data.lon };
        }
      } catch {
        // Ignore
      }
    }
    
    // Set initial state via microtask to avoid synchronous setState in effect
    queueMicrotask(() => {
      setIsLoading(true);
      setError(null);
      if (storedPosition && !isTracking) {
        setUserPosition(storedPosition);
        setGpsStatus('acquired');
      }
    });

    try {
      const map = new maplibregl.Map({
        container: mapContainerRef.current,
        style: createMapStyle(appTheme),
        center: initialCenter,
        zoom: defaultZoom,
        minZoom: 2,
        maxZoom: 18,
        attributionControl: false,
        trackResize: true,
        pitch: 0,
        bearing: 0,
      });

      // A slow raster tile must not block GPS, the marker, or the live camera.
      map.once('style.load', () => {
        setIsLoading(false);
        onMapReadyRef.current?.();
        
        // Guard: styledata handler may have already added these sources
        // (fires on both initial load AND after setStyle theme changes).
        if (map.getSource('route')) {
          // Sources already exist (added by styledata handler) — just mark ready
          styleLoadedRef.current = true;
          setSourcesReady(true);
        } else {

        // Add route source for trajectory line
        map.addSource('route', {
          type: 'geojson',
          data: {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'LineString',
              coordinates: [],
            },
          },
        });

        // Route glow layer (outer glow effect)
        map.addLayer({
          id: 'route-glow',
          type: 'line',
          source: 'route',
          paint: {
            'line-color': colors.primary,
            'line-width': 10,
            'line-blur': 5,
            'line-opacity': 0.3,
          },
        });

        // Main route line - thicker for visibility
        map.addLayer({
          id: 'route-line',
          type: 'line',
          source: 'route',
          paint: {
            'line-color': colors.primary,
            'line-width': 5,
          },
        });

        // Add source for speed-colored segments
        map.addSource('route-segments', {
          type: 'geojson',
          data: {
            type: 'FeatureCollection',
            features: [],
          },
        });

        // Speed-colored segments layer - thicker for visibility
        map.addLayer({
          id: 'route-segments-layer',
          type: 'line',
          source: 'route-segments',
          paint: {
            'line-color': ['get', 'color'],
            'line-width': 5,
          },
        });

        // Accuracy circle source - Uber-style large pulsing circle
        map.addSource('accuracy', {
          type: 'geojson',
          data: {
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: initialCenter,
            },
          } as any,
        });

        // Convert primary color to rgba for accuracy circle (theme-aware)
        const primaryR = parseInt(colors.primary.slice(1, 3), 16);
        const primaryG = parseInt(colors.primary.slice(3, 5), 16);
        const primaryB = parseInt(colors.primary.slice(5, 7), 16);
        
        // Uber-style accuracy circle - larger and more visible
        map.addLayer({
          id: 'accuracy-circle',
          type: 'circle',
          source: 'accuracy',
          paint: {
            'circle-radius': 60, // Larger default radius for better visibility
            'circle-color': `rgba(${primaryR}, ${primaryG}, ${primaryB}, 0.12)`,
            'circle-stroke-width': 2,
            'circle-stroke-color': `rgba(${primaryR}, ${primaryG}, ${primaryB}, 0.35)`,
          },
        });
        
        // Add outer glow ring for Uber-like effect
        map.addSource('accuracy-glow', {
          type: 'geojson',
          data: {
            type: 'Feature',
            geometry: {
              type: 'Point',
              coordinates: initialCenter,
            },
          } as any,
        });
        
        map.addLayer({
          id: 'accuracy-glow-circle',
          type: 'circle',
          source: 'accuracy-glow',
          paint: {
            'circle-radius': 100, // Even larger outer glow
            'circle-color': `rgba(${primaryR}, ${primaryG}, ${primaryB}, 0.05)`,
            'circle-stroke-width': 0,
          },
        });
        } // end else (sources created)

        // ═════════════════════════════════════════════════════════════════════════
        // PREMIUM POSITION MARKER - Compact & Elegant
        // Small, clean design like Uber/Google Maps navigation arrow
        // ═════════════════════════════════════════════════════════════════════════
        
        const el = document.createElement('div');
        el.style.visibility = isTrackingRef.current ? 'hidden' : 'visible';
        el.className = 'premium-position-marker';

        // Direction arrow container - small and elegant
        const directionContainer = document.createElement('div');
        directionContainer.className = 'direction-arrow-container';
        Object.assign(directionContainer.style, {
          position: 'relative',
          width: '28px',
          height: '28px',
          transition: 'transform 0.1s ease-out',
        });

        // Create canvas for the arrow
        const canvas = document.createElement('canvas');
        canvas.width = 56;
        canvas.height = 56;
        canvas.style.width = '28px';
        canvas.style.height = '28px';
        const ctx = canvas.getContext('2d');
        
        if (ctx) {
          ctx.clearRect(0, 0, 56, 56);
          
          // Subtle drop shadow
          ctx.save();
          ctx.shadowColor = 'rgba(0,0,0,0.25)';
          ctx.shadowBlur = 3;
          ctx.shadowOffsetY = 1;
          
          // Draw elegant arrow (pointing up/north)
          // Clean triangular arrow with rounded base
          ctx.beginPath();
          ctx.moveTo(28, 4);        // Top point
          ctx.lineTo(44, 40);       // Right bottom
          ctx.quadraticCurveTo(28, 34, 28, 34);  // Inner curve right
          ctx.quadraticCurveTo(28, 34, 12, 40);  // Inner curve left
          ctx.lineTo(28, 4);        // Back to top
          ctx.closePath();
          ctx.fillStyle = '#FFFFFF';
          ctx.fill();
          ctx.restore();
          
          // Inner colored arrow
          ctx.beginPath();
          ctx.moveTo(28, 8);        // Top point
          ctx.lineTo(40, 36);       // Right bottom
          ctx.quadraticCurveTo(28, 31, 28, 31);  // Inner curve
          ctx.quadraticCurveTo(28, 31, 16, 36);  // Inner curve
          ctx.lineTo(28, 8);        // Back to top
          ctx.closePath();
          ctx.fillStyle = colors.primary;
          ctx.fill();
        }

        directionContainer.appendChild(canvas);
        el.appendChild(directionContainer);

        // Inject CSS
        const styleEl = document.createElement('style');
        styleEl.textContent = `
          .premium-position-marker {
            pointer-events: none;
          }
        `;
        el.appendChild(styleEl);
        el.style.width = '28px';
        el.style.height = '28px';
        directionArrowRef.current = directionContainer;

        positionMarkerRef.current = new maplibregl.Marker({
          element: el,
          anchor: 'center',
          rotationAlignment: 'map',
          subpixelPositioning: true,
        })
          .setLngLat(initialCenter)
          .addTo(map);

        
        // Mark sources and style as ready - route can now be rendered
        styleLoadedRef.current = true;
        setSourcesReady(true);
      });

      // Re-add sources when style changes (setStyle destroys all sources/layers)
      map.on('styledata', () => {
        requestAnimationFrame(() => {
          if (map !== mapRef.current) return;
          if (!map.getSource('route')) {
            map.addSource('route', {
              type: 'geojson',
              data: { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [] } },
            });
            map.addLayer({ id: 'route-glow', type: 'line', source: 'route', paint: { 'line-color': colorsRef.current.primary, 'line-width': 10, 'line-blur': 5, 'line-opacity': 0.3 } });
            map.addLayer({ id: 'route-line', type: 'line', source: 'route', paint: { 'line-color': colorsRef.current.primary, 'line-width': 5 } });
            map.addSource('route-segments', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
            map.addLayer({ id: 'route-segments-layer', type: 'line', source: 'route-segments', paint: { 'line-color': ['get', 'color'], 'line-width': 5 } });
            map.addSource('accuracy', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'Point', coordinates: map.getCenter().toArray() } } as any });
            const pr = parseInt(colorsRef.current.primary.slice(1,3),16), pg = parseInt(colorsRef.current.primary.slice(3,5),16), pb = parseInt(colorsRef.current.primary.slice(5,7),16);
            // Uber-style larger accuracy circle
            map.addLayer({ id: 'accuracy-circle', type: 'circle', source: 'accuracy', paint: { 'circle-radius': 60, 'circle-color': `rgba(${pr},${pg},${pb},0.12)`, 'circle-stroke-width': 2, 'circle-stroke-color': `rgba(${pr},${pg},${pb},0.35)` } });
            // Outer glow ring
            map.addSource('accuracy-glow', { type: 'geojson', data: { type: 'Feature', geometry: { type: 'Point', coordinates: map.getCenter().toArray() } } as any });
            map.addLayer({ id: 'accuracy-glow-circle', type: 'circle', source: 'accuracy-glow', paint: { 'circle-radius': 100, 'circle-color': `rgba(${pr},${pg},${pb},0.05)`, 'circle-stroke-width': 0 } });
          }
          styleLoadedRef.current = true;
          setSourcesReady(true);
        });
      });

      map.on('error', (e) => {
        // Tile/AJAX/CORS errors are non-fatal — the map still works without background tiles.
        // MapLibre fires these for every failed tile request (CORS, 404, network timeout).
        // Only show "Failed to load map" for truly fatal initialization errors.
        const errorObj = (e as any)?.error || (e as any) || {};
        const errorType = String(errorObj.type || errorObj.status || '');
        const errorMsg = String(errorObj.message || '');
        const errorName = String(errorObj.name || '');
        
        // Non-fatal: tile loading, CORS, AJAX, network errors
        const isNonFatal = 
          errorType.includes('tile') || 
          errorType.includes('image') || 
          errorType.includes('raster') || 
          errorType.includes('404') ||
          errorType.includes('ajax') ||
          errorType.includes('fetch') ||
          errorName.includes('AJAXError') ||
          errorMsg.includes('Failed to fetch') ||
          errorMsg.includes('NetworkError') ||
          errorMsg.includes('CORS') ||
          errorMsg.includes('LoadError') ||
          errorMsg.includes('canceled');
        
        if (isNonFatal) {
          // Tile loading errors are non-fatal - map still works, just no background tiles
        } else {
          // Only log but don't show error UI — the map container and overlays still work
        }
        // Always mark loading as done so the UI isn't stuck
        setIsLoading(false);
      });

      map.on('dragstart', () => {
        if (!isTrackingRef.current) return;
        isFollowingRef.current = false;
        setIsFollowing(false);
      });

      mapRef.current = map;
    } catch (err) {
      queueMicrotask(() => {
        setError('Failed to initialize map');
        setIsLoading(false);
      });
    }

    return () => {
      if (animationFrameRef.current) {
        cancelAnimationFrame(animationFrameRef.current);
      }
      if (routeUpdateRafRef.current) {
        cancelAnimationFrame(routeUpdateRafRef.current);
      }
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        positionMarkerRef.current = null;
      }
      recentering.current = false;
      styleLoadedRef.current = false;
      isInitializedRef.current = false;
      gpsAttemptedRef.current = false;
      setSourcesReady(false);
    };
  }, [defaultZoom]);

  // ═══════════════════════════════════════════════════════════════
  // SMART GPS ACQUISITION - Immediate + Retry
  // ═══════════════════════════════════════════════════════════════

  useEffect(() => {
    // Skip GPS acquisition when:
    // 1. Already attempted
    // 2. Already have a user position (from stored position)
    // 3. Showing a historical route (not tracking, has route points) — use route bounds instead
    // 4. Actively tracking — animation loop handles position during tracking
    if (gpsAttemptedRef.current || userPosition) return;
    if (!isTracking && points.length > 0) return;
    if (isTracking) return; // Don't start own GPS when tracking — the tracking hook handles it
    
    const map = mapRef.current;
    if (!map || !styleLoadedRef.current) return;
    
    gpsAttemptedRef.current = true;
    
    // Set acquiring status via timeout to avoid direct setState in effect
    const statusTimer = setTimeout(() => setGpsStatus('acquiring'), 0);

    const acquireGPS = async () => {
      // Don't call locationGuard.request() here — it calls getCurrentPosition()
      // internally and can consume the browser's one-time permission prompt
      // opportunity on PWA. Instead, call getCurrentPosition() directly.
      // The map doesn't need the permission dialog — it just needs GPS data.
      // If permission is denied, the map shows "Location permission denied" inline.

      // Try to get position immediately with HIGH accuracy from the start
      if (navigator.geolocation) {
        // Single high-accuracy position for initial centering
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            // If tracking is now active, skip — animation loop handles positioning
            if (isTrackingRef.current) return;
            const lngLat: [number, number] = [pos.coords.longitude, pos.coords.latitude];
            map.jumpTo({ center: lngLat, zoom: defaultZoom });
            setUserPosition({
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
              heading: pos.coords.heading || 0,
              speed: pos.coords.speed || 0,
              elevation: pos.coords.altitude || undefined,
            });
            setGpsStatus('acquired');
            
            // Update marker
            if (positionMarkerRef.current) {
              positionMarkerRef.current.setLngLat(lngLat);
            }
            
            // Save for next time
            try {
              localStorage.setItem('progress-companion-last-position', JSON.stringify({
                lat: pos.coords.latitude,
                lon: pos.coords.longitude,
                timestamp: Date.now(),
              }));
            } catch {}
          },
          (err) => {
            if (err.code === err.PERMISSION_DENIED) {
              setGpsStatus('error');
              setError('Location permission denied');
            } else {
              // Retry after delay - track timer for cleanup on unmount (F-LTM-4.1)
              if (gpsRetryTimerRef.current) clearTimeout(gpsRetryTimerRef.current);
              gpsRetryTimerRef.current = setTimeout(() => {
                gpsAttemptedRef.current = false;
                gpsRetryTimerRef.current = null;
              }, 3000);
            }
          },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
        );

        // Also start continuous watchPosition for live location updates
        const watchId = navigator.geolocation.watchPosition(
          (pos) => {
            // If tracking is now active, skip — animation loop handles positioning
            if (isTrackingRef.current) return;
            const lngLat: [number, number] = [pos.coords.longitude, pos.coords.latitude];
            
            // Only pan if user is in follow mode
            if (isFollowingRef.current) {
              map.panTo(lngLat, { duration: 500 });
            }
            setUserPosition({
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              accuracy: pos.coords.accuracy,
              heading: pos.coords.heading || 0,
              speed: pos.coords.speed || 0,
              elevation: pos.coords.altitude || undefined,
            });
            setGpsStatus('acquired');
            
            if (positionMarkerRef.current) {
              positionMarkerRef.current.setLngLat(lngLat);
              
              // Rotate the direction arrow based on heading (non-tracking mode)
              // On web: device compass unavailable, use CoG as fallback
              const heading = pos.coords.heading;
              const arrowHeading = deviceHeadingRef.current ?? cogRef.current ?? heading;
              if (arrowHeading != null && !isNaN(arrowHeading)) {
                const markerEl = positionMarkerRef.current.getElement();
                if (markerEl) {
                  const directionEl = markerEl.querySelector('.direction-arrow-container') as HTMLDivElement;
                  if (directionEl) {
                    directionEl.style.transform = `rotate(${arrowHeading}deg)`;
                  }
                }
              }
            }
            
            // Update CoG from consecutive positions for non-tracking mode too
            const cogNow = Date.now();
            const cogPrev = prevPosForCogRef.current;
            if (cogPrev) {
              const cogDt = cogNow - cogPrev.timestamp;
              const cogDistM = Math.sqrt(
                Math.pow((pos.coords.latitude - cogPrev.lat) * 111000, 2) +
                Math.pow((pos.coords.longitude - cogPrev.lon) * 111000 * Math.cos(cogPrev.lat * Math.PI / 180), 2)
              );
              if (cogDt > 500 && cogDistM > 2) {
                const rawBearing = calculateBearing(cogPrev.lat, cogPrev.lon, pos.coords.latitude, pos.coords.longitude);
                if (cogRef.current === null) {
                  cogRef.current = rawBearing;
                } else {
                  cogRef.current = smoothAngleTransition(cogRef.current, rawBearing, 0.4);
                }
                prevPosForCogRef.current = { lat: pos.coords.latitude, lon: pos.coords.longitude, timestamp: cogNow };
              }
            } else {
              prevPosForCogRef.current = { lat: pos.coords.latitude, lon: pos.coords.longitude, timestamp: cogNow };
            }
            
            // Update accuracy circle
            const accuracySource = map.getSource('accuracy') as GeoJSONSource;
            if (accuracySource) {
              accuracySource.setData({
                type: 'Feature',
                geometry: { type: 'Point', coordinates: lngLat },
              } as any);
            }
            
            // Save position for next time
            try {
              localStorage.setItem('progress-companion-last-position', JSON.stringify({
                lat: pos.coords.latitude,
                lon: pos.coords.longitude,
                timestamp: Date.now(),
              }));
            } catch {}
          },
          () => {}, // Ignore watch errors
          { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 }
        );
        
        // Store watch ID for cleanup
        gpsWatchIdRef.current = watchId;
      }
    };

    acquireGPS();
    
    return () => {
      clearTimeout(statusTimer);
      if (gpsRetryTimerRef.current) {
        clearTimeout(gpsRetryTimerRef.current);
        gpsRetryTimerRef.current = null;
      }
      if (gpsWatchIdRef.current !== null) {
        navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        gpsWatchIdRef.current = null;
      }
    };
  }, [isLoading, defaultZoom, isTracking, points.length, locationGuard.status]);

  // ═══════════════════════════════════════════════════════════════
  // UPDATE ROUTE WITH SPEED-COLORED SEGMENTS
  // ═══════════════════════════════════════════════════════════════

  useEffect(() => {
    const map = mapRef.current;
    
    // Wait for sources and style to be ready, and have points to render
    if (!sourcesReady || !map || !styleLoadedRef.current || points.length === 0) {
      return;
    }

    // Throttle with rAF to coalesce rapid GPS updates into a single frame (F-LTM-4.5)
    if (routeUpdateRafRef.current) cancelAnimationFrame(routeUpdateRafRef.current);
    
    routeUpdateRafRef.current = requestAnimationFrame(() => {
      // Update basic route line
      const coordinates = points.map(p => [p.lon, p.lat] as [number, number]);

      const source = map.getSource('route') as GeoJSONSource;
      if (source) {
        source.setData({
          type: 'Feature',
          properties: {},
          geometry: {
            type: 'LineString',
            coordinates,
          },
        });
      } else {
        // Route source not yet ready
      }

      // Create speed-colored segments
      const segmentsSource = map.getSource('route-segments') as GeoJSONSource;
      if (segmentsSource && points.length > 1) {
        const features: GeoJSON.Feature[] = [];
        
        for (let i = 1; i < points.length; i++) {
          const prev = points[i - 1];
          const curr = points[i];
          
          // Calculate speed for this segment
          const speed = curr.speed ?? 
            (prev.timestamp && curr.timestamp 
              ? Math.sqrt(
                  Math.pow((curr.lat - prev.lat) * 111000, 2) + 
                  Math.pow((curr.lon - prev.lon) * 111000 * Math.cos(prev.lat * Math.PI / 180), 2)
                ) / ((curr.timestamp - prev.timestamp) / 1000)
              : 5); // Default 5 m/s
          
          const color = getSpeedColor(speed, appTheme);
          
          features.push({
            type: 'Feature',
            properties: { color },
            geometry: {
              type: 'LineString',
              coordinates: [[prev.lon, prev.lat], [curr.lon, curr.lat]],
            },
          });
        }
        
        segmentsSource.setData({
          type: 'FeatureCollection',
          features,
        });
      }

      // Only a saved route owns the viewport. Live updates draw the trail only.
      if (isTracking) return;
      if (coordinates.length === 1) {
        map.jumpTo({ center: coordinates[0], zoom: 15 });
      } else {
        const bounds = new maplibregl.LngLatBounds();
        coordinates.forEach(coord => bounds.extend(coord));
        map.fitBounds(bounds, { padding: 80, maxZoom: 16, duration: 0 });
      }
    });

    return () => {
      if (routeUpdateRafRef.current) {
        cancelAnimationFrame(routeUpdateRafRef.current);
      }
    };
  }, [points, isTracking, appTheme, sourcesReady]);

  // ═══════════════════════════════════════════════════════════════
  // HIDE/SHOW POSITION MARKER based on tracking state
  // ═══════════════════════════════════════════════════════════════

  useEffect(() => {
    const marker = positionMarkerRef.current;
    if (!marker) return;
    
    // Show marker when tracking OR when we have a user position (pre-workout)
    // Only hide for post-workout route viewing (has route points but not tracking)
    const isPostWorkoutView = !isTracking && points.length > 0;
    const shouldShow = !isPostWorkoutView;

    const trySetVisibility = () => {
      const markerEl = marker.getElement();
      if (markerEl) {
        markerEl.style.display = shouldShow ? 'block' : 'none';
        return true;
      }
      return false;
    };

    // Try immediately first
    if (!trySetVisibility()) {
      // getElement() can return null after theme changes (setStyle re-adds sources)
      // Retry via requestAnimationFrame to wait for DOM to settle
      let attempts = 0;
      const maxAttempts = 5;
      const retry = () => {
        if (attempts >= maxAttempts) return;
        attempts++;
        if (!trySetVisibility()) {
          requestAnimationFrame(retry);
        }
      };
      requestAnimationFrame(retry);
    }
  }, [isTracking, points.length, sourcesReady]);

  // ═══════════════════════════════════════════════════════════════
  // SMOOTH POSITION TRACKING
  // ═══════════════════════════════════════════════════════════════

  const latestFix = useRef(currentPosition);
  useEffect(() => { latestFix.current = currentPosition; }, [currentPosition]);
  const motionRef = useRef<Motion | null>(null);
  const recentering = useRef(false);

  useEffect(() => {
    if (!isTracking) {
      motionRef.current = null;
      cogRef.current = null;
      prevPosForCogRef.current = null;
      return;
    }
    if (!sourcesReady || isPaused) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    let lastHalo = -Infinity;
    let haloDirty = true;
    let haloZoom = -1;
    let lastDrawn: { lat: number; lon: number } | null = null;
    let lastHeading = -1;
    let lastFix: GeoPoint | null = null;

    const animate = (time: number) => {
      animationFrameRef.current = requestAnimationFrame(animate);
      const map = mapRef.current;
      const marker = positionMarkerRef.current;
      if (!map || !marker || !styleLoadedRef.current) return;
      const fused = fusionEngineRef?.current?.getCurrentState();
      const fix = latestFix.current;
      const pos: GeoPoint | null | undefined = validFix(fused) ? {
        lat: fused.lat, lon: fused.lon, heading: fused.heading, speed: fused.speed,
        elevation: fused.altitude, accuracy: fix?.accuracy, timestamp: fused.timestamp,
      } : fix;
      if (!validFix(pos)) return;

      if (!lastFix || lastFix.lat !== pos.lat || lastFix.lon !== pos.lon ||
          lastFix.timestamp !== pos.timestamp || lastFix.accuracy !== pos.accuracy) {
        if (!motionRef.current || motionRef.current.to.lat !== pos.lat || motionRef.current.to.lon !== pos.lon) {
          motionRef.current = retarget(motionRef.current, pos, time, reduced.matches);
        }
        lastFix = pos;
        haloDirty = true;
        marker.getElement().style.visibility = 'visible';
        setGpsStatus('acquired');
        setUserPosition(pos);
        // ── Course-over-ground (CoG) calculation ──────────────────
        // Compute bearing from consecutive positions. This is the most
        // reliable heading source on web where DeviceOrientation is
        // unavailable and GPS heading is frequently null.
        const cogNow = Date.now();
        const prev = prevPosForCogRef.current;
        if (prev) {
          const cogDt = cogNow - prev.timestamp;
          // Need at least 0.5s between samples and meaningful distance (>2m)
          const distM = Math.sqrt(
            Math.pow((pos.lat - prev.lat) * 111000, 2) +
            Math.pow((pos.lon - prev.lon) * 111000 * Math.cos(prev.lat * Math.PI / 180), 2)
          );
          if (cogDt > 500 && distM > 2) {
            const rawBearing = calculateBearing(prev.lat, prev.lon, pos.lat, pos.lon);
            if (cogRef.current === null) {
              cogRef.current = rawBearing;
            } else {
              // Smooth the CoG to avoid jitter
              cogRef.current = smoothAngleTransition(cogRef.current, rawBearing, 0.4);
            }
            prevPosForCogRef.current = { lat: pos.lat, lon: pos.lon, timestamp: cogNow };
          }
        } else {
          prevPosForCogRef.current = { lat: pos.lat, lon: pos.lon, timestamp: cogNow };
        }
      }

      if (!motionRef.current) return;
      const point = sample(motionRef.current, time);
      const lngLat: [number, number] = [point.lon, point.lat];
      const moved = lastDrawn?.lat !== point.lat || lastDrawn?.lon !== point.lon;
      if (moved) marker.setLngLat(lngLat);
      const heading = deviceHeadingRef.current ?? cogRef.current ?? pos.heading ?? 0;
      const turned = Number.isFinite(heading) && Math.abs(lastHeading - heading) > 0.5;
      if (turned && directionArrowRef.current) {
        directionArrowRef.current.style.transform = 'rotate(' + heading + 'deg)';
        lastHeading = heading;
      }

      // Move the marker and camera on the same clock. A separate pan or
      // rotate animation would cancel the preceding camera transition.
      if (isFollowingRef.current && !recentering.current && !map.isZooming() &&
          (moved || (turned && mapMode === 'heading-up'))) {
        map.jumpTo({ center: lngLat, bearing: mapMode === 'heading-up' ? Math.max(0, lastHeading) : 0 });
      }
      lastDrawn = point;

      // Avoid invalidating the MapLibre style every frame.
      if (moved || map.getZoom() !== haloZoom) haloDirty = true;
      if (haloDirty && time - lastHalo >= 200) {
        haloDirty = false;
        haloZoom = map.getZoom();
        lastHalo = time;
        const scale = 78271.52 * Math.cos(point.lat * Math.PI / 180) / 2 ** map.getZoom();
        const radius = Math.max(6, Math.min(200, (pos.accuracy || 30) / scale));
        for (const id of ['accuracy', 'accuracy-glow']) {
          const source = map.getSource(id) as GeoJSONSource | undefined;
          if (!source || !map.getLayer(id + '-circle')) continue;
          source.setData({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: lngLat } });
          map.setPaintProperty(id + '-circle', 'circle-radius', id === 'accuracy' ? radius : radius * 1.6);
        }
      }
    };
    animationFrameRef.current = requestAnimationFrame(animate);
    return () => {
      if (animationFrameRef.current !== null) cancelAnimationFrame(animationFrameRef.current);
    };
  }, [isTracking, isPaused, sourcesReady, fusionEngineRef, mapMode]);

  // ═══════════════════════════════════════════════════════════════
  // DEVICE ORIENTATION - Compass heading for direction arrow
  // This provides real-time compass heading that rotates the arrow
  // even when GPS heading is null (walking slowly, standing still).
  // Also feeds into the fusion engine for heading-up map rotation.
  // ═══════════════════════════════════════════════════════════════

  useEffect(() => {
    if (!isTracking) {
      // Clear device heading when not tracking
      deviceHeadingRef.current = null;
      return;
    }

    // Smoothed compass heading to reduce jitter
    let smoothCompassHeading: number | null = null;

    const handleOrientation = (event: DeviceOrientationEvent) => {
      // Use webkitCompassHeading on iOS (more reliable), alpha on Android
      let heading: number | null = null;

      if ('webkitCompassHeading' in event) {
        // iOS: webkitCompassHeading is already in degrees from North, clockwise
        heading = (event as any).webkitCompassHeading;
      } else if (event.alpha !== null) {
        // Android/Standard: alpha is 0-360, but for compass heading
        // we need to adjust based on screen orientation
        const alpha = event.alpha;
        // Check if absolute orientation is available (means compass is calibrated)
        if (event.absolute || (event.beta !== null && event.gamma !== null)) {
          // Convert alpha to compass heading
          // alpha: 0 = North on absolute devices, but on relative devices it's different
          // For most Android devices, compass heading = (360 - alpha) % 360
          heading = (360 - alpha!) % 360;
          
          // Adjust for screen orientation
          const screenOrientation = (screen.orientation?.angle ?? 0);
          heading = (heading + screenOrientation) % 360;
        }
      }

      if (heading !== null && !isNaN(heading)) {
        // Smooth the compass reading to reduce jitter
        if (smoothCompassHeading === null) {
          smoothCompassHeading = heading;
        } else {
          // Handle angle wraparound for smooth interpolation
          let diff = heading - smoothCompassHeading;
          if (diff > 180) diff -= 360;
          if (diff < -180) diff += 360;
          // Responsive smoothing - 30% step for quick response with some dampening
          smoothCompassHeading = (smoothCompassHeading + diff * 0.3 + 360) % 360;
        }
        deviceHeadingRef.current = smoothCompassHeading;
      }
    };

    // Request permission on iOS 13+ (requires user gesture context)
    const requestIOSPermission = async () => {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
        try {
          const response = await (DeviceOrientationEvent as any).requestPermission();
          if (response === 'granted') {
            window.addEventListener('deviceorientation', handleOrientation, true);
          }
        } catch {
          // Permission denied or not available
        }
      } else {
        // Non-iOS or older iOS - just add the listener
        window.addEventListener('deviceorientation', handleOrientation, true);
      }
    };

    requestIOSPermission();

    // Also feed compass heading into fusion engine for heading-up mode
    const feedCompassToEngine = () => {
      if (fusionEngineRef?.current && deviceHeadingRef.current !== null) {
        const engine = fusionEngineRef.current;
        // Use the compass heading to update the engine's filtered heading
        // This ensures heading-up mode works even without GPS heading
        const imuReading: import('@/lib/gps-fusion-engine').IMUReading = {
          accelerationX: 0,
          accelerationY: 0,
          accelerationZ: 0,
          rotationAlpha: deviceHeadingRef.current !== null ? (360 - deviceHeadingRef.current) % 360 : 0,
          rotationBeta: 0,
          rotationGamma: 0,
          timestamp: Date.now(),
        };
        engine.processIMU(imuReading);
      }
    };

    // Feed compass to engine at a reasonable rate
    const compassFeedInterval = setInterval(feedCompassToEngine, 200);

    deviceOrientationHandlerRef.current = handleOrientation;

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
      deviceHeadingRef.current = null;
      smoothCompassHeading = null;
      if (deviceOrientationHandlerRef.current) {
        deviceOrientationHandlerRef.current = null;
      }
      clearInterval(compassFeedInterval);
    };
  }, [isTracking, fusionEngineRef]);

  // ═══════════════════════════════════════════════════════════════
  // DEVICE ORIENTATION - Always-on compass for pre-workout arrow rotation
  // This keeps the direction arrow rotating even before starting a workout.
  // The tracking-mode listener above feeds into the fusion engine for full tracking.
  // ═══════════════════════════════════════════════════════════════

  useEffect(() => {
    // If tracking is active, the tracking-mode listener handles everything
    if (isTracking) return;

    let smoothCompassHeading: number | null = null;

    const handleOrientation = (event: DeviceOrientationEvent) => {
      let heading: number | null = null;

      if ('webkitCompassHeading' in event) {
        heading = (event as any).webkitCompassHeading;
      } else if (event.alpha !== null && (event.absolute || (event.beta !== null && event.gamma !== null))) {
        const alpha = event.alpha;
        heading = (360 - alpha!) % 360;
        const screenOrientation = (screen.orientation?.angle ?? 0);
        heading = (heading + screenOrientation) % 360;
      }

      if (heading !== null && !isNaN(heading)) {
        if (smoothCompassHeading === null) {
          smoothCompassHeading = heading;
        } else {
          let diff = heading - smoothCompassHeading;
          if (diff > 180) diff -= 360;
          if (diff < -180) diff += 360;
          smoothCompassHeading = (smoothCompassHeading + diff * 0.3 + 360) % 360;
        }
        deviceHeadingRef.current = smoothCompassHeading;
      }
    };

    // Request permission on iOS 13+
    if (typeof DeviceOrientationEvent !== 'undefined' && typeof (DeviceOrientationEvent as any).requestPermission === 'function') {
      (DeviceOrientationEvent as any).requestPermission().then((response: string) => {
        if (response === 'granted') {
          window.addEventListener('deviceorientation', handleOrientation, true);
        }
      }).catch(() => {});
    } else {
      window.addEventListener('deviceorientation', handleOrientation, true);
    }

    return () => {
      window.removeEventListener('deviceorientation', handleOrientation, true);
      if (!isTracking) {
        deviceHeadingRef.current = null;
      }
    };
  }, [isTracking]);

  // ═══════════════════════════════════════════════════════════════
  // ONLINE/OFFLINE DETECTION
  // ═══════════════════════════════════════════════════════════════

  useEffect(() => {
    const checkOnline = () => setIsOnline(navigator.onLine);
    checkOnline();
    window.addEventListener('online', checkOnline);
    window.addEventListener('offline', checkOnline);
    return () => {
      window.removeEventListener('online', checkOnline);
      window.removeEventListener('offline', checkOnline);
    };
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // CENTER ON USER POSITION
  // ═══════════════════════════════════════════════════════════════

  const handleRecenter = useCallback(() => {
    const map = mapRef.current;
    if (!map) return;
    isFollowingRef.current = true;
    setIsFollowing(true);
    if (!userPosition) return;
    map.stop();
    recentering.current = true;
    map.once('moveend', () => {
      recentering.current = false;
      const marker = positionMarkerRef.current;
      if (marker && isFollowingRef.current && mapRef.current === map)
        map.jumpTo({ center: marker.getLngLat() });
    });
    map.easeTo({ center: [userPosition.lon, userPosition.lat], duration: 380 });
  }, [userPosition]);

  // Handle fullscreen toggle with callback
  const handleFullscreenToggle = useCallback(() => {
    const newFullscreen = !isFullscreen;
    setIsFullscreen(newFullscreen);
    onFullscreenChange?.(newFullscreen);
  }, [isFullscreen, onFullscreenChange]);

  // Handle escape key to exit fullscreen
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
        onFullscreenChange?.(false);
      }
    };
    
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isFullscreen, onFullscreenChange]);

  // ═══════════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════════

  const heightStyle = isFullscreen ? '100vh' : typeof height === 'number' ? `${height}px` : height;

  return (
    <div
      ref={mapContainerRef}
      className={cn(
        "relative overflow-hidden rounded-2xl block",
        isFullscreen && "fixed inset-0 z-[100] rounded-none",
        className
      )}
      style={{ height: heightStyle, width: isFullscreen ? '100vw' : '100%', backgroundColor: colors.bg }}
      role="img"
      aria-label="Live tracking map"
    >
      {/* Loading overlay */}
      <AnimatePresence>
        {isLoading && (
          <motion.div
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 flex items-center justify-center z-20"
            style={{ backgroundColor: colors.bg }}
          >
            <div className="flex flex-col items-center gap-4">
              <div className="relative">
                <div 
                  className="w-16 h-16 rounded-full border-4 animate-spin"
                  style={{ borderColor: colors.border, borderTopColor: colors.primary }}
                />
                <MapPin className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-6 h-6" style={{ color: colors.primary }} />
              </div>
              <span className="text-sm font-medium" style={{ color: colors.textMuted }}>Loading map...</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* GPS Status Indicator - Premium Glass Style (theme-aware) */}
      <AnimatePresence>
        {!isLoading && (isTracking ? gpsStatus !== 'acquired' || gpsError : gpsStatus === 'acquiring') && (
          <motion.div
            initial={{ opacity: 0, y: -20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            className="absolute top-3 left-1/2 -translate-x-1/2 z-10"
          >
            <div 
              className="flex items-center gap-3 px-5 py-2.5 rounded-full backdrop-blur-xl border shadow-xl"
              style={{ backgroundColor: colors.bgCard, borderColor: colors.border }}
            >
              <div className="relative">
                <div className="w-4 h-4 rounded-full animate-ping absolute" style={{ backgroundColor: `${colors.primary}40` }} />
                <div className="w-4 h-4 rounded-full relative" style={{ backgroundColor: colors.primary }} />
              </div>
              <span className="text-sm font-medium" style={{ color: colors.text }}>{gpsError || 'Finding your location...'}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* LIVE HUD - Only shows in fullscreen mode during tracking */}
      {isFullscreen && isTracking && (
        <LiveHUD
          speed={localSpeed}
          elevation={localElevation}
          distance={totalDistance}
          duration={localDuration || totalDuration}
          elevationGain={elevationGain || localElevationGain || 0}
          calories={calories}
          heading={userPosition?.heading}
          isTracking={isTracking}
          isPaused={isPaused}
          isFullscreen={isFullscreen}
          theme={appTheme}
        />
      )}

      {/* Top Right: Connection Status - only when not tracking (HUD is shown instead) */}
      {!isTracking && (
        <div className="absolute top-2 left-2 z-10 sm:top-3 sm:left-3">
          <div 
            className="flex items-center gap-2 px-3 py-2 rounded-xl backdrop-blur-xl border shadow-lg transition-all"
            style={{ 
              backgroundColor: isOnline ? `${colors.accent}20` : `${colors.gold}20`,
              borderColor: isOnline ? `${colors.accent}40` : `${colors.gold}40`,
              color: isOnline ? colors.accent : colors.gold
            }}
          >
            {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
            <span className="text-xs font-semibold">{isOnline ? "Online" : "Offline"}</span>
          </div>
        </div>
      )}

      {/* Top Right: Control Buttons - Theme-aware Glass */}
      {showFollowingControls && (
        <div className={cn("absolute right-2 flex flex-col gap-2 z-10 sm:right-3")}
          style={{ top: isFullscreen ? 'calc(64px + env(safe-area-inset-top, 0px))' : 'calc(8px + env(safe-area-inset-top, 0px))' }}
        >
          {/* Compass Mode */}
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => setMapMode(prev => prev === 'north-up' ? 'heading-up' : 'north-up')}
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center transition-all backdrop-blur-xl border shadow-lg"
            style={{ 
              backgroundColor: mapMode === 'heading-up' ? colors.primary : colors.bgCard,
              borderColor: mapMode === 'heading-up' ? `${colors.primary}80` : colors.border,
              color: mapMode === 'heading-up' ? '#ffffff' : colors.text
            }}
            title={mapMode === 'north-up' ? 'Heading-up mode' : 'North-up mode'}
          >
            <Compass className={cn("w-4 h-4 sm:w-5 sm:h-5", mapMode === 'heading-up' && "animate-spin")} style={{ animationDuration: '3s' }} />
          </motion.button>

          {/* Follow Position */}
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={() => {
              if (!isFollowing) return handleRecenter();
              isFollowingRef.current = false;
              setIsFollowing(false);
              mapRef.current?.stop();
            }}
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center transition-all backdrop-blur-xl border shadow-lg"
            style={{ 
              backgroundColor: isFollowing ? colors.primary : colors.bgCard,
              borderColor: isFollowing ? `${colors.primary}80` : colors.border,
              color: isFollowing ? '#ffffff' : colors.text
            }}
            title={isFollowing ? 'Stop following' : 'Follow position'}
          >
            <Locate className="w-4 h-4 sm:w-5 sm:h-5" />
          </motion.button>

          {/* Fullscreen */}
          <motion.button
            whileTap={{ scale: 0.9 }}
            onClick={handleFullscreenToggle}
            className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl flex items-center justify-center transition-all backdrop-blur-xl border shadow-lg"
            style={{ 
              backgroundColor: colors.bgCard,
              borderColor: colors.border,
              color: colors.text
            }}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4 sm:w-5 sm:h-5" /> : <Maximize2 className="w-4 h-4 sm:w-5 sm:h-5" />}
          </motion.button>
        </div>
      )}

      {/* Embedded Workout Controls - Floating on top of fullscreen map */}
      {isFullscreen && isTracking && (
        <motion.div
          initial={{ opacity: 0, y: 30 }}
          animate={{ opacity: 1, y: 0 }}
          className="absolute left-4 right-4 z-[200]"
          style={{ 
            bottom: 'max(24px, calc(env(safe-area-inset-bottom, 16px) + 24px))'
          }}
        >
          {/* Timer display - no background */}
          <div className="text-center mb-4">
            <div
              className="text-5xl font-bold tabular-nums"
              style={{
                color: colors.text,
                textShadow: isDark
                  ? '0 2px 8px rgba(0,0,0,0.8), 0 1px 3px rgba(0,0,0,0.6)'
                  : '0 2px 8px rgba(255,255,255,0.9), 0 1px 3px rgba(255,255,255,0.7), 0 0 1px rgba(0,0,0,0.3)',
              }}
            >
              {formatDuration(localDuration || totalDuration)}
            </div>
          </div>
          
          {/* Control Buttons - no container, just floating */}
          <div className="flex gap-3 justify-center">
            {/* Main Control Button */}
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={isPaused ? onResume : onPause}
              className="h-16 px-8 rounded-full font-semibold text-lg flex items-center justify-center gap-2 shadow-2xl"
              style={{ 
                backgroundColor: isPaused ? colors.primary : colors.gold,
                color: '#ffffff'
              }}
            >
              {isPaused ? (
                <>
                  <Play className="w-6 h-6" />
                  Resume
                </>
              ) : (
                <>
                  <Pause className="w-6 h-6" />
                  Pause
                </>
              )}
            </motion.button>

            {/* Stop Button */}
            <motion.button
              whileTap={{ scale: 0.95 }}
              onClick={onStop}
              className="w-16 h-16 rounded-full flex items-center justify-center shadow-2xl"
              style={{ backgroundColor: '#ef4444' }}
            >
              <Square className="w-6 h-6 text-white" fill="currentColor" />
            </motion.button>
          </div>
        </motion.div>
      )}

      {/* Speed Legend - Shows when tracking in fullscreen mode (theme-aware) */}
      {isFullscreen && isTracking && points.length > 1 && (
        <div className="absolute bottom-2 left-2 z-10 sm:bottom-3 sm:left-3">
          <div 
            className="flex items-center gap-2 px-2 sm:px-3 py-1.5 sm:py-2 rounded-xl backdrop-blur-xl border shadow-lg"
            style={{ backgroundColor: colors.bgCard, borderColor: colors.border }}
          >
            <span className="text-[10px] sm:text-[11px] uppercase font-medium" style={{ color: colors.textMuted }}>Speed</span>
            <div className="flex items-center gap-0.5 sm:gap-1">
              <div className="w-3 h-1.5 sm:w-4 sm:h-2 rounded-sm" style={{ background: getSpeedColor(3, appTheme) }} />
              <div className="w-3 h-1.5 sm:w-4 sm:h-2 rounded-sm" style={{ background: getSpeedColor(8, appTheme) }} />
              <div className="w-3 h-1.5 sm:w-4 sm:h-2 rounded-sm" style={{ background: getSpeedColor(15, appTheme) }} />
              <div className="w-3 h-1.5 sm:w-4 sm:h-2 rounded-sm" style={{ background: getSpeedColor(22, appTheme) }} />
              <div className="w-3 h-1.5 sm:w-4 sm:h-2 rounded-sm" style={{ background: getSpeedColor(35, appTheme) }} />
            </div>
            <span className="text-[10px] sm:text-[11px]" style={{ color: colors.textMuted }}>slow → fast</span>
          </div>
        </div>
      )}

      {/* Recenter Button - Shows when user pans away (theme-aware) */}
      <AnimatePresence>
        {!isFollowing && userPosition && (
          <motion.button
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            onClick={handleRecenter}
            className="absolute bottom-32 sm:bottom-36 left-1/2 -translate-x-1/2 z-10 flex items-center gap-2 px-3 sm:px-4 py-2 sm:py-2.5 rounded-full font-medium shadow-lg transition-colors"
            style={{ 
              backgroundColor: colors.primary,
              color: '#ffffff'
            }}
          >
            <Crosshair className="w-3 h-3 sm:w-4 sm:h-4" />
            <span className="text-xs sm:text-sm">Recenter</span>
          </motion.button>
        )}
      </AnimatePresence>

      {/* Error Message */}
      <AnimatePresence>
        {error && (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="absolute bottom-16 sm:bottom-20 left-2 sm:left-3 right-2 sm:right-3 z-10"
          >
            <div 
              className="flex items-center gap-3 px-3 sm:px-4 py-2.5 sm:py-3 rounded-xl backdrop-blur-xl border"
              style={{ 
                backgroundColor: `${colors.primary}20`,
                borderColor: `${colors.primary}40`,
                color: colors.primary
              }}
            >
              <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 flex-shrink-0" />
              <span className="text-xs sm:text-sm font-medium">{error}</span>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* MapLibre default controls styling override */}
      <style jsx global>{`
        .maplibregl-ctrl-group {
          display: none !important;
        }
        .maplibregl-ctrl-attrib {
          display: none !important;
        }
      `}</style>

      {/* Location permission denied — non-blocking banner overlay on the map.
          No more blocking dialog! The map loads, and this banner gives the
          user a "Grant Permission" button to retry, plus platform-specific
          instructions. */}
      <AnimatePresence>
        {(locationGuard.status === 'denied' || locationGuard.status === 'permanently_denied') && (
          <motion.div
            className="absolute inset-0 z-20 flex items-end justify-center pointer-events-none p-3 sm:p-4"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ type: 'spring', damping: 25, stiffness: 300 }}
          >
            <div
              className={`
                pointer-events-auto w-full max-w-sm rounded-2xl p-4
                backdrop-blur-xl border shadow-lg
              `}
              style={{
                backgroundColor: colors.bgCard,
                borderColor: colors.border,
              }}
            >
              <div className="flex items-center gap-3 mb-3">
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center shrink-0"
                  style={{ backgroundColor: `${colors.primary}20` }}
                >
                  <MapPin className="w-5 h-5" style={{ color: colors.primary }} />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-semibold" style={{ color: colors.text }}>
                    Location Access Needed
                  </p>
                  <p className="text-xs" style={{ color: colors.textMuted }}>
                    Grant location permission to track your route
                  </p>
                </div>
              </div>
              <Button
                onClick={() => {
                  // CRITICAL: Call getCurrentPosition() DIRECTLY in onClick with
                  // zero async/state before it. This preserves the browser's user
                  // gesture context which is required for the permission prompt.
                  if (navigator.geolocation) {
                    navigator.geolocation.getCurrentPosition(
                      () => {
                        // Permission granted — update hook state
                        locationGuard.forceRetry();
                      },
                      () => {
                        // Still denied — update hook state
                        locationGuard.forceRetry();
                      },
                      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
                    );
                  }
                }}
                className="w-full h-10 rounded-xl font-medium"
                style={{
                  background: `linear-gradient(to right, ${colors.primary}, ${colors.accent})`,
                  color: '#fff',
                }}
              >
                <span className="flex items-center gap-2">
                  <MapPin className="w-4 h-4" />
                  Grant Permission
                </span>
              </Button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
