/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { lazy, Suspense } from 'react';
import { createBrowserRouter, RouteObject, RouterProvider } from 'react-router-dom';
import { HelmetProvider } from 'react-helmet-async';
import { useTranslation } from 'react-i18next';
import { MainLayout } from './components/layout/MainLayout';
import { AdminAuthProvider } from './admin/AdminAuthContext';
import { SiteSettingsProvider } from './context/SiteSettingsContext';
import { ThemeProvider } from './context/ThemeContext';
import { Emblem } from './components/common/Emblem';

// Lazy-load all pages for optimal performance & code splitting
const Home = lazy(() => import('./pages/Home').then(m => ({ default: m.Home })));
const News = lazy(() => import('./pages/News').then(m => ({ default: m.News })));
const NewsDetail = lazy(() => import('./pages/NewsDetail').then(m => ({ default: m.NewsDetail })));
const CalendarPage = lazy(() => import('./pages/Calendar').then(m => ({ default: m.CalendarPage })));
const Downloads = lazy(() => import('./pages/Downloads').then(m => ({ default: m.Downloads })));
const AboutEmblem = lazy(() => import('./pages/about/AboutEmblem').then(m => ({ default: m.AboutEmblem })));
const AboutAuthority = lazy(() => import('./pages/about/AboutAuthority').then(m => ({ default: m.AboutAuthority })));
const AboutBoard = lazy(() => import('./pages/about/AboutBoard').then(m => ({ default: m.AboutBoard })));
const AboutAdvisors = lazy(() => import('./pages/about/AboutAdvisors').then(m => ({ default: m.AboutAdvisors })));
const AboutHall = lazy(() => import('./pages/about/AboutHall').then(m => ({ default: m.AboutHall })));
const Complaint = lazy(() => import('./pages/Complaint').then(m => ({ default: m.Complaint })));
const TrackComplaint = lazy(() => import('./pages/TrackComplaint').then(m => ({ default: m.TrackComplaint })));
const Contact = lazy(() => import('./pages/Contact').then(m => ({ default: m.Contact })));
const NotFound = lazy(() => import('./pages/NotFound').then(m => ({ default: m.NotFound })));
const AlumniDirectory = lazy(() => import('./pages/alumni/AlumniDirectory').then(m => ({ default: m.AlumniDirectory })));
const AlumniCohort = lazy(() => import('./pages/alumni/AlumniCohort').then(m => ({ default: m.AlumniCohort })));
const AlumniProfileRoute = lazy(() => import('./pages/alumni/AlumniProfileRoute').then(m => ({ default: m.AlumniProfileRoute })));
const AlumniSubmit = lazy(() => import('./pages/alumni/AlumniSubmit').then(m => ({ default: m.AlumniSubmit })));
const AlumniRequestPage = lazy(() => import('./pages/alumni/AlumniRequestPage').then(m => ({ default: m.AlumniRequestPage })));

// Admin Lazy Pages
const AdminLayout = lazy(() => import('./admin/AdminLayout').then(m => ({ default: m.AdminLayout })));
const AdminDashboard = lazy(() => import('./admin/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const AdminBanners = lazy(() => import('./admin/AdminBanners').then(m => ({ default: m.AdminBanners })));
const AdminNews = lazy(() => import('./admin/AdminNews').then(m => ({ default: m.AdminNews })));
const AdminEvents = lazy(() => import('./admin/AdminEvents').then(m => ({ default: m.AdminEvents })));
const AdminDownloads = lazy(() => import('./admin/AdminDownloads').then(m => ({ default: m.AdminDownloads })));
const AdminPeople = lazy(() => import('./admin/AdminPeople').then(m => ({ default: m.AdminPeople })));
const AdminCohorts = lazy(() => import('./admin/AdminCohorts').then(m => ({ default: m.AdminCohorts })));
const AdminAlumni = lazy(() => import('./admin/AdminAlumni').then(m => ({ default: m.AdminAlumni })));
const AdminAlumniInbox = lazy(() => import('./admin/AdminAlumniInbox').then(m => ({ default: m.AdminAlumniInbox })));
const AdminComplaints = lazy(() => import('./admin/AdminComplaints').then(m => ({ default: m.AdminComplaints })));
const AdminUsers = lazy(() => import('./admin/AdminUsers').then(m => ({ default: m.AdminUsers })));
const AdminSettings = lazy(() => import('./admin/AdminSettings').then(m => ({ default: m.AdminSettings })));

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
    children: publicChildrenRoutes,
  },

  // เส้นทางเว็บไซต์สาธารณะภาษาอังกฤษ
  {
    path: '/en',
    element: <MainLayout />,
    children: publicChildrenRoutes,
  },

  // Admin Portal with AdminLayout
  {
    path: '/admin',
    element: (
      <Suspense fallback={<PageFallback />}>
        <AdminLayout />
      </Suspense>
    ),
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
