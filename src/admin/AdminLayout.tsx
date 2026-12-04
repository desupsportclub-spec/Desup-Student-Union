/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useState } from 'react';
import { Link, Navigate, Outlet, useLocation } from 'react-router-dom';
import { SpeakerHigh, SpeakerSlash, List, X, CaretDown } from '@phosphor-icons/react';
import { useAdminAuth } from './AdminAuthContext';
import { AdminLogin } from './AdminLogin';
import { Emblem } from '../components/common/Emblem';
import {
  ComplaintAlertsProvider,
  usePendingComplaints,
} from './ComplaintAlertsContext';
import {
  AlumniAlertsProvider,
  usePendingAlumniAlerts,
} from './AlumniAlertsContext';
import { FirstLoginAlertsModal } from '../components/admin/FirstLoginAlertsModal';
import { NewComplaintToast } from '../components/admin/NewComplaintToast';
import { installAudioUnlock } from '../lib/alertSound';
import { ThemeSwitcher } from '../components/common/ThemeSwitcher';
import {
  DashboardIcon,
  NewsIcon,
  CalendarIcon,
  DocumentIcon,
  UsersIcon,
  ComplaintsIcon,
  BannersIcon,
  SettingsIcon,
  SecurityIcon,
  CohortIcon,
  AlumniRosterIcon,
  AlumniInboxIcon,
  SongsIcon,
  DisciplineIcon
} from '../components/admin/AdminIcons';

const PendingBadge: React.FC<{ count: number; pulseTick: number }> = ({ count, pulseTick }) => {
  if (count <= 0) return null;
  const display = count > 99 ? '99+' : String(count);

  return (
    <span className="relative ml-auto inline-flex items-center justify-center shrink-0">
      {pulseTick > 0 && (
        <span
          key={`ring-${pulseTick}`}
          aria-hidden="true"
          className="absolute inset-0 rounded-full border-2 border-error pointer-events-none animate-badge-ring"
        />
      )}
      <span
        key={`badge-${pulseTick}`}
        className={`h-5 min-w-[20px] px-1.5 rounded-full bg-error text-brand-contrast text-[11px] font-bold leading-none inline-flex items-center justify-center tabular-nums ${
          pulseTick > 0 ? 'animate-badge-pop' : ''
        }`}
      >
        {display}
      </span>
    </span>
  );
};

const AdminLayoutShell: React.FC = () => {
  const { user, role, logout, isAdmin, isSuperAdmin } = useAdminAuth();
  const { pendingCount, pulseTick, soundEnabled, toggleSound, indexError } = usePendingComplaints();
  const {
    totalPendingCount: alumniPendingCount,
    pulseTick: alumniPulseTick,
    indexError: alumniIndexError,
  } = usePendingAlumniAlerts();
  const location = useLocation();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  interface NavLinkItem {
    type?: 'link';
    path: string;
    label: string;
    icon: React.ReactNode;
    exact?: boolean;
    showAlumniBadge?: boolean;
    showPendingBadge?: boolean;
  }

  interface NavGroupItem {
    type: 'group';
    id: 'news-events' | 'alumni';
    label: string;
    icon: React.ReactNode;
    children: NavLinkItem[];
    showAlumniBadge?: boolean;
  }

  type NavEntry = NavLinkItem | NavGroupItem;

  const isLinkActive = (item: NavLinkItem) =>
    item.exact ? location.pathname === item.path : location.pathname.startsWith(item.path);

  const isNewsEventsPath = (pathname: string) =>
    pathname.startsWith('/admin/banners') ||
    pathname.startsWith('/admin/news') ||
    pathname.startsWith('/admin/events');

  const isAlumniPath = (pathname: string) =>
    pathname.startsWith('/admin/cohorts') ||
    pathname === '/admin/alumni' ||
    pathname.startsWith('/admin/alumni-inbox');

  const [openGroups, setOpenGroups] = useState<Record<'news-events' | 'alumni', boolean>>(() => ({
    'news-events': isNewsEventsPath(location.pathname),
    alumni: isAlumniPath(location.pathname),
  }));

  useEffect(() => {
    installAudioUnlock();
  }, []);

  useEffect(() => {
    if (isNewsEventsPath(location.pathname)) {
      setOpenGroups((prev) => (prev['news-events'] ? prev : { ...prev, 'news-events': true }));
    }
    if (isAlumniPath(location.pathname)) {
      setOpenGroups((prev) => (prev.alumni ? prev : { ...prev, alumni: true }));
    }
  }, [location.pathname]);

  if (!user) return null;

  const totalAlertsBadge = pendingCount + alumniPendingCount;

  const roleLabel =
    role === 'super_admin' ? 'Super Admin' :
    role === 'admin' ? 'Admin' : 'Editor';

  const roleBadgeColor =
    role === 'super_admin' ? 'bg-brand text-brand-contrast' :
    role === 'admin' ? 'bg-gold text-anchor-bg' : 'bg-brand-soft text-accent';

  const navEntries: NavEntry[] = [
    { path: '/admin', label: 'ภาพรวมระบบ', icon: <DashboardIcon />, exact: true },
    {
      type: 'group',
      id: 'news-events',
      label: 'ข่าวสารและกิจกรรม',
      icon: <NewsIcon />,
      children: [
        { path: '/admin/banners', label: 'แบนเนอร์หน้าแรก', icon: <BannersIcon /> },
        { path: '/admin/news', label: 'จัดการข่าวสาร', icon: <NewsIcon /> },
        { path: '/admin/events', label: 'ปฏิทินกิจกรรม', icon: <CalendarIcon /> },
      ],
    },
    { path: '/admin/downloads', label: 'เอกสารดาวน์โหลด', icon: <DocumentIcon /> },
    { path: '/admin/people', label: 'บุคลากร/ทำเนียบ', icon: <UsersIcon /> },
    { path: '/admin/songs', label: 'บทเพลงของโรงเรียน', icon: <SongsIcon /> },
    {
      type: 'group',
      id: 'alumni',
      label: 'ทำเนียบรุ่น',
      icon: <CohortIcon />,
      showAlumniBadge: true,
      children: [
        { path: '/admin/cohorts', label: 'รุ่นศิษย์เก่า', icon: <CohortIcon /> },
        { path: '/admin/alumni', label: 'ทำเนียบศิษย์เก่า', icon: <AlumniRosterIcon />, exact: true },
        { path: '/admin/alumni-inbox', label: 'กล่องรับศิษย์เก่า', icon: <AlumniInboxIcon />, showAlumniBadge: true },
      ],
    },
    { path: '/admin/complaints', label: 'เรื่องร้องเรียน/เสนอแนะ', icon: <ComplaintsIcon />, showPendingBadge: true },
    ...(isSuperAdmin ? [
      { path: '/admin/discipline', label: 'เข้าแถวสาย', icon: <DisciplineIcon /> }
    ] : []),
    ...(isAdmin ? [
      { path: '/admin/settings', label: 'ตั้งค่าเว็บไซต์', icon: <SettingsIcon /> },
      { path: '/admin/users', label: 'ผู้ดูแลระบบและสิทธิ์', icon: <SecurityIcon /> }
    ] : [])
  ];

  const toggleGroup = (id: 'news-events' | 'alumni') => {
    setOpenGroups((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderNavEntries = (isMobile = false) =>
    navEntries.map((entry) => {
      if (entry.type === 'group') {
        const isOpen = openGroups[entry.id];
        const hasActiveChild = entry.children.some((child) => isLinkActive(child));

        return (
          <div key={entry.id} className="space-y-0.5">
            <button
              type="button"
              onClick={() => toggleGroup(entry.id)}
              aria-expanded={isOpen}
              className={`w-full flex items-center gap-3 px-3 py-2 text-xs rounded-sm transition-colors cursor-pointer ${
                hasActiveChild && !isOpen
                  ? 'bg-brand-soft text-accent font-semibold border-l-2 border-gold'
                  : hasActiveChild
                  ? 'text-accent font-semibold hover:bg-bg-alt'
                  : 'text-text-muted hover:bg-bg-alt hover:text-heading'
              }`}
            >
              <span className={`shrink-0 ${hasActiveChild ? 'text-accent' : 'text-text-muted'}`}>
                {entry.icon}
              </span>
              <span className="truncate flex-1 text-left">{entry.label}</span>
              {!isOpen && entry.showAlumniBadge && alumniPendingCount > 0 && (
                <PendingBadge count={alumniPendingCount} pulseTick={alumniPulseTick} />
              )}
              <CaretDown
                size={13}
                weight="bold"
                aria-hidden="true"
                className={`shrink-0 transition-transform duration-200 ${
                  isOpen ? 'rotate-180 text-gold-text' : 'text-text-muted/80'
                }`}
              />
            </button>

            {isOpen && (
              <div className="ml-5 pl-2.5 border-l border-gold-border/25 space-y-0.5 py-0.5">
                {entry.children.map((child) => {
                  const active = isLinkActive(child);
                  return (
                    <Link
                      key={child.path}
                      to={child.path}
                      onClick={isMobile ? () => setMobileSidebarOpen(false) : undefined}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 text-xs rounded-sm transition-colors ${
                        active
                          ? 'bg-brand-soft text-accent font-semibold border-l-2 border-gold -ml-[2px]'
                          : isMobile
                          ? 'text-text-muted hover:bg-brand-soft/60 hover:text-heading'
                          : 'text-text-muted hover:bg-bg-alt hover:text-heading'
                      }`}
                    >
                      <span className={`shrink-0 ${active ? 'text-accent' : 'text-text-muted'}`}>
                        {child.icon}
                      </span>
                      <span className="truncate">{child.label}</span>
                      {child.showAlumniBadge && (
                        <PendingBadge count={alumniPendingCount} pulseTick={alumniPulseTick} />
                      )}
                      {child.showPendingBadge && (
                        <PendingBadge count={pendingCount} pulseTick={pulseTick} />
                      )}
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        );
      }

      const active = isLinkActive(entry);
      return (
        <Link
          key={entry.path}
          to={entry.path}
          onClick={isMobile ? () => setMobileSidebarOpen(false) : undefined}
          className={`flex items-center gap-3 px-3 py-2 text-xs rounded-sm transition-colors ${
            active
              ? 'bg-brand-soft text-accent font-semibold border-l-2 border-gold'
              : isMobile
              ? 'text-text-muted hover:bg-brand-soft/60 hover:text-heading'
              : 'text-text-muted hover:bg-bg-alt hover:text-heading'
          }`}
        >
          <span className={`shrink-0 ${active ? 'text-accent' : 'text-text-muted'}`}>
            {entry.icon}
          </span>
          <span className="truncate">{entry.label}</span>
          {entry.showAlumniBadge && (
            <PendingBadge count={alumniPendingCount} pulseTick={alumniPulseTick} />
          )}
          {entry.showPendingBadge && (
            <PendingBadge count={pendingCount} pulseTick={pulseTick} />
          )}
        </Link>
      );
    });

  return (
    <div className="min-h-screen bg-bg-alt flex text-text font-sans">
      {/* Desktop Sidebar (Left) */}
      <aside className="hidden md:flex flex-col w-64 bg-surface-elevated border-r border-gold-border/20 shrink-0 justify-between">
        <div>
          {/* Header with Emblem */}
          <div className="p-6 border-b border-gold-border/15 flex items-center gap-3">
            <Emblem size={40} />
            <div>
              <h2 className="font-serif text-sm font-semibold text-heading leading-tight">
                องค์การนักเรียน
              </h2>
              <span className="text-[10px] text-gold-text uppercase tracking-wider">Admin Portal</span>
            </div>
          </div>

          {/* User profile brief */}
          <div className="p-4 border-b border-gold-border/15 bg-surface flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-brand text-brand-contrast flex items-center justify-center font-bold text-xs uppercase">
              {user.displayName?.[0] || user.email?.[0] || 'A'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-heading truncate">
                {user.displayName || user.email}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className={`text-[9px] px-2 py-0.5 rounded font-medium ${roleBadgeColor}`}>
                  {roleLabel}
                </span>
              </div>
            </div>
          </div>

          {/* Nav Items */}
          <nav className="p-3 space-y-1">
            {renderNavEntries(false)}
          </nav>
        </div>

        {/* Footer Sidebar Actions */}
        <div className="p-4 border-t border-gold-border/15 space-y-2.5">
          {/* สลับโหมดสว่าง / มืด สำหรับผู้ดูแลระบบ */}
          <div className="flex items-center justify-between gap-2 pb-1">
            <span className="text-[11px] text-text-muted font-medium">ธีมหน้าจอ</span>
            <ThemeSwitcher variant="dropdown" dropUp className="shrink-0" />
          </div>

          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={soundEnabled}
            className="w-full flex items-center justify-between px-3 py-1.5 text-xs border border-gold-border/25 bg-surface hover:bg-brand-soft/60 text-heading rounded-sm transition-colors"
            title={soundEnabled ? 'ปิดเสียงแจ้งเตือนเรื่องร้องเรียน' : 'เปิดเสียงแจ้งเตือนเรื่องร้องเรียน'}
          >
            <span className="inline-flex items-center gap-2">
              {soundEnabled ? (
                <SpeakerHigh size={15} weight="light" className="text-accent" />
              ) : (
                <SpeakerSlash size={15} weight="light" className="text-text-muted" />
              )}
              <span>เสียงแจ้งเตือน</span>
            </span>
            <span
              className={`text-[10px] font-semibold ${
                soundEnabled ? 'text-success' : 'text-text-muted'
              }`}
            >
              {soundEnabled ? 'เปิด' : 'ปิด'}
            </span>
          </button>
          <Link
            to="/"
            className="block text-center text-xs py-1.5 border border-gold-border/25 text-text-muted hover:text-accent hover:bg-bg-alt rounded-sm transition-colors"
          >
            ← ดูหน้าเว็บจริง
          </Link>
          <button
            onClick={() => logout()}
            className="w-full text-center text-xs py-1.5 bg-error-bg text-error hover:bg-error/15 rounded-sm transition-colors"
          >
            ออกจากระบบ
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Mobile Top Header */}
        <header className="md:hidden bg-surface-elevated border-b border-gold-border/20 px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Emblem size={28} />
            <span className="font-serif text-sm font-semibold text-heading truncate">
              ระบบจัดการหลังบ้าน
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeSwitcher variant="dropdown" />
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
              aria-expanded={mobileSidebarOpen}
              aria-label={
                totalAlertsBadge > 0
                  ? `เปิดเมนูผู้ดูแลระบบ (มีรายการรอดำเนินการ ${totalAlertsBadge} รายการ)`
                  : 'เปิดเมนูผู้ดูแลระบบ'
              }
              className="relative inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 border border-gold-border/30 rounded-sm text-heading bg-surface hover:bg-bg-alt"
            >
              {mobileSidebarOpen ? <X size={15} /> : <List size={15} />}
              <span>เมนู</span>
              {totalAlertsBadge > 0 && (
                <span
                  aria-hidden="true"
                  className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-error ring-2 ring-surface-elevated"
                />
              )}
            </button>
          </div>
        </header>

        {/* Mobile Sidebar Overlay */}
        {mobileSidebarOpen && (
          <div className="md:hidden bg-surface-elevated border-b border-gold-border/25 p-4 space-y-1.5">
            {renderNavEntries(true)}
            <div className="pt-2 border-t border-gold-border/15 space-y-2">
              <div className="flex items-center justify-between gap-2 px-1 py-1">
                <span className="text-xs text-text-muted">ธีมหน้าจอ</span>
                <ThemeSwitcher variant="dropdown" dropUp />
              </div>
              <button
                type="button"
                onClick={toggleSound}
                aria-pressed={soundEnabled}
                className="w-full flex items-center justify-between px-3 py-2 text-xs border border-gold-border/25 bg-surface rounded-sm text-heading"
              >
                <span className="inline-flex items-center gap-2">
                  {soundEnabled ? (
                    <SpeakerHigh size={15} weight="light" className="text-accent" />
                  ) : (
                    <SpeakerSlash size={15} weight="light" className="text-text-muted" />
                  )}
                  <span>เสียงแจ้งเตือน</span>
                </span>
                <span className={`text-[10px] font-semibold ${soundEnabled ? 'text-success' : 'text-text-muted'}`}>
                  {soundEnabled ? 'เปิด' : 'ปิด'}
                </span>
              </button>
              <div className="flex gap-2">
                <Link to="/" className="text-xs py-1.5 px-3 border border-gold-border/25 text-text rounded text-center flex-1 hover:bg-bg-alt">
                  ไปหน้าเว็บ
                </Link>
                <button
                  onClick={() => logout()}
                  className="text-xs py-1.5 px-3 bg-error-bg text-error rounded text-center hover:bg-error/15"
                >
                  ออกจากระบบ
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Content Outlet */}
        <main className="p-4 sm:p-6 md:p-10 flex-1 overflow-y-auto">
          {(indexError || alumniIndexError) && (
            <div className="mb-4 p-3 bg-warning-bg border-l-4 border-warning text-xs text-warning rounded-sm">
              การแจ้งเตือนแบบเรียลไทม์ต้องสร้างดัชนี (Firestore Index) เพิ่มเติม: {indexError || alumniIndexError}
            </div>
          )}
          <Outlet />
        </main>
      </div>

      {/* First-login summary modal & Live top-right toast */}
      <FirstLoginAlertsModal />
      <NewComplaintToast />
    </div>
  );
};

const DisciplineLayoutShell: React.FC = () => {
  const { user, logout } = useAdminAuth();
  const location = useLocation();
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);

  if (!user) return null;

  if (!location.pathname.startsWith('/admin/discipline')) {
    return <Navigate to="/admin/discipline" replace />;
  }

  const isDisciplineActive = location.pathname.startsWith('/admin/discipline');

  return (
    <div className="min-h-screen bg-bg-alt flex text-text font-sans">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex flex-col w-64 bg-surface-elevated border-r border-gold-border/20 shrink-0 justify-between">
        <div>
          <div className="p-6 border-b border-gold-border/15 flex items-center gap-3">
            <Emblem size={40} />
            <div>
              <h2 className="font-serif text-sm font-semibold text-heading leading-tight">
                องค์การนักเรียน
              </h2>
              <span className="text-[10px] text-gold-text uppercase tracking-wider">ฝ่ายวินัยนักเรียน</span>
            </div>
          </div>

          <div className="p-4 border-b border-gold-border/15 bg-surface flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-brand text-brand-contrast flex items-center justify-center font-bold text-xs uppercase">
              {user.displayName?.[0] || user.email?.[0] || 'D'}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold text-heading truncate">
                {user.displayName || user.email}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[9px] px-2 py-0.5 rounded font-medium bg-warning-bg text-warning border border-warning/30">
                  ฝ่ายวินัยนักเรียน
                </span>
              </div>
            </div>
          </div>

          <nav className="p-3 space-y-1">
            <Link
              to="/admin/discipline"
              className={`flex items-center gap-3 px-3 py-2 text-xs rounded-sm transition-colors ${
                isDisciplineActive
                  ? 'bg-brand-soft text-accent font-semibold border-l-2 border-gold'
                  : 'text-text-muted hover:bg-bg-alt hover:text-heading'
              }`}
            >
              <span className={`shrink-0 ${isDisciplineActive ? 'text-accent' : 'text-text-muted'}`}>
                <DisciplineIcon />
              </span>
              <span className="truncate">เข้าแถวสาย</span>
            </Link>
          </nav>
        </div>

        <div className="p-4 border-t border-gold-border/15 space-y-2.5">
          <div className="flex items-center justify-between gap-2 pb-1">
            <span className="text-[11px] text-text-muted font-medium">ธีมหน้าจอ</span>
            <ThemeSwitcher variant="dropdown" dropUp className="shrink-0" />
          </div>
          <Link
            to="/"
            className="block text-center text-xs py-1.5 border border-gold-border/25 text-text-muted hover:text-accent hover:bg-bg-alt rounded-sm transition-colors"
          >
            ← ดูหน้าเว็บจริง
          </Link>
          <button
            type="button"
            onClick={() => logout()}
            className="w-full text-center text-xs py-1.5 bg-error-bg text-error hover:bg-error/15 rounded-sm transition-colors"
          >
            ออกจากระบบ
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="md:hidden bg-surface-elevated border-b border-gold-border/20 px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Emblem size={28} />
            <span className="font-serif text-sm font-semibold text-heading truncate">
              ฝ่ายวินัยนักเรียน
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <ThemeSwitcher variant="dropdown" />
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
              aria-expanded={mobileSidebarOpen}
              aria-label="เปิดเมนูฝ่ายวินัยนักเรียน"
              className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1.5 border border-gold-border/30 rounded-sm text-heading bg-surface hover:bg-bg-alt"
            >
              {mobileSidebarOpen ? <X size={15} /> : <List size={15} />}
              <span>เมนู</span>
            </button>
          </div>
        </header>

        {mobileSidebarOpen && (
          <div className="md:hidden bg-surface-elevated border-b border-gold-border/25 p-4 space-y-2">
            <Link
              to="/admin/discipline"
              onClick={() => setMobileSidebarOpen(false)}
              className={`flex items-center gap-3 px-3 py-2 text-xs rounded-sm transition-colors ${
                isDisciplineActive
                  ? 'bg-brand-soft text-accent font-semibold border-l-2 border-gold'
                  : 'text-text-muted hover:bg-brand-soft/60 hover:text-heading'
              }`}
            >
              <DisciplineIcon />
              <span>เข้าแถวสาย</span>
            </Link>
            <div className="pt-2 border-t border-gold-border/15 flex gap-2">
              <Link
                to="/"
                className="text-xs py-1.5 px-3 border border-gold-border/25 text-text rounded text-center flex-1 hover:bg-bg-alt"
              >
                ไปหน้าเว็บ
              </Link>
              <button
                type="button"
                onClick={() => logout()}
                className="text-xs py-1.5 px-3 bg-error-bg text-error rounded text-center hover:bg-error/15"
              >
                ออกจากระบบ
              </button>
            </div>
          </div>
        )}

        <main className="p-4 sm:p-6 md:p-10 flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
};

export const AdminLayout: React.FC = () => {
  const { user, role, isAuthorized, loading } = useAdminAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-bg flex flex-col items-center justify-center">
        <Emblem size={48} animate />
        <p className="text-xs text-gold-text mt-4 font-serif">กำลังตรวจสอบสิทธิ์ผู้ดูแลระบบ...</p>
      </div>
    );
  }

  if (!user || !isAuthorized) {
    return <AdminLogin />;
  }

  if (role === 'discipline') {
    return <DisciplineLayoutShell />;
  }

  return (
    <ComplaintAlertsProvider>
      <AlumniAlertsProvider>
        <AdminLayoutShell />
      </AlumniAlertsProvider>
    </ComplaintAlertsProvider>
  );
};
