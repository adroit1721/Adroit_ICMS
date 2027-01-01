'use client';

import { useState } from 'react';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import { useERPStore } from '@/lib/store';
import BrandCrest from '@/components/common/BrandCrest';
import { AdminTab } from './AdminSidebar';

interface AdminHeaderProps {
  crestUrl: string;
  isAdmissionOpen: boolean;
  isResultsPublished: boolean;
  allowedTabs?: AdminTab[];
  onToggleMobileSidebar?: () => void;
  desktopSidebarCollapsed?: boolean;
  onToggleDesktopSidebar?: () => void;
  onNavigateTab?: (tab: AdminTab) => void;
}

export default function AdminHeader({
  crestUrl,
  isAdmissionOpen,
  isResultsPublished,
  allowedTabs,
  onToggleMobileSidebar,
  desktopSidebarCollapsed = false,
  onToggleDesktopSidebar,
  onNavigateTab,
}: AdminHeaderProps) {
  const { state, authSession, shellCounts } = useERPStore();
  const [showNotif, setShowNotif] = useState(false);

  const canSee = (tab: AdminTab) => !allowedTabs || allowedTabs.includes(tab);
  const canCms = canSee('cms');
  const canAdmissions = canSee('admissions');
  const canStudents = canSee('students');
  const canBilling = canSee('billing');
  const hasAnyNotif = canAdmissions || canStudents || canBilling;

  const pendingAdmissions = canAdmissions
    ? state.admissions.length > 0
      ? state.admissions.filter((a) => a.status !== 'Admitted').length
      : shellCounts.pendingAdmissions
    : 0;
  const pendingUpdates = canStudents
    ? state.students.filter((s) => s.updateRequestStatus === 'Pending').length
    : 0;
  const unpaidInvoices = canBilling
    ? state.invoices.filter((i) => i.status !== 'Paid').length
    : 0;

  const displayStaffName =
    state.currentUser.fullName ||
    authSession?.fullName ||
    state.currentUser.username ||
    authSession?.username ||
    'Administrator';
  const displayRoleLabel =
    (state.currentUser.role || authSession?.role) === 'Admin'
      ? 'Super Admin'
      : state.currentUser.role || authSession?.role || 'Staff';

  return (
    <header
      className={`fixed top-0 left-0 ${
        desktopSidebarCollapsed ? 'lg:left-0' : 'lg:left-64'
      } right-0 h-16 bg-white/80 backdrop-blur-2xl z-40 px-4 sm:px-8 flex items-center justify-between gap-4 shadow-[0_4px_24px_-4px_rgba(19,27,46,0.03)] transition-all duration-200 no-print`}
    >
      {/* Mobile & Desktop Menu Buttons + Institutional Header Title */}
      <div className="flex items-center gap-3 min-w-0">
        {onToggleMobileSidebar && (
          <button
            type="button"
            onClick={onToggleMobileSidebar}
            aria-label="Open Menu"
            className="lg:hidden p-2 rounded-xl bg-surface-container-low text-on-surface shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[20px]">menu</span>
          </button>
        )}
        {onToggleDesktopSidebar && (
          <button
            type="button"
            onClick={onToggleDesktopSidebar}
            title={desktopSidebarCollapsed ? 'Show Side Menu' : 'Hide Side Menu'}
            aria-label={desktopSidebarCollapsed ? 'Show Side Menu' : 'Hide Side Menu'}
            className="hidden lg:inline-flex p-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface shrink-0 cursor-pointer transition-colors"
          >
            {desktopSidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
        <div className="min-w-0">
          <h2 className="font-headline-sm text-sm sm:text-base font-bold text-on-surface truncate">
            {state.cmsConfig.schoolName || 'Institutional ERP'}
          </h2>
          <p className="text-[11px] text-on-surface-variant hidden sm:block truncate">
            Administration &amp; Academic Command Center
          </p>
        </div>
      </div>

      {/* Right Controls */}
      <div className="flex items-center gap-3 sm:gap-4 shrink-0 relative">
        {/* Live Broadcast Status Badge (only for roles with CMS access) */}
        {canCms && (
          <div className="hidden xl:flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 text-emerald-800 font-label-sm text-label-sm font-semibold">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>CMS Live</span>
            <span className="text-emerald-700/60 font-normal">
              ({isAdmissionOpen ? 'Admissions Open' : 'Closed'} &bull; {isResultsPublished ? 'Results Live' : 'Draft'})
            </span>
          </div>
        )}

        {/* Notification Bell (only shows alerts for permitted modules) */}
        {hasAnyNotif && (
          <div className="relative">
            <button
              onClick={() => setShowNotif((prev) => !prev)}
              className="p-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-all relative cursor-pointer"
              type="button"
              aria-label="Notifications"
            >
              <span className="material-symbols-outlined text-[20px]">notifications</span>
              {(pendingAdmissions > 0 || pendingUpdates > 0 || unpaidInvoices > 0) && (
                <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-primary-container rounded-full" />
              )}
            </button>

            {showNotif && (
              <div className="absolute right-0 top-12 w-72 bg-white rounded-2xl shadow-xl border border-outline-variant/30 p-3 z-50 space-y-2 text-xs">
                <div className="font-bold text-on-surface pb-1 border-b border-outline-variant/20">
                  Action Alerts
                </div>
                {canAdmissions && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateTab?.('admissions');
                      setShowNotif(false);
                    }}
                    className="w-full text-left p-2 rounded-xl hover:bg-surface-container-low flex justify-between cursor-pointer"
                  >
                    <span>Pending Admissions</span>
                    <strong className="text-primary-container">{pendingAdmissions}</strong>
                  </button>
                )}
                {canStudents && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateTab?.('students');
                      setShowNotif(false);
                    }}
                    className="w-full text-left p-2 rounded-xl hover:bg-surface-container-low flex justify-between cursor-pointer"
                  >
                    <span>Profile Update Requests</span>
                    <strong className="text-amber-700">{pendingUpdates}</strong>
                  </button>
                )}
                {canBilling && (
                  <button
                    type="button"
                    onClick={() => {
                      onNavigateTab?.('billing');
                      setShowNotif(false);
                    }}
                    className="w-full text-left p-2 rounded-xl hover:bg-surface-container-low flex justify-between cursor-pointer"
                  >
                    <span>Unpaid Fee Invoices</span>
                    <strong className="text-red-700">{unpaidInvoices}</strong>
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Institute Logo & Signed-In Role Card */}
        <div className="flex items-center gap-2.5 pl-2 border-l border-outline-variant/30">
          <div className="w-9 h-9 rounded-full bg-white border border-outline-variant/25 ring-2 ring-white/90 shadow-sm flex items-center justify-center overflow-hidden p-1 shrink-0">
            <BrandCrest
              crestUrl={crestUrl}
              schoolName={state.cmsConfig.schoolName}
              className="w-full h-full object-contain"
              fallbackClassName="w-full h-full rounded-full bg-primary-fixed/60 text-primary-container flex items-center justify-center"
              fallbackIconClassName="w-4 h-4"
            />
          </div>
          <div className="hidden md:flex flex-col text-left max-w-[180px]">
            <span className="font-title-md text-title-md text-on-surface leading-tight text-sm font-bold truncate">
              {displayStaffName}
            </span>
            <span className="font-label-sm text-label-sm text-on-surface-variant font-medium leading-tight text-[11px] truncate">
              {displayRoleLabel}
            </span>
          </div>
        </div>
      </div>
    </header>
  );
}
