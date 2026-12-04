/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense } from 'react';
import { createBrowserRouter, RouteObject, RouterProvider } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { useTranslation } from 'react-i18next';
import { MainLayout } from './components/layout/MainLayout';
import { AdminAuthProvider } from './admin/AdminAuthContext';
import { SiteSettingsProvider } from './context/SiteSettingsContext';
import { ThemeProvider } from './context/ThemeContext';
import { Emblem } from './components/common/Emblem';
import { RouteErrorFallback } from './components/common/RouteErrorFallback';
import { lazyWithRetry } from './lib/lazyWithRetry';

// Lazy-load all pages with retry & stale-chunk recovery
const Home = lazyWithRetry(() => import('./pages/Home').then(m => ({ default: m.Home })));
const News = lazyWithRetry(() => import('./pages/News').then(m => ({ default: m.News })));
const NewsDetail = lazyWithRetry(() => import('./pages/NewsDetail').then(m => ({ default: m.NewsDetail })));
const CalendarPage = lazyWithRetry(() => import('./pages/Calendar').then(m => ({ default: m.CalendarPage })));
const Downloads = lazyWithRetry(() => import('./pages/Downloads').then(m => ({ default: m.Downloads })));
const AboutEmblem = lazyWithRetry(() => import('./pages/about/AboutEmblem').then(m => ({ default: m.AboutEmblem })));
const AboutAuthority = lazyWithRetry(() => import('./pages/about/AboutAuthority').then(m => ({ default: m.AboutAuthority })));
const AboutBoard = lazyWithRetry(() => import('./pages/about/AboutBoard').then(m => ({ default: m.AboutBoard })));
const AboutAdvisors = lazyWithRetry(() => import('./pages/about/AboutAdvisors').then(m => ({ default: m.AboutAdvisors })));
const AdvisorProfileRoute = lazyWithRetry(() => import('./pages/about/AdvisorProfileRoute').then(m => ({ default: m.AdvisorProfileRoute })));
const AboutHall = lazyWithRetry(() => import('./pages/about/AboutHall').then(m => ({ default: m.AboutHall })));
const AboutSongs = lazyWithRetry(() => import('./pages/about/AboutSongs').then(m => ({ default: m.AboutSongs })));
const Complaint = lazyWithRetry(() => import('./pages/Complaint').then(m => ({ default: m.Complaint })));
const TrackComplaint = lazyWithRetry(() => import('./pages/TrackComplaint').then(m => ({ default: m.TrackComplaint })));
const Contact = lazyWithRetry(() => import('./pages/Contact').then(m => ({ default: m.Contact })));
const NotFound = lazyWithRetry(() => import('./pages/NotFound').then(m => ({ default: m.NotFound })));
const AlumniDirectory = lazyWithRetry(() => import('./pages/alumni/AlumniDirectory').then(m => ({ default: m.AlumniDirectory })));
const AlumniCohort = lazyWithRetry(() => import('./pages/alumni/AlumniCohort').then(m => ({ default: m.AlumniCohort })));
const AlumniProfileRoute = lazyWithRetry(() => import('./pages/alumni/AlumniProfileRoute').then(m => ({ default: m.AlumniProfileRoute })));
const AlumniSubmit = lazyWithRetry(() => import('./pages/alumni/AlumniSubmit').then(m => ({ default: m.AlumniSubmit })));
const AlumniRequestPage = lazyWithRetry(() => import('./pages/alumni/AlumniRequestPage').then(m => ({ default: m.AlumniRequestPage })));

// Admin Lazy Pages
const AdminLayout = lazyWithRetry(() => import('./admin/AdminLayout').then(m => ({ default: m.AdminLayout })));
const AdminDashboard = lazyWithRetry(() => import('./admin/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const AdminBanners = lazyWithRetry(() => import('./admin/AdminBanners').then(m => ({ default: m.AdminBanners })));
const AdminNews = lazyWithRetry(() => import('./admin/AdminNews').then(m => ({ default: m.AdminNews })));
const AdminEvents = lazyWithRetry(() => import('./admin/AdminEvents').then(m => ({ default: m.AdminEvents })));
const AdminDownloads = lazyWithRetry(() => import('./admin/AdminDownloads').then(m => ({ default: m.AdminDownloads })));
const AdminPeople = lazyWithRetry(() => import('./admin/AdminPeople').then(m => ({ default: m.AdminPeople })));
const AdminSongs = lazyWithRetry(() => import('./admin/AdminSongs').then(m => ({ default: m.AdminSongs })));
const AdminCohorts = lazyWithRetry(() => import('./admin/AdminCohorts').then(m => ({ default: m.AdminCohorts })));
const AdminAlumni = lazyWithRetry(() => import('./admin/AdminAlumni').then(m => ({ default: m.AdminAlumni })));
const AdminAlumniInbox = lazyWithRetry(() => import('./admin/AdminAlumniInbox').then(m => ({ default: m.AdminAlumniInbox })));
const AdminComplaints = lazyWithRetry(() => import('./admin/AdminComplaints').then(m => ({ default: m.AdminComplaints })));
const AdminUsers = lazyWithRetry(() => import('./admin/AdminUsers').then(m => ({ default: m.AdminUsers })));
const AdminSettings = lazyWithRetry(() => import('./admin/AdminSettings').then(m => ({ default: m.AdminSettings })));
const AdminDiscipline = lazyWithRetry(() => import('./admin/AdminDiscipline').then(m => ({ default: m.AdminDiscipline })));
const AdminDisciplinePrint = lazyWithRetry(() => import('./admin/AdminDisciplinePrint').then(m => ({ default: m.AdminDisciplinePrint })));

// ตัวแสดงสถานะระหว่างโหลดหน้าแบบ Lazy Load
const PageFallback: React.FC = () => {
  const { t } = useTranslation();
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center p-12">
      <Emblem size={44} animate />
      <span className="text-xs text-gold-text mt-4 font-serif tracking-wider">{t('site.loading')}</span>
    </div>
  );
};

// เส้นทางหน้าเว็บไซต์สาธารณะที่ใช้ร่วมกันทั้งภาษาไทย (/) และภาษาอังกฤษ (/en)
const publicChildrenRoutes: RouteObject[] = [
  {
    index: true,
    element: (
      <Suspense fallback={<PageFallback />}>
        <Home />
      </Suspense>
    ),
  },
  {
    path: 'news',
    element: (
      <Suspense fallback={<PageFallback />}>
        <News />
      </Suspense>
    ),
  },
  {
    path: 'news/:category',
    element: (
      <Suspense fallback={<PageFallback />}>
        <News />
      </Suspense>
    ),
  },
  {
    path: 'news/read/:id',
    element: (
      <Suspense fallback={<PageFallback />}>
        <NewsDetail />
      </Suspense>
    ),
  },
  {
    path: 'calendar',
    element: (
      <Suspense fallback={<PageFallback />}>
        <CalendarPage />
      </Suspense>
    ),
  },
  {
    path: 'downloads',
    element: (
      <Suspense fallback={<PageFallback />}>
        <Downloads />
      </Suspense>
    ),
  },
  {
    path: 'about/emblem',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AboutEmblem />
      </Suspense>
    ),
  },
  {
    path: 'about/authority',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AboutAuthority />
      </Suspense>
    ),
  },
  {
    path: 'about/board',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AboutBoard />
      </Suspense>
    ),
  },
  {
    path: 'about/advisors',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AboutAdvisors />
      </Suspense>
    ),
    children: [
      {
        path: ':personId',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdvisorProfileRoute />
          </Suspense>
        ),
      },
    ],
  },
  {
    path: 'about/hall',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AboutHall />
      </Suspense>
    ),
  },
  {
    path: 'about/songs',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AboutSongs />
      </Suspense>
    ),
  },
  {
    path: 'complaint',
    element: (
      <Suspense fallback={<PageFallback />}>
        <Complaint />
      </Suspense>
    ),
  },
  {
    path: 'track',
    element: (
      <Suspense fallback={<PageFallback />}>
        <TrackComplaint />
      </Suspense>
    ),
  },
  {
    path: 'contact',
    element: (
      <Suspense fallback={<PageFallback />}>
        <Contact />
      </Suspense>
    ),
  },
  {
    path: 'alumni',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AlumniDirectory />
      </Suspense>
    ),
  },
  {
    path: 'alumni/submit',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AlumniSubmit />
      </Suspense>
    ),
  },
  {
    path: 'alumni/request',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AlumniRequestPage />
      </Suspense>
    ),
  },
  {
    path: 'alumni/:cohortId',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AlumniCohort />
      </Suspense>
    ),
    children: [
      {
        path: ':alumniId',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AlumniProfileRoute />
          </Suspense>
        ),
      },
    ],
  },
  {
    path: '*',
    element: (
      <Suspense fallback={<PageFallback />}>
        <NotFound />
      </Suspense>
    ),
  },
];

const router = createBrowserRouter([
  // เส้นทางเว็บไซต์สาธารณะภาษาไทย (ค่าเริ่มต้น)
  {
    path: '/',
    element: <MainLayout />,
    errorElement: <RouteErrorFallback />,
    children: publicChildrenRoutes,
  },

  // เส้นทางเว็บไซต์สาธารณะภาษาอังกฤษ
  {
    path: '/en',
    element: <MainLayout />,
    errorElement: <RouteErrorFallback />,
    children: publicChildrenRoutes,
  },

  // Standalone printable report view for Student Discipline (no Admin sidebar/header)
  {
    path: '/admin/discipline/report/print',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AdminDisciplinePrint />
      </Suspense>
    ),
    errorElement: <RouteErrorFallback />,
  },

  // Admin Portal with AdminLayout
  {
    path: '/admin',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AdminLayout />
      </Suspense>
    ),
    errorElement: <RouteErrorFallback />,
    children: [
      {
        index: true,
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminDashboard />
          </Suspense>
        ),
      },
      {
        path: 'banners',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminBanners />
          </Suspense>
        ),
      },
      {
        path: 'news',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminNews />
          </Suspense>
        ),
      },
      {
        path: 'events',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminEvents />
          </Suspense>
        ),
      },
      {
        path: 'downloads',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminDownloads />
          </Suspense>
        ),
      },
      {
        path: 'people',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminPeople />
          </Suspense>
        ),
      },
      {
        path: 'songs',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminSongs />
          </Suspense>
        ),
      },
      {
        path: 'cohorts',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminCohorts />
          </Suspense>
        ),
      },
      {
        path: 'alumni',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminAlumni />
          </Suspense>
        ),
      },
      {
        path: 'alumni-inbox',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminAlumniInbox />
          </Suspense>
        ),
      },
      {
        path: 'complaints',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminComplaints />
          </Suspense>
        ),
      },
      {
        path: 'discipline',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminDiscipline initialTab="today" />
          </Suspense>
        ),
      },
      {
        path: 'discipline/report',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminDiscipline initialTab="report" />
          </Suspense>
        ),
      },
      {
        path: 'users',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminUsers />
          </Suspense>
        ),
      },
      {
        path: 'settings',
        element: (
          <Suspense fallback={<PageFallback />}>
            <AdminSettings />
          </Suspense>
        ),
      },
    ],
  },
]);

export default function App() {
  return (
    <ThemeProvider>
      <HelmetProvider>
        <AdminAuthProvider>
          <SiteSettingsProvider>
            <RouterProvider router={router} />
          </SiteSettingsProvider>
        </AdminAuthProvider>
      </HelmetProvider>
    </ThemeProvider>
  );
}
