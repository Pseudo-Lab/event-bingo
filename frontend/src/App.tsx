import { useEffect } from "react";
import { maybeGetSupabaseClient } from "./lib/supabaseClient";
import { clearAuthSession, getAuthSession } from "./utils/authSession";
import { mockIsModeEnabled } from "./api/mockBingoApi";
import "./App.css";
import OrganizerPage from "./modules/Organizer/OrganizerPage";
import EventProjectorPage from "./modules/Organizer/EventProjectorPage";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import SeoMetadata from "./components/SeoMetadata.tsx";
import Home from "./modules/Home/Home.tsx";
import BingoGame from "./modules/Bingo/BingoGame.tsx";
import LandingHomePage from "./modules/Landing/LandingHomePage.tsx";
import DemoExperiencePage from "./modules/Landing/DemoExperiencePage.tsx";
import DemoPlayPage from "./modules/Landing/DemoPlayPage.tsx";
import PublicPrivacyPage from "./modules/Landing/PublicPrivacyPage.tsx";
import PublicEventPrivacyPage from "./modules/Landing/PublicEventPrivacyPage.tsx";
import PublicTermsPage from "./modules/Landing/PublicTermsPage.tsx";
import {
  AdminApplicationsPage,
  AdminDashboardPage,
  AdminEventDetailPage,
  AdminEventSettingsPage,
  AdminMembersPage,
  AdminPoliciesPage,
} from "./modules/Admin/AdminPortal";
import { getAdminPath } from "./config/eventProfiles";

function AppRoutes() {
  useEffect(() => {
    const client = maybeGetSupabaseClient();
    const subscription = client?.auth.onAuthStateChange((_event, session) => {
      if (mockIsModeEnabled()) return;
      const participant = getAuthSession();
      if (participant && (!session || participant.googleUserId !== session.user.id)) {
        clearAuthSession();
      }
    }).data.subscription;
    return () => subscription?.unsubscribe();
  }, []);

  return (
    <div className="app-shell">
      <SeoMetadata />
      <main className="app-main">
        <Routes>
          <Route path="/" element={<LandingHomePage />} />
          <Route path="/event" element={<Navigate to="/" replace />} />
          <Route path="/experience" element={<DemoExperiencePage />} />
          <Route path="/demo/play/game" element={<DemoPlayPage />} />
          <Route path="/demo/play" element={<DemoPlayPage />} />
          <Route path="/terms" element={<PublicTermsPage />} />
          <Route path="/privacy" element={<PublicPrivacyPage />} />
          <Route path="/bingo" element={<DemoExperiencePage />} />
          <Route path="/login" element={<OrganizerPage />} />
          <Route path="/admin" element={<OrganizerPage />} />
          <Route path="/organizer" element={<OrganizerPage />} />
          <Route path="/organizer/new" element={<OrganizerPage />} />
          <Route
            path="/organizer/drafts/:draftId"
            element={<OrganizerPage />}
          />
          <Route
            path="/organizer/events/:eventId"
            element={<OrganizerPage />}
          />
          <Route
            path="/admin/invite"
            element={<Navigate to={getAdminPath()} replace />}
          />
          <Route path="/admin/dashboard" element={<AdminDashboardPage />} />
          <Route path="/admin/members" element={<AdminMembersPage />} />
          <Route
            path="/admin/applications"
            element={<AdminApplicationsPage />}
          />
          <Route path="/admin/events" element={<AdminEventSettingsPage />} />
          <Route
            path="/admin/events/:adminEventId"
            element={<AdminEventDetailPage />}
          />
          <Route
            path="/admin/events/:adminEventId/dashboard"
            element={<AdminEventDetailPage />}
          />
          <Route
            path="/admin/events/:adminEventId/participants"
            element={<AdminEventDetailPage />}
          />
          <Route
            path="/admin/events/:adminEventId/share"
            element={<AdminEventDetailPage />}
          />
          <Route path="/admin/policies" element={<AdminPoliciesPage />} />
          <Route path="/event/:eventSlug" element={<Home />} />
          <Route path="/event/:eventSlug/projector" element={<EventProjectorPage />} />
          <Route
            path="/event/:eventSlug/privacy"
            element={<PublicEventPrivacyPage />}
          />
          <Route path="/event/:eventSlug/bingo" element={<BingoGame />} />
          <Route
            path="/event/:eventSlug/admin"
            element={<Navigate to={getAdminPath()} replace />}
          />
          <Route
            path="/event/:eventSlug/admin/dashboard"
            element={<Navigate to={getAdminPath("dashboard")} replace />}
          />
          <Route
            path="/event/:eventSlug/admin/members"
            element={<Navigate to={getAdminPath("members")} replace />}
          />
          <Route
            path="/event/:eventSlug/admin/applications"
            element={<Navigate to={getAdminPath("applications")} replace />}
          />
          <Route
            path="/event/:eventSlug/admin/event-settings"
            element={<Navigate to={getAdminPath("event-settings")} replace />}
          />
          <Route
            path="/event/:eventSlug/admin/event-settings/:adminEventId"
            element={<Navigate to={getAdminPath("event-settings")} replace />}
          />
          <Route
            path="/event/:eventSlug/admin/event-settings/:adminEventId/dashboard"
            element={<Navigate to={getAdminPath("event-settings")} replace />}
          />
          <Route
            path="/event/:eventSlug/admin/event-settings/:adminEventId/participants"
            element={<Navigate to={getAdminPath("event-settings")} replace />}
          />
          <Route
            path="/event/:eventSlug/admin/event-settings/:adminEventId/share"
            element={<Navigate to={getAdminPath("event-settings")} replace />}
          />
          <Route
            path="/event/:eventSlug/admin/policies"
            element={<Navigate to={getAdminPath("policies")} replace />}
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}

export default App;
