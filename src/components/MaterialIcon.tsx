import React from 'react';
import { MAT, MatId, ViewMode } from '../types/sandbox';
import { MatterIcon, hasMatterIcon } from './MatterIcon';

interface MaterialIconProps {
  id: MatId | 'new' | 'save' | 'view' | 'pause' | 'settings';
  viewMode?: ViewMode;
  isPaused?: boolean;
  isTap?: boolean;
  hasSeedBadge?: boolean;
  hasFrogSpawnBadge?: boolean;
}

export const MaterialIcon: React.FC<MaterialIconProps> = ({
  id,
  viewMode = 'normal',
  isPaused = false,
  isTap = false,
  hasSeedBadge = false,
  hasFrogSpawnBadge = false,
}) => {
  const renderArt = () => {
    if (hasMatterIcon(id)) return <MatterIcon id={id as MatId} />;
    switch (id) {
      // ======================== SYSTEM CONTROLS ========================
      case 'new':
        return (
          <>
            <path d="M13 7h15l8 8v26H13z" fill="#fff" stroke="#181a24" strokeWidth="2.4" strokeLinejoin="round" />
            <path d="M28 7v8h8" fill="#d1d5db" stroke="#181a24" strokeWidth="2.2" strokeLinejoin="round" />
          </>
        );
      case 'save':
        return (
          <>
            <path d="M9 9h26l4 4v26H9z" fill="#2b336b" stroke="#181a24" strokeWidth="2.4" strokeLinejoin="round" />
            <rect x="16" y="9" width="14" height="10" fill="#cbd5e1" stroke="#181a24" strokeWidth="2" />
            <rect x="24" y="11" width="3" height="6" fill="#2b336b" />
            <rect x="14" y="23" width="20" height="14" rx="1" fill="#fff" stroke="#181a24" strokeWidth="2" />
            <line x1="18" y1="28" x2="30" y2="28" stroke="#181a24" strokeWidth="2" />
            <line x1="18" y1="32" x2="30" y2="32" stroke="#181a24" strokeWidth="2" />
          </>
        );
      case 'view':
        if (viewMode === 'infrared') {
          return (
            <>
              <path d="M13 37c-3-6 4-11 1-17-2-4 0-8 2-10" fill="none" stroke="#ff1e1e" strokeWidth="4" strokeLinecap="round" />
              <path d="M24 37c-3-6 4-11 1-17-2-4 0-8 2-10" fill="none" stroke="#ff1e1e" strokeWidth="4" strokeLinecap="round" />
              <path d="M35 37c-3-6 4-11 1-17-2-4 0-8 2-10" fill="none" stroke="#ff1e1e" strokeWidth="4" strokeLinecap="round" />
            </>
          );
        }
        if (viewMode === 'circuit') {
          return (
            <path
              d="M27 7L13 26h10l-4 15 15-20H24z"
              fill="#2563eb"
              stroke="#111827"
              strokeWidth="2.2"
              strokeLinejoin="round"
            />
          );
        }
        return (
          <>
            <path d="M5 24c5-9 12-13 19-13s14 4 19 13c-5 9-12 13-19 13S10 33 5 24z" fill="#fff" stroke="#111827" strokeWidth="2.8" />
            <circle cx="24" cy="24" r="6.8" fill="#111827" />
            <circle cx="26.5" cy="21.5" r="2.1" fill="#fff" />
          </>
        );
      case 'pause':
        if (isPaused) {
          return <path d="M16 11l20 13-20 13z" fill="#4ade80" stroke="#181a24" strokeWidth="2.4" strokeLinejoin="round" />;
        }
        return (
          <>
            <rect x="13" y="10" width="7" height="28" rx="3.2" fill="#fff" stroke="#181a24" strokeWidth="2.4" />
            <rect x="28" y="10" width="7" height="28" rx="3.2" fill="#fff" stroke="#181a24" strokeWidth="2.4" />
          </>
        );
      case 'settings':
        return (
          <g transform="translate(24,24)">
            <path
              d="M-4,-17 L4,-17 L5,-11 L10,-9 L14,-13 L19,-7 L14,-3 L15,2 L19,4 L18,11 L13,10 L10,14 L12,18 L6,21 L3,15 L-3,15 L-6,21 L-12,18 L-10,14 L-13,10 L-18,11 L-19,4 L-15,2 L-14,-3 L-19,-7 L-14,-13 L-10,-9 L-5,-11 Z"
              fill="#fff"
              stroke="#181a24"
              strokeWidth="2.2"
              strokeLinejoin="round"
              transform="scale(0.88)"
            />
            <circle cx="0" cy="0" r="6" fill="#7c7e87" stroke="#181a24" strokeWidth="2.2" />
          </g>
        );
      case MAT.TOOL_ERASER:
        return (
          <>
            <line x1="11" y1="39" x2="37" y2="39" stroke="#181a24" strokeWidth="2.4" strokeLinecap="round" />
            <g transform="rotate(-42 24 24)">
              <rect x="9" y="16" width="19" height="15" rx="2" fill="#333842" stroke="#181a24" strokeWidth="2.2" />
              <rect x="28" y="16" width="11" height="15" rx="2" fill="#fff" stroke="#181a24" strokeWidth="2.2" />
            </g>
          </>
        );
      case MAT.TOOL_PROBE:
        return (
          <path d="M15 8l5 24 4-7 9 10 3-3-9-10 7-3z" fill="#fff" stroke="#181a24" strokeWidth="2.2" strokeLinejoin="round" />
        );
      case MAT.TOOL_TEMP:
        return (
          <g>
            <rect x="19" y="6" width="10" height="26" rx="5" fill="#fff" stroke="#181a24" strokeWidth="2.2" />
            <circle cx="24" cy="35" r="7" fill="#ef4444" stroke="#181a24" strokeWidth="2.2" />
            <rect x="22" y="16" width="4" height="18" fill="#ef4444" />
            <line x1="32" y1="12" x2="37" y2="12" stroke="#181a24" strokeWidth="2" strokeLinecap="round" />
            <line x1="32" y1="18" x2="36" y2="18" stroke="#181a24" strokeWidth="2" strokeLinecap="round" />
            <line x1="32" y1="24" x2="37" y2="24" stroke="#181a24" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case MAT.TOOL_CHARGE:
        return (
          <g>
            {/* Pointing hand + blue lightning spark (matching screenshot af48241a) */}
            <path d="M17 6L11 17h5l-2 9 9-12h-5z" fill="#3b82f6" stroke="#181a24" strokeWidth="1.6" strokeLinejoin="round" />
            <line x1="9" y1="10" x2="11" y2="12" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" />
            <line x1="22" y1="12" x2="25" y2="11" stroke="#2563eb" strokeWidth="1.5" strokeLinecap="round" />
            <path
              d="M23 18v12c0 5 3 10 9 10h2c4 0 6-3 6-8v-8c0-2-2-3-3-1v-2c0-2-3-2-3 0v-2c0-2-3-2-3 0v-6c0-2.5-3.5-2.5-3.5 0v7l-2.5-2c-1.5-1-3 .5-2 2z"
              fill="#f3d2a2"
              stroke="#181a24"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />
          </g>
        );

      // ======================== SOLIDS & MECHANICS ========================
      case MAT.WALL:
        return (
          <g fill="#9ca3af" stroke="#181a24" strokeWidth="1.9">
            <rect x="7" y="11" width="14" height="6.5" rx="1.5" />
            <rect x="24" y="11" width="17" height="6.5" rx="1.5" />
            <rect x="5" y="21" width="9" height="6.5" rx="1.5" />
            <rect x="17" y="21" width="15" height="6.5" rx="1.5" />
            <rect x="35" y="21" width="8" height="6.5" rx="1.5" />
            <rect x="7" y="31" width="14" height="6.5" rx="1.5" />
            <rect x="24" y="31" width="17" height="6.5" rx="1.5" />
          </g>
        );
      case MAT.INDESTRUCTIBLE:
        return (
          <>
            <polygon
              points="24,3 29,11 39,7 36,16 45,20 38,26 45,33 35,35 37,44 28,39 24,46 19,39 10,44 12,35 3,33 10,26 3,20 12,16 9,7 19,11"
              fill="#ffb703"
              stroke="#f97316"
              strokeWidth="1.5"
            />
            <g fill="#7c8290" stroke="#181a24" strokeWidth="1.7">
              <rect x="10" y="13" width="12" height="5.5" rx="1.2" />
              <rect x="25" y="13" width="13" height="5.5" rx="1.2" />
              <rect x="8" y="21.5" width="7" height="5.5" rx="1.2" />
              <rect x="17.5" y="21.5" width="13" height="5.5" rx="1.2" />
              <rect x="33" y="21.5" width="7" height="5.5" rx="1.2" />
              <rect x="10" y="30" width="12" height="5.5" rx="1.2" />
              <rect x="25" y="30" width="13" height="5.5" rx="1.2" />
            </g>
          </>
        );
      case MAT.METAL:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            <polygon points="7,31 30,9 41,12 18,34" fill="#cbd5e1" />
            <polygon points="9,38 32,16 41,19 18,41" fill="#64748b" />
            <polygon points="7,31 18,34 18,41 7,38" fill="#94a3b8" />
            <polygon points="30,9 41,12 41,19 32,16" fill="#94a3b8" />
          </g>
        );
      case MAT.COPPER:
        return (
          <g stroke="#181a24" strokeWidth="1.8">
            <rect x="15" y="14" width="18" height="25" rx="2" fill="#4b7b7c" />
            <ellipse cx="24" cy="14" rx="9" ry="3.2" fill="#94b8b8" />
            <path d="M18 9l3-3 3 3 3-3 3 3-1 4h-10z" fill="#cbd5e1" />
            <line x1="15" y1="21" x2="33" y2="21" stroke="#315253" />
            <line x1="15" y1="27" x2="33" y2="27" stroke="#315253" />
            <line x1="15" y1="33" x2="33" y2="33" stroke="#315253" />
          </g>
        );
      case MAT.GLASS:
        return (
          <g stroke="#475569" strokeWidth="1.8" strokeLinejoin="round">
            <polygon points="13,10 35,10 31,39 17,39" fill="#c7d2fe" fillOpacity="0.65" />
            <ellipse cx="24" cy="10" rx="11" ry="2.6" fill="#e0e7ff" fillOpacity="0.85" />
            <line x1="17.5" y1="15" x2="19.5" y2="34" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
          </g>
        );
      case MAT.DIAMOND:
        return (
          <g stroke="#181a24" strokeWidth="1.6" strokeLinejoin="round">
            <polygon points="6,20 18,20 24,41" fill="#38a8d8" />
            <polygon points="18,20 30,20 24,41" fill="#7fd8f2" />
            <polygon points="30,20 42,20 24,41" fill="#2b8fc4" />
            <polygon points="6,20 14,11 18,20" fill="#a9ecfa" />
            <polygon points="14,11 24,11 18,20" fill="#e6fbff" />
            <polygon points="24,11 18,20 30,20" fill="#c4f2fb" />
            <polygon points="24,11 34,11 30,20" fill="#8fdcf2" />
            <polygon points="34,11 42,20 30,20" fill="#5bbfe6" />
            <path d="M39 5v6M36 8h6" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" fill="none" />
            <path d="M9 30v4M7 32h4" stroke="#fff" strokeWidth="1.4" strokeLinecap="round" fill="none" />
          </g>
        );
      case MAT.STONE:
        return (
          <g stroke="#181a24" strokeWidth="2" strokeLinejoin="round">
            <polygon points="22,7 36,14 39,30 29,40 12,37 9,21" fill="#9ca3af" />
            <polygon points="25,22 39,30 29,40 12,37" fill="#6b7280" stroke="none" />
            <polyline points="22,7 25,22 39,30" fill="none" />
            <polyline points="25,22 12,37" fill="none" />
          </g>
        );
      case MAT.AEROGEL:
        return (
          <g stroke="#6d28d9" strokeWidth="1.8" strokeLinejoin="round" opacity="0.88">
            {/* Soft semi-transparent 3D cube matching screenshot 6f06825a */}
            <path d="M12 17c0-2 2-4 5-5l10-3c3-1 6 0 7 3l3 10c1 3 0 6-3 7l-10 4c-3 1-6 0-7-3l-5-13z" fill="#7c3aed" fillOpacity="0.45" />
            <path d="M13 18l11 3 11-4M24 21v14" fill="none" stroke="#5b21b6" strokeWidth="1.5" opacity="0.7" />
          </g>
        );
      case MAT.CONCRETE:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            <rect x="8" y="26" width="27" height="7" rx="1.5" fill="#64748b" />
            <path d="M8 26l4-7h7v7z" fill="#94a3b8" />
            <ellipse cx="30" cy="20" rx="9" ry="6.5" fill="#cbd5e1" />
            <circle cx="14" cy="35" r="3.6" fill="#334155" />
            <circle cx="32" cy="35" r="3.6" fill="#334155" />
          </g>
        );
      case MAT.CONVEYOR_R:
        return (
          <>
            <rect x="8" y="17" width="32" height="14" rx="7" fill="#94a3b8" stroke="#181a24" strokeWidth="2" />
            <path d="M14 20l4 4-4 4M22 20l4 4-4 4M30 20l4 4-4 4" fill="none" stroke="#181a24" strokeWidth="2.4" strokeLinecap="round" />
          </>
        );
      case MAT.CONVEYOR_L:
        return (
          <>
            <rect x="8" y="17" width="32" height="14" rx="7" fill="#94a3b8" stroke="#181a24" strokeWidth="2" />
            <path d="M34 20l-4 4 4 4M26 20l-4 4 4 4M18 20l-4 4 4 4" fill="none" stroke="#181a24" strokeWidth="2.4" strokeLinecap="round" />
          </>
        );
      case MAT.FILTER:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <path d="M9 13h30c-1 10-7 14-15 14s-14-4-15-14z" fill="#94a3b8" />
            <circle cx="17" cy="19" r="1.2" fill="#181a24" />
            <circle cx="24" cy="20" r="1.2" fill="#181a24" />
            <circle cx="31" cy="19" r="1.2" fill="#181a24" />
            <circle cx="18" cy="33" r="1.5" fill="#475569" stroke="none" />
            <circle cx="24" cy="37" r="1.5" fill="#475569" stroke="none" />
            <circle cx="30" cy="32" r="1.5" fill="#475569" stroke="none" />
          </g>
        );

      // ======================== LIQUIDS & CRYOGENICS ========================
      case MAT.PUMP:
        return (
          <g stroke="#181a24" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="20" y="13" width="6" height="26" fill="#1e6091" />
            <path d="M20 20H12v5" fill="none" strokeWidth="3" />
            <path d="M26 16c6-5 11 2 12 12" fill="none" strokeWidth="2.5" />
          </g>
        );
      case MAT.WATER:
        return (
          <g>
            <path d="M24 7c7 11 12 17 12 24a12 12 0 0 1-24 0c0-7 5-13 12-24z" fill="#0ea5e9" stroke="#181a24" strokeWidth="2.2" />
            <path d="M18 30c0 3.5 2.2 5.8 4.6 6.8" fill="none" stroke="#bae6fd" strokeWidth="2.6" strokeLinecap="round" />
          </g>
        );
      case MAT.ICE:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            <path d="M8 36c3-4 29-4 32 0-3 4-29 4-32 0z" fill="#38bdf8" stroke="#0369a1" />
            <polygon points="14,14 27,10 36,16 23,20" fill="#93c5fd" />
            <polygon points="14,14 23,20 23,33 14,27" fill="#3b82f6" />
            <polygon points="23,20 36,16 36,29 23,33" fill="#2563eb" />
          </g>
        );
      case MAT.SNOW:
        return (
          <g stroke="#181a24" strokeWidth="2.4" strokeLinecap="round">
            <line x1="24" y1="7" x2="24" y2="41" />
            <line x1="9" y1="16" x2="39" y2="32" />
            <line x1="39" y1="16" x2="9" y2="32" />
            <line x1="24" y1="7" x2="24" y2="41" stroke="#fff" strokeWidth="1.4" />
            <line x1="9" y1="16" x2="39" y2="32" stroke="#fff" strokeWidth="1.4" />
            <line x1="39" y1="16" x2="9" y2="32" stroke="#fff" strokeWidth="1.4" />
          </g>
        );
      case MAT.SALT_WATER:
        return (
          <g>
            <path d="M24 7c7 11 12 17 12 24a12 12 0 0 1-24 0c0-7 5-13 12-24z" fill="#06b6d4" stroke="#181a24" strokeWidth="2.2" />
            <rect x="20.5" y="25" width="7" height="7" fill="#fff" stroke="#181a24" strokeWidth="1.5" />
          </g>
        );
      case MAT.MERCURY:
        return (
          <g>
            <path d="M10 28c0-7 9-13 17-10 8 3 13 11 9 16-4 5-26 2-26-6z" fill="#9ca3af" stroke="#181a24" strokeWidth="2.2" />
            <path d="M15 24c2-3 6-4 9-3" fill="none" stroke="#e5e7eb" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case MAT.GALLIUM:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            {/* Glossy silver puddle + cube (matching screenshot 318b304b) */}
            <path d="M7 33c3-6 12-7 17-6 8 1 16 0 18 6 1 5-8 7-18 7s-19-2-17-7z" fill="#9ca3af" />
            <polygon points="16,13 27,9 35,14 24,18" fill="#e5e7eb" />
            <polygon points="16,13 24,18 24,29 16,24" fill="#d1d5db" />
            <polygon points="24,18 35,14 35,25 24,29" fill="#9ca3af" />
          </g>
        );
      case MAT.ACID:
        return (
          <g stroke="#181a24" strokeWidth="2" strokeLinejoin="round">
            <path d="M19 9h10v7l9 19c1 2-1 4-3 4H13c-2 0-4-2-3-4l9-19z" fill="#e2e8f0" />
            <path d="M14 26h20l3 9c1 2-1 4-3 4H14c-2 0-4-2-3-4z" fill="#a3e635" />
            <circle cx="21" cy="31" r="1.6" fill="#fff" stroke="none" />
            <circle cx="28" cy="29" r="1.3" fill="#fff" stroke="none" />
          </g>
        );
      case MAT.LIQUID_NITROGEN:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            {/* Pressurized tank + yellow hazard label + blue valve + frost puffs (matching screenshot 318b304b) */}
            <rect x="16" y="15" width="16" height="25" rx="2" fill="#cbd5e1" />
            <rect x="16" y="23" width="16" height="10" fill="#facc15" />
            <path d="M24 25v6M21 26.5l6 3M27 26.5l-6 3" stroke="#181a24" strokeWidth="1.6" />
            <rect x="21" y="11" width="6" height="4" fill="#2563eb" />
            <path d="M9 10c1-3 5-3 6-1 1-3 6-3 7 0-1 3-6 4-8 2-2 2-5 1-5-1z" fill="#fff" />
          </g>
        );
      case MAT.NITROGEN_GAS:
        return (
          <>
            <circle cx="17" cy="23" r="7.5" fill="#c4b5fd" stroke="#181a24" strokeWidth="1.8" />
            <circle cx="30" cy="20" r="6.5" fill="#ddd6fe" stroke="#181a24" strokeWidth="1.8" />
            <circle cx="24" cy="30" r="7" fill="#a78bfa" stroke="#181a24" strokeWidth="1.8" />
          </>
        );
      case MAT.STEAM:
        return (
          <g fill="#f1f5f9" stroke="#181a24" strokeWidth="1.8">
            <circle cx="16" cy="28" r="6.5" />
            <circle cx="24" cy="22" r="7.5" />
            <circle cx="32" cy="28" r="6.5" />
          </g>
        );
      case MAT.DRAIN:
        return (
          <g>
            {/* Dark swirling vortex spiral (matching screenshot b05bee3f) */}
            <circle cx="24" cy="24" r="14" fill="#700b3f" opacity="0.55" />
            <path
              d="M24 10c8 0 14 6 14 14s-6 13-14 13-12-5-12-12 5-10 11-10 8 4 8 8-3 7-7 7-5-2-5-5"
              fill="none"
              stroke="#140710"
              strokeWidth="3.2"
              strokeLinecap="round"
            />
            <circle cx="24" cy="24" r="4.5" fill="#0b0308" />
          </g>
        );

      // ======================== POWDERS & MINERALS ========================
      case MAT.SAND:
        return (
          <g stroke="#181a24" strokeWidth="1.9" strokeLinejoin="round">
            <path d="M7 37L24 19l17 18z" fill="#facc15" />
            <line x1="24" y1="9" x2="24" y2="27" strokeWidth="2.6" />
            <line x1="21" y1="9" x2="27" y2="9" strokeWidth="2.6" strokeLinecap="round" />
            <polygon points="21,25 27,25 26,33 22,33" fill="#64748b" />
          </g>
        );
      case MAT.SALT:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <path d="M15 16h18l2 21c0 2-2 3-11 3s-11-1-11-3z" fill="#f8fafc" />
            <path d="M16 16c0-5 16-5 16 0z" fill="#cbd5e1" />
            <line x1="20" y1="21" x2="19" y2="34" stroke="#cbd5e1" />
            <line x1="28" y1="21" x2="29" y2="34" stroke="#cbd5e1" />
          </g>
        );
      case MAT.GRAVEL:
        return (
          <g fill="#78716c" stroke="#181a24" strokeWidth="1.9">
            <polygon points="10,31 18,22 25,29 18,37" />
            <polygon points="24,26 33,18 39,27 30,35" />
            <polygon points="17,17 24,10 31,17 23,23" />
          </g>
        );
      case MAT.ASH:
        return <path d="M9 36c3-10 9-13 15-13s12 3 15 13z" fill="#6b7280" stroke="#181a24" strokeWidth="2" />;
      case MAT.SILICON:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <polygon points="11,15 37,15 33,34 15,34" fill="#64748b" />
            <line x1="16" y1="20" x2="32" y2="20" stroke="#94a3b8" />
            <line x1="17" y1="27" x2="31" y2="27" stroke="#94a3b8" />
          </g>
        );
      case MAT.URANIUM:
        return (
          <g stroke="#181a24" strokeWidth="2">
            {/* Yellow circle + 3 red radiation trefoil sectors (matching screenshot b05bee3f) */}
            <circle cx="24" cy="24" r="14.5" fill="#fde047" />
            <path d="M24 24l-5.5-9.5a11 11 0 0 1 11 0z" fill="#ef4444" stroke="none" />
            <path d="M24 24l11 0a11 11 0 0 1-5.5 9.5z" fill="#ef4444" stroke="none" />
            <path d="M24 24l-5.5 9.5a11 11 0 0 1-5.5-9.5z" fill="#ef4444" stroke="none" />
            <circle cx="24" cy="24" r="3" fill="#fde047" stroke="#181a24" strokeWidth="1.6" />
          </g>
        );

      // ======================== FLAMMABLES, FUELS & ENERGY ========================
      case MAT.WOOD:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            <polygon points="7,29 28,10 40,16 19,35" fill="#d97706" />
            <polygon points="7,29 19,35 19,39 7,33" fill="#92400e" />
            <polygon points="19,35 40,16 40,20 19,39" fill="#b45309" />
            <ellipse cx="22" cy="23" rx="4.5" ry="2.2" transform="rotate(-40 22 23)" fill="none" stroke="#78350f" />
          </g>
        );
      case MAT.SAWDUST:
        return (
          <g stroke="#181a24" strokeWidth="1.8">
            <rect x="7" y="13" width="23" height="6" fill="#d97706" />
            <path d="M18 11l14 14 4-3-10-12z" fill="#cbd5e1" />
            <rect x="29" y="11" width="9" height="5" rx="1" fill="#b45309" />
            <rect x="20" y="25" width="2.5" height="2.5" fill="#78350f" stroke="none" />
            <rect x="24" y="30" width="2.5" height="2.5" fill="#78350f" stroke="none" />
            <rect x="18" y="33" width="2.5" height="2.5" fill="#78350f" stroke="none" />
          </g>
        );
      case MAT.CLAY:
        return (
          <g stroke="#181a24" strokeWidth="2" strokeLinejoin="round">
            <polygon points="8,36 13,20 23,11 34,16 41,30 36,39 14,40" fill="#c47c52" />
            <polygon points="23,11 34,16 41,30 36,39 27,28" fill="#9c5a38" stroke="none" />
            <path d="M16 30l5-5M24 34l6-3M27 20l5 3" stroke="#e8a97c" strokeWidth="3.4" strokeLinecap="round" fill="none" />
          </g>
        );
      case MAT.COPPER_ORE:
        return (
          <g stroke="#181a24" strokeWidth="2" strokeLinejoin="round">
            <polygon points="8,36 13,20 23,11 34,16 41,30 36,39 14,40" fill="#7d8a86" />
            <polygon points="23,11 34,16 41,30 36,39 27,28" fill="#5d6a68" stroke="none" />
            <path d="M16 30l5-5M24 34l6-3M27 20l5 3" stroke="#e8883f" strokeWidth="3.4" strokeLinecap="round" fill="none" />
          </g>
        );
      case MAT.IRON_ORE:
        return (
          <g stroke="#181a24" strokeWidth="2" strokeLinejoin="round">
            <polygon points="8,36 13,20 23,11 34,16 41,30 36,39 14,40" fill="#8a7470" />
            <polygon points="23,11 34,16 41,30 36,39 27,28" fill="#665250" stroke="none" />
            <path d="M16 30l5-5M24 34l6-3M27 20l5 3" stroke="#c4503a" strokeWidth="3.4" strokeLinecap="round" fill="none" />
          </g>
        );
      case MAT.COAL:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <path d="M11 22c0-7 26-7 26 0z" fill="#1f2937" />
            <polygon points="9,22 39,22 35,37 13,37" fill="#92400e" />
          </g>
        );
      case MAT.OIL:
        return (
          <g stroke="#181a24" strokeWidth="1.8">
            <rect x="13" y="9" width="22" height="30" rx="2" fill="#ea580c" />
            <line x1="12" y1="18" x2="36" y2="18" strokeWidth="2.4" />
            <line x1="12" y1="30" x2="36" y2="30" strokeWidth="2.4" />
            <circle cx="24" cy="24" r="4.2" fill="#fed7aa" />
          </g>
        );
      case MAT.PETROL:
        return (
          <g stroke="#181a24" strokeWidth="2" strokeLinejoin="round">
            <path d="M12 14h15l9 9v16H12z" fill="#15803d" />
            <rect x="16" y="9" width="8" height="5" fill="#15803d" />
            <path d="M18 23l10 10M28 23l-10 10" stroke="#166534" strokeWidth="2.6" />
          </g>
        );
      case MAT.WAX:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="17" y="18" width="14" height="22" fill="#fff" />
            <path d="M24 7c3.5 4.5 3.5 8.5 0 11-3.5-2.5-3.5-6.5 0-11z" fill="#facc15" />
          </g>
        );
      case MAT.WICK:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinecap="round">
            {/* Twisted grey-white braided wick + red-yellow flame tip (matching screenshot a3584235) */}
            <path d="M24 20c-3 5 3 10-1 19" fill="none" stroke="#9ca3af" strokeWidth="3.6" />
            <path d="M24 20c-3 5 3 10-1 19" fill="none" stroke="#181a24" strokeWidth="1.2" strokeDasharray="2 3" />
            <path d="M24 8c4 5 4 9.5 0 12.5-4-3-4-7.5 0-12.5z" fill="#ef4444" />
            <path d="M24 12c2 3 2 5.5 0 7.5-2-2-2-4.5 0-7.5z" fill="#facc15" stroke="none" />
          </g>
        );
      case MAT.PARAFFIN:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="17" y="15" width="14" height="24" rx="2" fill="#e0f2fe" />
            <rect x="20" y="9" width="8" height="6" fill="#94a3b8" />
          </g>
        );
      case MAT.FUSE:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <circle cx="26" cy="28" r="9.5" fill="none" stroke="#64748b" strokeWidth="3.8" />
            <circle cx="26" cy="28" r="5" fill="none" stroke="#94a3b8" strokeWidth="2.4" />
            <path d="M16.5 28c0-7-2-10-4-12" fill="none" stroke="#64748b" strokeWidth="2.6" />
            <path d="M12 9l2 4 4-2-2 4 4 2-4 1-1 4-2-4-4 1 3-3-3-3 4 1z" fill="#38bdf8" stroke="#0284c7" strokeWidth="1" />
          </g>
        );
      case MAT.GUNPOWDER:
        return (
          <g stroke="#181a24" strokeWidth="1.9">
            <path d="M9 37L24 17l15 20z" fill="#374151" />
            <circle cx="21" cy="29" r="1.3" fill="#111" stroke="none" />
            <circle cx="27" cy="31" r="1.3" fill="#111" stroke="none" />
          </g>
        );
      case MAT.C4:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="10" y="15" width="28" height="20" rx="2" fill="#d6d3c4" />
            <rect x="18" y="19" width="12" height="10" fill="#ef4444" />
            <path d="M24 15v-5h7" fill="none" stroke="#22c55e" strokeWidth="2.2" />
          </g>
        );
      case MAT.MAGNESIUM:
        return (
          <g>
            {/* Coiled grey ribbon spiral + uncoiling arm up-left into bright cyan-white starburst (matching screenshot a3584235) */}
            <circle cx="27" cy="29" r="9" fill="none" stroke="#181a24" strokeWidth="3.6" />
            <circle cx="27" cy="29" r="9" fill="none" stroke="#9ca3af" strokeWidth="2.2" />
            <circle cx="27" cy="29" r="4.8" fill="none" stroke="#181a24" strokeWidth="3" />
            <circle cx="27" cy="29" r="4.8" fill="none" stroke="#d1d5db" strokeWidth="1.8" />
            <path d="M19 32c-4-4-5-11-2-18" fill="none" stroke="#181a24" strokeWidth="3.2" strokeLinecap="round" />
            <path d="M19 32c-4-4-5-11-2-18" fill="none" stroke="#cbd5e1" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M17 7l1.8 5 5.2-1.5-3.2 4 4.2 3-5 .8.8 5-3.8-3.8-4 3.5 1-5-5-1 4.2-3-2.5-4.5 5 1.8z" fill="#e0f2fe" stroke="#0284c7" strokeWidth="1" />
          </g>
        );
      case MAT.THERMITE:
        return (
          <g>
            {/* Two horizontal steel bars severed by molten yellow-orange gap with sparks shooting up (matching screenshot a3584235) */}
            <rect x="5" y="25" width="16" height="10" fill="#334155" stroke="#181a24" strokeWidth="1.4" />
            <rect x="27" y="25" width="16" height="10" fill="#334155" stroke="#181a24" strokeWidth="1.4" />
            <rect x="17" y="25" width="4" height="10" fill="#facc15" opacity="0.7" />
            <rect x="27" y="25" width="4" height="10" fill="#facc15" opacity="0.7" />
            <path d="M21 24h6v18h-6z" fill="#fde047" />
            <path d="M15 24c4-4 14-4 18 0" fill="#fb923c" />
            <polygon points="15,17 11,9 18,14" fill="#facc15" stroke="#181a24" strokeWidth="1" />
            <polygon points="22,14 21,5 25,13" fill="#facc15" stroke="#181a24" strokeWidth="1" />
            <polygon points="30,15 35,7 33,17" fill="#facc15" stroke="#181a24" strokeWidth="1" />
          </g>
        );
      case MAT.PROPANE:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="14" y="15" width="20" height="23" rx="6" fill="#fb923c" />
            <rect x="19" y="9" width="10" height="6" fill="#c2410c" />
            <line x1="14" y1="26" x2="34" y2="26" />
          </g>
        );
      case MAT.HYDROGEN:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <circle cx="24" cy="24" r="13" fill="#bae6fd" />
            <text x="24" y="29" textAnchor="middle" fontSize="14" fontWeight="bold" fill="#0369a1" stroke="none">H₂</text>
          </g>
        );
      case MAT.FIRE:
        return (
          <path
            d="M24 8c5 7 12 13 12 21a12 12 0 0 1-24 0c0-5 3-10 6-13 0 3 2 5 4 6-1-5 0-9 2-14z"
            fill="#facc15"
            stroke="#181a24"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
        );
      case MAT.BLUE_FIRE:
        return (
          <path
            d="M24 8c5 7 12 13 12 21a12 12 0 0 1-24 0c0-5 3-10 6-13 0 3 2 5 4 6-1-5 0-9 2-14z"
            fill="#0284c7"
            stroke="#181a24"
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
        );
      case MAT.LAVA:
        return (
          <path d="M8 28c3-7 9-10 16-8 6 2 11-1 16 6 1 6-3 11-16 11S7 34 8 28z" fill="#ff5722" stroke="#181a24" strokeWidth="2" />
        );
      case MAT.VOLCANO:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            <polygon points="7,38 19,19 29,19 41,38" fill="#7c2d12" />
            <path d="M21 19h6l2 19h-10z" fill="#ef4444" stroke="none" />
            <circle cx="19" cy="12" r="1.7" fill="#7c2d12" />
            <circle cx="24" cy="9" r="2" fill="#ef4444" />
            <circle cx="29" cy="13" r="1.6" fill="#7c2d12" />
          </g>
        );

      // ======================== PLANTS, ECOLOGY & CREATURES ========================
      case MAT.SOIL:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            {/* Angled garden trowel with orange handle and dirt mound (matching screenshot 52e5c748) */}
            <path d="M12 37l17-12-5-5-12 17z" fill="#94a3b8" />
            <path d="M12 31c1-6 8-7 12-3l-6 6c-3 1-5-1-6-3z" fill="#78350f" />
            <path d="M27 22l11-11" stroke="#ea580c" strokeWidth="4.2" strokeLinecap="round" />
            <path d="M27 22l11-11" stroke="#181a24" strokeWidth="1.2" strokeLinecap="round" opacity="0.4" />
          </g>
        );
      case MAT.GRASS:
      case MAT.SEED:
        return (
          <path
            d="M23 38c-1-10-4-18-9-24 6 3 9 10 11 17 1-9 5-16 10-21-3 8-6 17-7 28z"
            fill="#16a34a"
            stroke="#181a24"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        );
      case MAT.VINE:
        return (
          <g stroke="#181a24" strokeWidth="1.6">
            <path d="M11 37c6-9 15-15 26-24" fill="none" stroke="#15803d" strokeWidth="2.6" />
            <circle cx="17" cy="27" r="4.2" fill="#22c55e" />
            <circle cx="25" cy="19" r="4.2" fill="#22c55e" />
            <circle cx="33" cy="25" r="3.8" fill="#22c55e" />
          </g>
        );
      case MAT.BAMBOO:
        return (
          <g stroke="#15803d" strokeWidth="2.6" strokeLinecap="round">
            <line x1="15" y1="10" x2="17" y2="39" />
            <line x1="25" y1="7" x2="25" y2="39" />
            <line x1="34" y1="11" x2="32" y2="39" />
          </g>
        );
      case MAT.WHEAT:
        return (
          <g stroke="#181a24" strokeWidth="1.2" fill="#f2c14e">
            {[14, 24, 34].map((x) => (
              <g key={x}>
                <line x1={x} y1="20" x2={x} y2="40" stroke="#a8862c" strokeWidth="2.4" />
                <ellipse cx={x} cy="15" rx="3.6" ry="8" />
                <line x1={x} y1="7" x2={x} y2="3" stroke="#f2c14e" strokeWidth="1.4" />
              </g>
            ))}
          </g>
        );
      case MAT.TREE:
        return (
          <g stroke="#181a24" strokeWidth="1.6">
            <rect x="21" y="24" width="6" height="16" fill="#70502c" />
            <circle cx="16" cy="21" r="7.5" fill="#2c7034" />
            <circle cx="32" cy="21" r="7.5" fill="#2c7034" />
            <circle cx="24" cy="15" r="9.5" fill="#3e8e3a" />
          </g>
        );
      case MAT.FLOWER:
        return (
          <g stroke="#181a24" strokeWidth="1.8">
            <line x1="24" y1="22" x2="24" y2="39" stroke="#15803d" strokeWidth="2.6" />
            <ellipse cx="18" cy="31" rx="4.5" ry="2.2" transform="rotate(-25 18 31)" fill="#22c55e" />
            <ellipse cx="30" cy="31" rx="4.5" ry="2.2" transform="rotate(25 30 31)" fill="#22c55e" />
            <circle cx="24" cy="15" r="7.5" fill="#ef4444" />
            <circle cx="24" cy="15" r="2.5" fill="#181a24" />
          </g>
        );
      case MAT.MOSS:
        return (
          <g>
            {/* Dense olive tuft at bottom with tall vertical spore capsules (matching screenshot 7e70c149) */}
            <path d="M10 36c3-9 25-9 28 0z" fill="#4d5e10" stroke="#181a24" strokeWidth="1.4" />
            <line x1="14" y1="31" x2="11" y2="17" stroke="#4d5e10" strokeWidth="1.5" />
            <line x1="19" y1="30" x2="17" y2="14" stroke="#4d5e10" strokeWidth="1.5" />
            <line x1="24" y1="29" x2="24" y2="11" stroke="#4d5e10" strokeWidth="1.5" />
            <line x1="29" y1="30" x2="31" y2="14" stroke="#4d5e10" strokeWidth="1.5" />
            <line x1="34" y1="31" x2="37" y2="18" stroke="#4d5e10" strokeWidth="1.5" />
            <circle cx="11" cy="17" r="1.8" fill="#854d0e" />
            <circle cx="17" cy="14" r="1.8" fill="#854d0e" />
            <circle cx="24" cy="11" r="1.9" fill="#854d0e" />
            <circle cx="31" cy="14" r="1.8" fill="#854d0e" />
            <circle cx="37" cy="18" r="1.8" fill="#854d0e" />
          </g>
        );
      case MAT.ALGAE:
        return (
          <path
            d="M18 35c-3-6 0-12 2-16 1 5 2 8 3 11 1-6 4-10 6-13 1 6 0 11-2 17-3 2-7 2-9 1z"
            fill="#15803d"
            stroke="#181a24"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
        );
      case MAT.LOTUS:
        return (
          <g stroke="#181a24" strokeWidth="1.7" strokeLinejoin="round">
            {/* Flat green lilypad + layered red-pink lotus blossom (matching screenshot 7e70c149) */}
            <ellipse cx="24" cy="30" rx="14" ry="5" fill="#16a34a" />
            <path d="M16 27c0-6 4-10 8-12 4 2 8 6 8 12z" fill="#ef4444" />
            <path d="M20 27c1-5 2.5-8 4-10 1.5 2 3 5 4 10z" fill="#f87171" />
          </g>
        );
      case MAT.TERMITE:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinecap="round">
            {/* Front-facing ant/termite head with antennae and curved black pincers (matching screenshot 52e5c748) */}
            <path d="M18 16c-3-5-5-7-8-7M30 16c3-5 5-7 8-7" fill="none" strokeWidth="1.8" />
            <path d="M18 33c-3 4 1 7 4 6M30 33c3 4-1 7-4 6" fill="none" strokeWidth="2.8" />
            <ellipse cx="24" cy="25" rx="9" ry="9.5" fill="#9a3412" />
            <circle cx="17" cy="27" r="1.8" fill="#181a24" stroke="none" />
            <circle cx="31" cy="27" r="1.8" fill="#181a24" stroke="none" />
          </g>
        );
      case MAT.FROGSPAWN:
        return (
          <g stroke="#181a24" strokeWidth="1.5">
            <circle cx="18" cy="20" r="6.2" fill="#e2e8f0" fillOpacity="0.88" />
            <circle cx="18" cy="20" r="2.1" fill="#181a24" />
            <circle cx="29" cy="21" r="6.2" fill="#e2e8f0" fillOpacity="0.88" />
            <circle cx="29" cy="21" r="2.1" fill="#181a24" />
            <circle cx="23" cy="30" r="6.2" fill="#e2e8f0" fillOpacity="0.88" />
            <circle cx="23" cy="30" r="2.1" fill="#181a24" />
          </g>
        );
      case MAT.ENT_FROG:
        return (
          <g stroke="#181a24" strokeWidth="1.7" strokeLinejoin="round">
            {/* Side-profile crouching green frog facing left (matching screenshot 7e70c149) */}
            <path d="M11 26c1-6 6-10 13-10 8 0 14 5 14 12 0 4-3 6-8 6H14c-4 0-4-4-3-8z" fill="#22c55e" />
            <path d="M25 27c4-4 9-2 10 3 1 3-3 4-9 4" fill="#16a34a" />
            <circle cx="15" cy="18" r="2.6" fill="#fff" />
            <circle cx="14.5" cy="18" r="1.1" fill="#181a24" />
          </g>
        );
      case MAT.ENT_FIREFLY:
        return (
          <g>
            {/* Glowing yellow halo + brown body + translucent wings (matching screenshot 7e70c149) */}
            <circle cx="24" cy="32" r="11" fill="#fef08a" opacity="0.65" />
            <ellipse cx="17" cy="22" rx="7" ry="4" transform="rotate(-25 17 22)" fill="#e2e8f0" fillOpacity="0.8" stroke="#181a24" strokeWidth="1.4" />
            <ellipse cx="31" cy="22" rx="7" ry="4" transform="rotate(25 31 22)" fill="#e2e8f0" fillOpacity="0.8" stroke="#181a24" strokeWidth="1.4" />
            <path d="M19 25h10v7c0 3-2 6-5 6s-5-3-5-6z" fill="#facc15" stroke="#181a24" strokeWidth="1.4" />
            <ellipse cx="24" cy="19" rx="5.5" ry="6" fill="#9a3412" stroke="#181a24" strokeWidth="1.4" />
            <circle cx="22" cy="14" r="1.3" fill="#181a24" />
            <circle cx="26" cy="14" r="1.3" fill="#181a24" />
            <path d="M22 13l-3-4M26 13l3-4" stroke="#181a24" strokeWidth="1.3" strokeLinecap="round" />
          </g>
        );
      case MAT.ENT_SPIDER:
        return (
          <g stroke="#181a24" strokeWidth="2" strokeLinecap="round">
            <path d="M9 14l15 10 15-10M7 24h34M9 34l15-10 15 10" fill="none" />
            <circle cx="24" cy="27" r="6.5" fill="#334155" />
            <circle cx="24" cy="19" r="4.5" fill="#334155" />
          </g>
        );
      case MAT.ENT_FISH:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            <polygon points="34,24 41,17 41,31" fill="#fb923c" />
            <ellipse cx="22" cy="24" rx="12" ry="7" fill="#fb923c" />
            <circle cx="15" cy="22" r="1.5" fill="#181a24" />
          </g>
        );
      case MAT.ENT_CRAB:
        return (
          <g stroke="#181a24" strokeWidth="1.7" strokeLinejoin="round">
            {/* Bright orange crab with raised claws and legs (matching screenshot 447f2877) */}
            <path d="M14 23l-5-7c0-3 3-4 5-2l2 4M34 23l5-7c0-3-3-4-5-2l-2 4" fill="#fb923c" />
            <path d="M13 28l-5 3M14 31l-4 5M35 28l5 3M34 31l4 5" fill="none" strokeWidth="2.2" strokeLinecap="round" />
            <ellipse cx="24" cy="29" rx="11" ry="7.5" fill="#f97316" />
            <circle cx="20" cy="22" r="2" fill="#fff" />
            <circle cx="28" cy="22" r="2" fill="#fff" />
            <circle cx="20" cy="22" r="0.9" fill="#181a24" />
            <circle cx="28" cy="22" r="0.9" fill="#181a24" />
          </g>
        );

      // ======================== OBJECTS & PLAYABLES ========================
      case MAT.ENT_BALL:
        return (
          <g>
            <circle cx="24" cy="24" r="12.5" fill="#ef4444" stroke="#181a24" strokeWidth="2.2" />
            <circle cx="20" cy="19" r="3" fill="#fca5a5" />
          </g>
        );
      case MAT.ENT_CRATE:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="11" y="11" width="26" height="26" fill="#d97706" />
            <line x1="11" y1="11" x2="37" y2="37" />
            <line x1="37" y1="11" x2="11" y2="37" />
          </g>
        );
      case MAT.ENT_BOMB:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <circle cx="22" cy="27" r="11" fill="#334155" />
            <path d="M28 18c2-4 5-5 8-4" fill="none" />
            <circle cx="36" cy="14" r="3.2" fill="#facc15" stroke="#ea580c" />
          </g>
        );
      case MAT.ENT_WALKER:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <circle cx="24" cy="15" r="5.5" fill="#fde68a" />
            <rect x="17" y="21" width="14" height="15" rx="2" fill="#38bdf8" />
          </g>
        );

      // ======================== SPECIAL & EXOTIC ========================
      case MAT.LIGHTNING:
        return (
          <g strokeLinejoin="round">
            {/* a storm cloud letting go of a forked bolt */}
            <path d="M12 22c-5 0-7-7-1-9 0-6 8-9 12-5 4-5 13-2 13 4 7 0 7 10 0 10z" fill="#64748b" stroke="#181a24" strokeWidth="2.2" />
            <path d="M14 13c2-3 6-4 9-2M27 11c3-1 6 0 7 3" fill="none" stroke="#cbd5e1" strokeWidth="1.8" strokeLinecap="round" />
            <path d="M24 19l-9 13h7l-5 13 17-18h-8l6-8z" fill="#fde047" stroke="#181a24" strokeWidth="2.2" />
            <path d="M23 22l-5 8h6l-2 6" fill="none" stroke="#fffbea" strokeWidth="1.6" strokeLinecap="round" />
            <path d="M31 29l5 5h-3l3 7" fill="none" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case MAT.MIMIC:
        return (
          <g stroke="#181a24" strokeWidth="2">
            {/* Yellow circle with bold red + (matching screenshot 1bc1a179) */}
            <circle cx="24" cy="24" r="14.5" fill="#fde047" />
            <path d="M21 14h6v7h7v6h-7v7h-6v-7h-7v-6h7z" fill="#ef4444" strokeWidth="1.6" />
          </g>
        );
      case MAT.VIRUS:
        return (
          <g stroke="#181a24" strokeWidth="1.7" strokeLinejoin="round">
            {/* Faceted bacteriophage virus (matching screenshot 1bc1a179) */}
            <polygon points="24,7 32,12 32,21 24,25 16,21 16,12" fill="#6b7280" />
            <polyline points="16,12 24,16 32,12" fill="none" />
            <line x1="24" y1="16" x2="24" y2="25" />
            <rect x="22" y="25" width="4" height="7" fill="#4b5563" />
            <path d="M22 31l-11 8M22 30l-12 2M22 32l-6 9M26 31l11 8M26 30l12 2M26 32l6 9" fill="none" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case MAT.PORTAL_A:
      case MAT.PORTAL_B:
        return (
          <g>
            {/* Top pink-white swirl + bottom dark-purple swirl + bars (matching screenshot 1bc1a179) */}
            <ellipse cx="24" cy="17" rx="14" ry="6" fill="#f9a8d4" />
            <ellipse cx="24" cy="17" rx="8" ry="3.2" fill="#f472b6" />
            <rect x="22" y="7" width="4" height="10" fill="#fff" stroke="#181a24" strokeWidth="1.2" />
            <ellipse cx="24" cy="31" rx="14" ry="6" fill="#4c0519" />
            <ellipse cx="24" cy="31" rx="8" ry="3.2" fill="#831843" />
            <rect x="22" y="31" width="4" height="10" fill="#fff" stroke="#181a24" strokeWidth="1.2" />
          </g>
        );
      case MAT.TAP:
        return (
          <g stroke="#181a24" strokeWidth="1.9" strokeLinejoin="round">
            {/* Purple-grey faucet with cross-handle & white-blue drop (matching screenshot b05bee3f) */}
            <path d="M11 21h17c3.5 0 6 2.5 6 6v3h-6v-2H11z" fill="#6b4c7a" />
            <rect x="18" y="13" width="4.5" height="8" fill="#583c66" />
            <line x1="13" y1="13" x2="27" y2="13" stroke="#472f54" strokeWidth="3.4" strokeLinecap="round" />
            <path d="M31 32c2.5 3.5 4 5.5 4 7.5a4 4 0 0 1-8 0c0-2 1.5-4 4-7.5z" fill="#e0f2fe" />
          </g>
        );
      case MAT.RANDOM_TAP:
        return (
          <g stroke="#181a24" strokeWidth="2.2">
            {/* Yellow circle with bold ? (matching screenshot b05bee3f) */}
            <circle cx="24" cy="24" r="14.5" fill="#fde047" />
            <text x="24" y="31" textAnchor="middle" fontSize="22" fontWeight="900" fill="#facc15" stroke="#181a24" strokeWidth="1.4">?</text>
          </g>
        );
      case MAT.NEON:
        return (
          <g>
            {/* Glowing cursive neon script (matching screenshot 6f06825a) */}
            <rect x="6" y="14" width="36" height="20" rx="6" fill="#ff3d00" opacity="0.35" />
            <text
              x="24"
              y="29"
              textAnchor="middle"
              fontSize="14"
              fontStyle="italic"
              fontWeight="700"
              fill="#fde047"
              stroke="#ef4444"
              strokeWidth="0.8"
            >
              neon
            </text>
          </g>
        );
      case MAT.NANOBOTS:
        return (
          <g stroke="#181a24" strokeWidth="1.5" strokeLinejoin="round">
            {/* Mechanical grey spider-bot with 6 jointed legs & pincers (matching screenshot 6f06825a) */}
            <path d="M16 19L8 14l-2 10M16 23L7 22l-2 9M17 27L9 31l-1 7M32 19l8-5 2 10M32 23l9-1 2 9M31 27l8 4 1 7" fill="none" stroke="#475569" strokeWidth="2.2" />
            <polygon points="16,15 32,15 35,25 13,25" fill="#94a3b8" />
            <circle cx="20" cy="20" r="1.4" fill="#181a24" stroke="none" />
            <circle cx="28" cy="20" r="1.4" fill="#181a24" stroke="none" />
            <path d="M18 25l3 5h6l3-5" fill="#64748b" />
          </g>
        );
      case MAT.GOL:
        return (
          <g fill="#2e1042">
            {/* 5 purple-black Conway glider dots (matching screenshot 6f06825a) */}
            <circle cx="24" cy="14" r="3.4" />
            <circle cx="31" cy="22" r="3.4" />
            <circle cx="16" cy="30" r="3.4" />
            <circle cx="24" cy="30" r="3.4" />
            <circle cx="32" cy="30" r="3.4" />
          </g>
        );

      // ======================== ANALOGUE ELECTRONICS ========================
      case MAT.WIRE:
        return (
          <g stroke="#181a24" strokeWidth="1.6" strokeLinejoin="round">
            {/* Grey sheath at bottom + red & black leads + bare copper tips (matching screenshot 40639c83) */}
            <rect x="17" y="29" width="14" height="12" fill="#9ca3af" />
            <polygon points="18,29 14,15 21,14 23,29" fill="#dc2626" />
            <polygon points="14,15 13,9 19,8 21,14" fill="#f59e0b" />
            <polygon points="25,29 27,14 34,15 30,29" fill="#1f2937" />
            <polygon points="27,14 29,8 35,9 34,15" fill="#f59e0b" />
          </g>
        );
      case MAT.JUNCTION:
        return (
          <g>
            {/* Vertical grey wire + horizontal yellow bridge arch (matching screenshot 40639c83) */}
            <line x1="24" y1="6" x2="24" y2="42" stroke="#181a24" strokeWidth="5.5" />
            <line x1="24" y1="6" x2="24" y2="42" stroke="#9ca3af" strokeWidth="3" />
            <path d="M6 25h11a7 7 0 0 1 14 0h11" fill="none" stroke="#181a24" strokeWidth="5.5" strokeLinecap="round" />
            <path d="M6 25h11a7 7 0 0 1 14 0h11" fill="none" stroke="#facc15" strokeWidth="3" strokeLinecap="round" />
          </g>
        );
      case MAT.BATTERY_12V:
      case MAT.BATTERY_24V:
      case MAT.BATTERY_5V: {
        const voltText = id === MAT.BATTERY_24V ? '24V' : id === MAT.BATTERY_5V ? '5V' : '12V';
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            {/* Dark block battery + blue/red terminals + yellow lightning (matching screenshot 40639c83) */}
            <rect x="13" y="10" width="5" height="4" fill="#38bdf8" />
            <rect x="30" y="10" width="5" height="4" fill="#ef4444" />
            <rect x="10" y="14" width="28" height="4" fill="#475569" />
            <rect x="11" y="18" width="26" height="20" fill="#64748b" />
            <path d="M25 20l-5 8h4l-2 7 6-9h-4z" fill="#facc15" strokeWidth="1.2" />
            <text x="34" y="36" textAnchor="end" fontSize="8" fontWeight="bold" fill="#fff" stroke="none">{voltText}</text>
          </g>
        );
      }
      case MAT.SWITCH:
        return (
          <g stroke="#181a24" strokeWidth="1.8" strokeLinejoin="round">
            {/* Wall plate rocker switch (matching screenshot af48241a) */}
            <rect x="13" y="9" width="22" height="30" rx="2" fill="#e5e7eb" />
            <rect x="19" y="15" width="10" height="18" fill="#cbd5e1" />
            <line x1="19" y1="23" x2="29" y2="23" strokeWidth="1.6" />
          </g>
        );
      case MAT.STEAM_ENGINE:
        return (
          <g stroke="#181a24" strokeWidth="1.5" strokeLinejoin="round">
            {/* Green piston + spoked flywheel + steam puff + sparks (matching screenshot af48241a) */}
            <path d="M8 14c1-3 5-3 6-1 1-3 6-3 7 0-1 3-6 4-8 2-2 2-5 1-5-1z" fill="#fff" />
            <path d="M31 8l-3 5h3l-1 4 4-5h-3zM37 10l-2 4h2l-1 3 3-4h-2z" fill="#facc15" strokeWidth="0.9" />
            <circle cx="31" cy="27" r="9.5" fill="none" stroke="#64748b" strokeWidth="3.2" />
            <line x1="31" y1="18" x2="31" y2="36" />
            <line x1="22" y1="27" x2="40" y2="27" />
            <rect x="9" y="28" width="12" height="7" fill="#22c55e" />
            <line x1="19" y1="31" x2="31" y2="27" stroke="#16a34a" strokeWidth="2.4" />
          </g>
        );
      case MAT.RELAY:
        return (
          <g stroke="#181a24" strokeWidth="1.5" strokeLinejoin="round">
            {/* 3D clear-cased relay with copper coil & brass contacts (matching screenshot af48241a) */}
            <polygon points="10,14 26,9 38,14 22,19" fill="#e2e8f0" fillOpacity="0.6" />
            <rect x="10" y="14" width="28" height="20" fill="#cbd5e1" fillOpacity="0.45" />
            <rect x="15" y="18" width="6" height="14" fill="#c2410c" />
            <rect x="26" y="16" width="4" height="16" fill="#facc15" />
            <rect x="10" y="34" width="28" height="4" fill="#181a24" />
            <line x1="15" y1="38" x2="15" y2="42" />
            <line x1="24" y1="38" x2="24" y2="42" />
            <line x1="33" y1="38" x2="33" y2="42" />
          </g>
        );
      case MAT.LASER:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="9" y="17" width="18" height="14" rx="2" fill="#dc2626" />
            <line x1="27" y1="24" x2="41" y2="24" stroke="#ef4444" strokeWidth="3.8" />
          </g>
        );
      case MAT.TESLA_COIL:
        return (
          <g stroke="#181a24" strokeWidth="1.8">
            <rect x="15" y="32" width="18" height="6" fill="#475569" />
            <rect x="21" y="17" width="6" height="15" fill="#d97706" />
            <ellipse cx="24" cy="14" rx="10" ry="4.2" fill="#cbd5e1" />
            <path d="M11 9l4 3M37 9l-4 3" stroke="#38bdf8" strokeWidth="2.2" />
          </g>
        );
      case MAT.HEATING_WIRE:
        return (
          <path
            d="M8 28l5-9 5 9 6-9 5 9 6-9 5 9"
            fill="none"
            stroke="#ea580c"
            strokeWidth="3.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        );
      case MAT.DISABLER:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="11" y="11" width="26" height="26" rx="3" fill="#a21caf" />
            <line x1="17" y1="17" x2="31" y2="31" stroke="#fff" strokeWidth="2.8" />
            <line x1="31" y1="17" x2="17" y2="31" stroke="#fff" strokeWidth="2.8" />
          </g>
        );
      case MAT.SLIDING_DOOR:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="10" y="11" width="13" height="26" fill="#64748b" />
            <rect x="25" y="11" width="13" height="26" fill="#94a3b8" />
            <path d="M18 24h12M27 20l4 4-4 4" fill="none" stroke="#fff" strokeWidth="2" />
          </g>
        );

      // ======================== DIGITAL & ADVANCED ========================
      case MAT.REGULATOR:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="11" y="14" width="26" height="20" rx="2" fill="#0891b2" />
            <text x="24" y="28" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#fff" stroke="none">REG</text>
          </g>
        );
      case MAT.OSCILLATOR:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="9" y="12" width="30" height="24" rx="3" fill="#0d9488" />
            <path d="M13 28h5v-8h6v8h5v-8h5" fill="none" stroke="#fff" strokeWidth="2.2" />
          </g>
        );
      case MAT.LED:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <path d="M17 28v-8a7 7 0 0 1 14 0v8z" fill="#ef4444" />
            <line x1="20" y1="28" x2="20" y2="38" />
            <line x1="28" y1="28" x2="28" y2="38" />
          </g>
        );
      case MAT.LCD:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="10" y="13" width="28" height="22" rx="2" fill="#cbd5e1" />
            <rect x="14" y="17" width="20" height="14" fill="#1e293b" />
          </g>
        );
      case MAT.GATE_AND:
      case MAT.GATE_OR:
      case MAT.GATE_NOT:
      case MAT.GATE_XOR: {
        const lbl = id === MAT.GATE_AND ? 'AND' : id === MAT.GATE_OR ? 'OR' : id === MAT.GATE_NOT ? 'NOT' : 'XOR';
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="9" y="13" width="30" height="22" rx="3" fill="#475569" />
            <text x="24" y="28" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#fff" stroke="none">{lbl}</text>
          </g>
        );
      }
      case MAT.BUS_WIRE:
        return (
          <g stroke="#181a24" strokeWidth="1.8">
            <line x1="8" y1="18" x2="40" y2="18" stroke="#6366f1" strokeWidth="3.2" />
            <line x1="8" y1="24" x2="40" y2="24" stroke="#818cf8" strokeWidth="3.2" />
            <line x1="8" y1="30" x2="40" y2="30" stroke="#6366f1" strokeWidth="3.2" />
          </g>
        );
      case MAT.BUS_ENCODER:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <polygon points="11,12 37,18 37,30 11,36" fill="#3b82f6" />
            <text x="22" y="27" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#fff" stroke="none">ENC</text>
          </g>
        );
      case MAT.BUS_DECODER:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <polygon points="11,18 37,12 37,36 11,30" fill="#6366f1" />
            <text x="26" y="27" textAnchor="middle" fontSize="9" fontWeight="bold" fill="#fff" stroke="none">DEC</text>
          </g>
        );
      case MAT.RGB_LED:
        return (
          <g stroke="#181a24" strokeWidth="1.8">
            <circle cx="20" cy="21" r="6" fill="#ef4444" />
            <circle cx="28" cy="21" r="6" fill="#22c55e" />
            <circle cx="24" cy="28" r="6" fill="#3b82f6" />
          </g>
        );
      case MAT.SHIFT_LEFT:
      case MAT.SHIFT_RIGHT:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="9" y="13" width="30" height="22" rx="3" fill="#0284c7" />
            <text x="24" y="29" textAnchor="middle" fontSize="13" fontWeight="bold" fill="#fff" stroke="none">
              {id === MAT.SHIFT_LEFT ? '<<' : '>>'}
            </text>
          </g>
        );
      case MAT.D_LATCH:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="10" y="12" width="28" height="24" rx="2" fill="#7c3aed" />
            <text x="24" y="28" textAnchor="middle" fontSize="11" fontWeight="bold" fill="#fff" stroke="none">MEM</text>
          </g>
        );
      case MAT.ADC:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="9" y="13" width="30" height="22" rx="2" fill="#0d9488" />
            <text x="24" y="28" textAnchor="middle" fontSize="10" fontWeight="bold" fill="#fff" stroke="none">ADC</text>
          </g>
        );
      case MAT.REPLICATOR:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="11" y="11" width="26" height="26" rx="3" fill="#a855f7" />
            <path d="M24 17v14M17 24h14" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          </g>
        );
      case MAT.SAMPLE_SCANNER:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <circle cx="21" cy="21" r="8.5" fill="#a5f3fc" />
            <line x1="27" y1="27" x2="37" y2="37" strokeWidth="3.6" strokeLinecap="round" />
          </g>
        );
      case MAT.TEMP_SENSOR:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="20" y="8" width="8" height="21" rx="4" fill="#fff" />
            <circle cx="24" cy="31" r="6.5" fill="#ef4444" />
            <rect x="22" y="17" width="4" height="12" fill="#ef4444" stroke="none" />
          </g>
        );
      case MAT.E_INK:
        return (
          <g stroke="#181a24" strokeWidth="2">
            <rect x="10" y="10" width="28" height="28" rx="2" fill="#f8fafc" />
            <rect x="15" y="15" width="9" height="9" fill="#181a24" stroke="none" />
            <rect x="24" y="24" width="9" height="9" fill="#94a3b8" stroke="none" />
          </g>
        );
      default:
        return <circle cx="24" cy="24" r="10" fill="#94a3b8" stroke="#181a24" strokeWidth="2" />;
    }
  };

  return (
    <div className="relative w-full h-full flex items-center justify-center pointer-events-none p-0.5">
      <svg viewBox="0 0 48 48" className="w-full h-full">
        {renderArt()}
      </svg>

      {/* Tap / Source Water Faucet Badge (when double-tapped, matching screenshot) */}
      {isTap && (
        <svg viewBox="0 0 24 24" className="absolute right-0 bottom-0 w-5 h-5 drop-shadow">
          <path
            d="M3 10h11c2 0 3 1 3 3v2h-4v-1H3z"
            fill="#e2e8f0"
            stroke="#181a24"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <rect x="7" y="4" width="3" height="6" fill="#cbd5e1" stroke="#181a24" strokeWidth="1.2" />
          <line x1="4" y1="4" x2="13" y2="4" stroke="#181a24" strokeWidth="2" strokeLinecap="round" />
          <path d="M16 17c1.5 2 2.5 3.2 2.5 4.4a2.5 2.5 0 0 1-5 0c0-1.2 1-2.4 2.5-4.4z" fill="#38bdf8" stroke="#181a24" strokeWidth="1.2" />
        </svg>
      )}

      {/* Frogspawn badge on Frog tile (matching screenshot 7e70c149) */}
      {hasFrogSpawnBadge && !isTap && (
        <svg viewBox="0 0 16 16" className="absolute right-0.5 bottom-0.5 w-3.5 h-3.5">
          <circle cx="5" cy="11" r="2.6" fill="#e2e8f0" stroke="#181a24" strokeWidth="0.8" />
          <circle cx="5" cy="11" r="0.9" fill="#181a24" />
          <circle cx="11" cy="11" r="2.6" fill="#e2e8f0" stroke="#181a24" strokeWidth="0.8" />
          <circle cx="11" cy="11" r="0.9" fill="#181a24" />
          <circle cx="8" cy="6.5" r="2.6" fill="#e2e8f0" stroke="#181a24" strokeWidth="0.8" />
          <circle cx="8" cy="6.5" r="0.9" fill="#181a24" />
        </svg>
      )}

      {/* Seed badge for plants (matching screenshot 52e5c748 / 7e70c149) */}
      {hasSeedBadge && !isTap && !hasFrogSpawnBadge && (
        <svg viewBox="0 0 14 14" className="absolute right-0.5 bottom-0.5 w-3 h-3">
          <path d="M7 2c3 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1-4 4-7z" fill="#9a3412" stroke="#181a24" strokeWidth="1.2" />
        </svg>
      )}
    </div>
  );
};
