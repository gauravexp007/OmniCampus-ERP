import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '../../lib/utils';

interface RightSideModalProps {
  isOpen: boolean;
  onClose?: () => void;
  children: React.ReactNode;
  maxWidthClass?: string;
  panelClassName?: string;
  bare?: boolean;
}

export const RightSideModal: React.FC<RightSideModalProps> = ({
  isOpen,
  onClose,
  children,
  maxWidthClass = 'max-w-lg',
  panelClassName,
  bare = false,
}) => {
  useEffect(() => {
    if (!isOpen || !onClose) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || typeof document === 'undefined') return null;

  return createPortal(
    <div
      onClick={onClose}
      className="fixed inset-0 z-[120] bg-slate-950/55 backdrop-blur-[2px] flex items-end sm:items-center justify-center md:justify-end p-2.5 sm:p-5 md:pl-[270px] pb-[calc(0.625rem+env(safe-area-inset-bottom))] sm:pb-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        data-overscroll-container="panel"
        className={cn(
          'w-full max-w-full min-w-0 max-h-[calc(100dvh-1.5rem)] sm:max-h-[calc(100dvh-2.5rem)] overflow-y-auto overflow-x-hidden overscroll-contain animate-in fade-in slide-in-from-bottom-4 sm:slide-in-from-right-4 duration-150',
          maxWidthClass,
          !bare &&
            'bg-white dark:bg-[#1e2229] rounded-2xl sm:rounded-xl border border-slate-200 dark:border-slate-700 shadow-2xl p-4 sm:p-5 space-y-4',
          panelClassName
        )}
      >
        {children}
      </div>
    </div>,
    document.body
  );
};
