'use client';

import { useState, useEffect, useMemo } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useERPStore } from '@/lib/store';
import { resolveEffectivePermissions } from '@/lib/rbac';
import AdminSidebar, { AdminTab } from '@/components/admin/AdminSidebar';
import AdminHeader from '@/components/admin/AdminHeader';

function TabLoadingFallback() {
  return (
    <div className="p-8 rounded-2xl bg-surface-container-low/50 border border-outline-variant/20 text-xs font-semibold text-on-surface-variant animate-pulse">
      Loading module...
    </div>
  );
}

const DashboardTab = dynamic(() => import('@/components/admin/DashboardTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const CMSTab = dynamic(() => import('@/components/admin/CMSTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const AcademicsSetupTab = dynamic(() => import('@/components/admin/AcademicsSetupTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const StudentsTab = dynamic(() => import('@/components/admin/StudentsTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const TeachersTab = dynamic(() => import('@/components/admin/TeachersTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const AdmissionsTab = dynamic(() => import('@/components/admin/AdmissionsTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const ExaminationsTab = dynamic(() => import('@/components/admin/ExaminationsTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const DocumentsTab = dynamic(() => import('@/components/admin/DocumentsTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const BillingTab = dynamic(() => import('@/components/admin/BillingTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const SmsTab = dynamic(() => import('@/components/admin/SmsTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const SystemTab = dynamic(() => import('@/components/admin/SystemTab'), {
  ssr: false,
  loading: TabLoadingFallback,
});
const DailyAttendancePanel = dynamic(() => import('@/components/common/DailyAttendancePanel'), {
  ssr: false,
  loading: TabLoadingFallback,
});

export default function CustomAdminPage() {
  const router = useRouter();
  const { state, authSession, isHydrated, dbStatus, clearDbError } = useERPStore();
  const { cmsConfig, currentUser } = state;

  const allowedTabs = useMemo<AdminTab[]>(() => {
    const role = authSession?.portal === 'admin' ? authSession.role : currentUser.role;
    const customPerms = authSession?.portal === 'admin' ? authSession.permissions : undefined;
    return resolveEffectivePermissions(role, customPerms);
  }, [authSession, currentUser.role]);

  const [activeTab, setActiveTab] = useState<AdminTab>('dashboard');
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [desktopSidebarCollapsed, setDesktopSidebarCollapsed] = useState(false);

  const effectiveTab: AdminTab | null = allowedTabs.includes(activeTab)
    ? activeTab
    : (allowedTabs[0] ?? null);

  const navigateTab = (tab: AdminTab) => {
    if (allowedTabs.includes(tab)) {
      setActiveTab(tab);
    }
  };

  useEffect(() => {
    if (isHydrated && (!currentUser || !currentUser.isLoggedIn)) {
      router.push('/custom/admin/login');
    }
  }, [isHydrated, currentUser, router]);

  if (!isHydrated) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center p-8 text-xs font-semibold text-on-surface-variant">
        Loading ERP Command Center...
      </div>
    );
  }

  return (
    <div className="bg-background font-body-md text-on-surface antialiased selection:bg-primary-fixed selection:text-on-primary-fixed min-h-screen relative overflow-x-hidden">
      {/* Dynamic Atmospheric Blurred Glow Underlay */}
      <div className="fixed inset-0 pointer-events-none -z-10 overflow-hidden no-print">
        <div className="absolute -top-32 left-1/3 w-[550px] h-[550px] bg-secondary-fixed/20 rounded-full blur-[140px]" />
        <div className="absolute bottom-10 right-10 w-[450px] h-[450px] bg-primary-fixed/20 rounded-full blur-[120px]" />
      </div>

      {/* Responsive Fixed Aside / Sidebar (strictly filtered by permitted modules) */}
      <AdminSidebar
        activeTab={effectiveTab ?? 'dashboard'}
        setActiveTab={navigateTab}
        crestUrl={cmsConfig.crestUrl}
        allowedTabs={allowedTabs}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        desktopCollapsed={desktopSidebarCollapsed}
        onToggleDesktopCollapse={() => setDesktopSidebarCollapsed((p) => !p)}
      />

      {/* Main Administrative Layout Container */}
      <div
        className={`${
          desktopSidebarCollapsed ? 'lg:pl-0' : 'lg:pl-64'
        } print:pl-0 flex flex-col min-h-screen transition-all duration-200`}
      >
        {/* Responsive Fixed Administrative Header (shows Institute Logo, not Head Teacher photo) */}
        <AdminHeader
          crestUrl={cmsConfig.crestUrl}
          isAdmissionOpen={cmsConfig.isAdmissionOpen}
          isResultsPublished={cmsConfig.isResultsPublished}
          allowedTabs={allowedTabs}
          onToggleMobileSidebar={() => setMobileSidebarOpen((p) => !p)}
          desktopSidebarCollapsed={desktopSidebarCollapsed}
          onToggleDesktopSidebar={() => setDesktopSidebarCollapsed((p) => !p)}
          onNavigateTab={navigateTab}
        />

        {/* Dynamic Main Workspace Area */}
        <main className="w-full flex-1 pt-20 px-4 sm:px-8 py-8 print:pt-0 print:px-0 print:py-0 bg-transparent">
          {dbStatus.lastMutationError && (
            <div className="mb-5 p-3.5 rounded-2xl bg-error-container/35 border border-error/30 text-error text-xs font-semibold flex items-center justify-between gap-3 no-print">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[18px] shrink-0">error</span>
                <span>Save failed: {dbStatus.lastMutationError}</span>
              </div>
              <button
                type="button"
                onClick={clearDbError}
                className="px-2.5 py-1 rounded-lg bg-white/80 hover:bg-white text-error border border-error/25 text-[11px] font-bold cursor-pointer shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {!effectiveTab ? (
            <div className="max-w-lg mx-auto mt-16 p-8 rounded-3xl bg-white border border-outline-variant/25 text-center space-y-2 shadow-sm">
              <h2 className="text-base font-bold text-on-surface">No Modules Assigned</h2>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                Your account does not currently have access to any ERP module. Please contact the Super Admin to assign permissions.
              </p>
            </div>
          ) : (
            <>
              {effectiveTab === 'dashboard' && allowedTabs.includes('dashboard') && (
                <DashboardTab setActiveTab={navigateTab} />
              )}
              {effectiveTab === 'cms' && allowedTabs.includes('cms') && <CMSTab />}
              {effectiveTab === 'academics' && allowedTabs.includes('academics') && <AcademicsSetupTab />}
              {effectiveTab === 'students' && allowedTabs.includes('students') && <StudentsTab />}
              {effectiveTab === 'attendance' && allowedTabs.includes('attendance') && (
                <DailyAttendancePanel mode="admin" />
              )}
              {effectiveTab === 'teachers' && allowedTabs.includes('teachers') && <TeachersTab />}
              {effectiveTab === 'admissions' && allowedTabs.includes('admissions') && <AdmissionsTab />}
              {effectiveTab === 'examinations' && allowedTabs.includes('examinations') && <ExaminationsTab />}
              {effectiveTab === 'documents' && allowedTabs.includes('documents') && <DocumentsTab />}
              {effectiveTab === 'billing' && allowedTabs.includes('billing') && <BillingTab />}
              {effectiveTab === 'sms' && allowedTabs.includes('sms') && <SmsTab />}
              {effectiveTab === 'system' && allowedTabs.includes('system') && <SystemTab />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
