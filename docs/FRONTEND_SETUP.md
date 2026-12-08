# Frontend Setup Guide

## Stack
- **React 18** + **Vite 6** (`client/`)
- **React Router v6**
- **Tailwind CSS 3**
- **Axios** API client with interceptors
- **react-hot-toast** notifications
- **recharts** charts/visualizations
- **lucide-react** icons
- Custom i18n context (English/Urdu, RTL)

## Location & Scripts
From `client/` (or via root workspace):
```bash
# from root
npm run dev:client
npm run build

# from client/
npm run dev      # vite --host
npm run build    # vite build
npm run preview  # vite preview --host
```

Build output: `client/dist/` (served as static assets in production).

## Environment / API Configuration
- API base URL: `import.meta.env.VITE_API_URL || '/api'` (`client/src/api/client.js`)
- Dev proxy: Vite proxies `/api` to the origin from `VITE_API_URL` or `http://localhost:5000` (`client/vite.config.js`)
- For local development with `npm run dev` (root or client), default proxy works without extra env vars if API runs on port 5000.
- For production builds, set `VITE_API_URL` at build time to an HTTPS API origin ending exactly in `/api` (e.g. `https://api.example.com/api`). The build rejects missing or malformed production values; credentials, query strings, and fragments are not allowed.

## Application Structure
- `src/main.jsx`: mounts app with router, i18n/auth providers, toaster
- `src/App.jsx`: route definitions and role-based route groups
- `src/context/AuthContext.jsx`: auth state/token persistence, `/auth/me` bootstrap, login/logout, change-password (fresh JWT), forced-password-change state
- `src/utils/authStorage.js`: secure remember-me persistence (`localStorage` when remembered, otherwise `sessionStorage`)
- `src/context/I18nContext.jsx`: language toggle, `t()` translations, RTL (`dir=ltr|rtl`, `lang=en|ur`) persisted in `localStorage` (`mms_lang`)
- `src/api/client.js`: Axios instance, bearer token injection, 401 session handling/redirect, error toasts, `download()` helper for PDF/Excel
- `src/components/`: `Layout`, `ProtectedRoute`, shared UI primitives, charts
- `src/pages/`: feature screens (Dashboard, Students, StudentProfile, Teachers, Parents, Classes, Attendance, DailyReports, Permissions, ParaExams, Reports, Notifications, Users, Login, ChangePassword)

## Routing & Access
- Public: `/login`
- Onboarding: `/change-password` (protected for all roles; forced when `mustChangePassword` is true)
- Protected role areas:
  - `/admin/*` (admin): dashboard, students(+profile), teachers, parents, classes, attendance, reports (daily), permissions, para exams, reports/analytics, notifications, users
  - `/teacher/*` (teacher): dashboard, students(+profile), attendance, reports (daily), permissions, para exams, notifications. There is **no** `/teacher/classes` client route; teachers see class information through class-scoped API data on their other pages.
  - `/parent/*` (parent): dashboard (`/parent`), children (`/parent/children`, `/parent/children/:id`), attendance (`/parent/attendance`), permissions (`/parent/permissions`), para (`/parent/para`), notifications (`/parent/notifications`)
- Parent topbar search navigates to `/parent/children?search=...` (other roles search their `students` page).
- `ProtectedRoute` enforces authentication and allowed roles; unauthenticated users are redirected to `/login`.
- Backend class routes are admin/teacher only, and teachers are limited to assigned classes.

## UI/UX Behavior
- Login page: branding, email/password with show-hide toggle, "Remember me on this device" (persistent vs session-only JWT), inline validation and network/invalid-credential errors, loading state, and the exact contact-administrator message
- Responsive Tailwind-based layout/components
- Urdu mode enables RTL layout and Urdu font styling (`index.css` / `tailwind.config.js`)
- Loading/error/empty states provided by shared UI components in many views
- File exports (PDF/Excel) are downloaded via authenticated blob requests

## Local Development Workflow
1. Start API (`npm run dev:server` or `npm run dev` from root)
2. Start client (`npm run dev:client` or `npm run dev`)
3. Open `http://localhost:5173`
4. Log in with seeded or created credentials

## Notes
- There is no configured lint script in root, `server`, or `client`; validation is via `npm test`, `npm run build`, and manual/functional testing.
- Production build may show a chunk-size warning; build succeeds.
- Ensure backend CORS/API URL configuration matches deployed frontend origin.
