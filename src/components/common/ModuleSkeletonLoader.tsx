import React from 'react';
import { motion } from 'motion/react';
import { ERPModuleId } from '../../types';

type SkeletonVariant = 'dashboard' | 'table' | 'schedule' | 'cards' | 'analytics';

function resolveSkeletonVariant(moduleId?: ERPModuleId): SkeletonVariant {
  switch (moduleId) {
    case 'dashboard':
      return 'dashboard';
    case 'timetable':
    case 'lectureplan':
    case 'attendance':
      return 'schedule';
    case 'performance':
    case 'reports':
      return 'analytics';
    case 'academics':
    case 'library':
    case 'documents':
    case 'userfiles':
    case 'notices':
    case 'settings':
    case 'profile':
      return 'cards';
    default:
      return 'table';
  }
}

interface ModuleSkeletonLoaderProps {
  moduleId?: ERPModuleId;
}

/**
 * ModuleSkeletonLoader
 *
 * Layout-matched skeleton placeholder for any delayed ERP section load.
 * Uses a GPU-composited 5-second smooth flow-in & flow-out wave animation
 * with staggered section cadence in both light and dark modes.
 */
export const ModuleSkeletonLoader: React.FC<ModuleSkeletonLoaderProps> = ({ moduleId }) => {
  const variant = resolveSkeletonVariant(moduleId);

  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-label="Loading section"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
      className="w-full space-y-5 select-none"
    >
      {/* Top Section Header Skeleton */}
      <div className="rounded-2xl bg-white/85 dark:bg-[#435055]/90 border border-slate-200/80 dark:border-[#55666d] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-2.5 flex-1 min-w-0">
          <div className="h-5 w-52 max-w-[70%] rounded-lg skeleton-flow-bar" />
          <div
            className="h-3.5 w-80 max-w-[90%] rounded-md skeleton-flow-bar"
            style={{ animationDelay: '0.35s' }}
          />
        </div>
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            className="h-9 w-28 rounded-xl skeleton-flow-bar"
            style={{ animationDelay: '0.55s' }}
          />
          <div
            className="h-9 w-32 rounded-xl skeleton-flow-bar"
            style={{ animationDelay: '0.75s' }}
          />
        </div>
      </div>

      {/* KPI Strip Skeleton */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="rounded-2xl bg-white/85 dark:bg-[#435055]/90 border border-slate-200/80 dark:border-[#55666d] p-4 space-y-3 skeleton-flow-breathe"
            style={{ animationDelay: `${idx * 0.45}s` }}
          >
            <div className="flex items-center justify-between">
              <div
                className="h-3 w-24 rounded-md skeleton-flow-bar"
                style={{ animationDelay: `${idx * 0.35}s` }}
              />
              <div
                className="w-9 h-9 rounded-xl skeleton-flow-bar"
                style={{ animationDelay: `${idx * 0.35 + 0.15}s` }}
              />
            </div>
            <div
              className="h-7 w-20 rounded-lg skeleton-flow-bar"
              style={{ animationDelay: `${idx * 0.35 + 0.25}s` }}
            />
            <div
              className="h-2.5 w-32 rounded-md skeleton-flow-bar"
              style={{ animationDelay: `${idx * 0.35 + 0.4}s` }}
            />
          </div>
        ))}
      </div>

      {/* Variant-Specific Primary Workspace Skeleton */}
      {variant === 'schedule' ? (
        <div className="rounded-2xl bg-white/85 dark:bg-[#435055]/90 border border-slate-200/80 dark:border-[#55666d] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#55666d]">
            <div className="flex items-center gap-2">
              {[0, 1, 2, 3, 4].map((d) => (
                <div
                  key={d}
                  className="h-8 w-16 rounded-lg skeleton-flow-bar"
                  style={{ animationDelay: `${d * 0.25}s` }}
                />
              ))}
            </div>
            <div className="h-8 w-44 rounded-lg skeleton-flow-bar" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[0, 1, 2, 3, 4, 5].map((slot) => (
              <div
                key={slot}
                className="rounded-xl bg-slate-50/90 dark:bg-[#354146]/90 border border-slate-200/70 dark:border-[#55666d] p-4 space-y-3 skeleton-flow-breathe"
                style={{ animationDelay: `${slot * 0.35}s` }}
              >
                <div className="flex items-center justify-between">
                  <div className="h-3.5 w-20 rounded-md skeleton-flow-bar" />
                  <div className="h-3.5 w-24 rounded-md skeleton-flow-bar" />
                </div>
                <div className="h-4 w-4/5 rounded-md skeleton-flow-bar" />
                <div className="h-3 w-2/3 rounded-md skeleton-flow-bar" />
              </div>
            ))}
          </div>
        </div>
      ) : variant === 'analytics' || variant === 'dashboard' ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 rounded-2xl bg-white/85 dark:bg-[#435055]/90 border border-slate-200/80 dark:border-[#55666d] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="h-4 w-44 rounded-md skeleton-flow-bar" />
              <div className="h-8 w-28 rounded-lg skeleton-flow-bar" />
            </div>
            <div className="h-60 rounded-xl bg-slate-50/90 dark:bg-[#354146]/90 border border-slate-100 dark:border-[#55666d] p-4 flex items-end justify-between gap-3">
              {[42, 68, 55, 84, 72, 92, 64, 78].map((pct, i) => (
                <div
                  key={i}
                  className="flex-1 rounded-t-lg skeleton-flow-bar"
                  style={{
                    height: `${pct}%`,
                    animationDelay: `${i * 0.3}s`,
                  }}
                />
              ))}
            </div>
          </div>

          <div className="rounded-2xl bg-white/85 dark:bg-[#435055]/90 border border-slate-200/80 dark:border-[#55666d] p-5 space-y-3.5">
            <div className="h-4 w-36 rounded-md skeleton-flow-bar" />
            {[0, 1, 2, 3, 4].map((row) => (
              <div
                key={row}
                className="h-11 rounded-xl bg-slate-50/90 dark:bg-[#354146]/90 border border-slate-100 dark:border-[#55666d] px-3 flex items-center justify-between gap-3 skeleton-flow-breathe"
                style={{ animationDelay: `${row * 0.38}s` }}
              >
                <div className="h-3 w-32 rounded-md skeleton-flow-bar" />
                <div className="h-3 w-14 rounded-md skeleton-flow-bar" />
              </div>
            ))}
          </div>
        </div>
      ) : variant === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {[0, 1, 2, 3, 4, 5].map((card) => (
            <div
              key={card}
              className="rounded-2xl bg-white/85 dark:bg-[#435055]/90 border border-slate-200/80 dark:border-[#55666d] p-5 space-y-3.5 skeleton-flow-breathe"
              style={{ animationDelay: `${card * 0.35}s` }}
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl skeleton-flow-bar shrink-0" />
                <div className="space-y-2 flex-1 min-w-0">
                  <div className="h-4 w-3/4 rounded-md skeleton-flow-bar" />
                  <div className="h-3 w-1/2 rounded-md skeleton-flow-bar" />
                </div>
              </div>
              <div className="h-3 w-full rounded-md skeleton-flow-bar" />
              <div className="h-3 w-5/6 rounded-md skeleton-flow-bar" />
            </div>
          ))}
        </div>
      ) : (
        /* High-Density Table / Directory Skeleton */
        <div className="rounded-2xl bg-white/85 dark:bg-[#435055]/90 border border-slate-200/80 dark:border-[#55666d] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-[#55666d]">
            <div className="h-9 w-64 max-w-full rounded-xl skeleton-flow-bar" />
            <div className="flex items-center gap-2">
              <div className="h-9 w-24 rounded-xl skeleton-flow-bar" />
              <div className="h-9 w-24 rounded-xl skeleton-flow-bar" />
            </div>
          </div>
          <div className="space-y-2.5">
            {[0, 1, 2, 3, 4, 5].map((row) => (
              <div
                key={row}
                className="h-12 rounded-xl bg-slate-50/90 dark:bg-[#354146]/90 border border-slate-100 dark:border-[#55666d] px-4 flex items-center justify-between gap-4 skeleton-flow-breathe"
                style={{ animationDelay: `${row * 0.32}s` }}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <div className="w-8 h-8 rounded-lg skeleton-flow-bar shrink-0" />
                  <div className="space-y-1.5 flex-1 max-w-[220px]">
                    <div className="h-3 w-3/4 rounded-md skeleton-flow-bar" />
                    <div className="h-2.5 w-1/2 rounded-md skeleton-flow-bar" />
                  </div>
                </div>
                <div className="h-3 w-24 rounded-md skeleton-flow-bar hidden sm:block" />
                <div className="h-3 w-20 rounded-md skeleton-flow-bar hidden md:block" />
                <div className="h-6 w-16 rounded-lg skeleton-flow-bar shrink-0" />
              </div>
            ))}
          </div>
        </div>
      )}
    </motion.div>
  );
};
