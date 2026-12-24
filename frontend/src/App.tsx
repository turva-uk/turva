import { Box, Stack, Text } from "@mantine/core";
import type { ReactNode } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router";

import { signedInDestination } from "./auth/signedInDestination";
import { useSession } from "./auth/useSession";
import { FormStatus } from "./components/form/Form";
import { MainLayout } from "./components/layouts";
import { PageSpinner } from "./components/loading-spinner";
import SessionUnavailable from "./components/session-unavailable/SessionUnavailable";
import { PageHeader } from "./components/typography";
import { LoginPage } from "./pages/LoginPage";
import {
  SafetyFileAuditTrailPage,
  SafetyFileWorkshopsPage,
  SafetyFileDetailPage,
  SafetyFileDocumentsPage,
  SafetyFileHazardsPage,
  SafetyFileMitigationsPage,
} from "./pages/SafetyFileDetailPage";
import { SafetyDocumentPage } from "./pages/SafetyDocumentPage";
import { SafetyFilesPage } from "./pages/SafetyFilesPage";
import { ProfilePage } from "./pages/ProfilePage";
import { SettingsPage } from "./pages/SettingsPage";
import { SafetyFileCreatePage } from "./pages/SafetyFileCreatePage";
import { HazardDetailPage } from "./pages/HazardDetailPage";
import { InboxPage } from "./pages/InboxPage";
import { MemberMitigationPage } from "./pages/MemberMitigationPage";
import { HazardFormPage } from "./pages/HazardFormPage";
import { MitigationFormPage } from "./pages/MitigationFormPage";
import { MitigationDetailPage } from "./pages/MitigationDetailPage";
import { OrganisationsPage } from "./pages/OrganisationsPage";
import { OrganisationPage } from "./pages/OrganisationPage";
import { InvitationPage } from "./pages/InvitationPage";
import { WaitingInvitationsPage } from "./pages/WaitingInvitationsPage";
import { FileTeamPage } from "./pages/FileTeamPage";
import { GuidePage } from "./pages/GuidePage";
import { GuidesPage } from "./pages/GuidesPage";
import { SafetyFileSettingsPage } from "./pages/SafetyFileSettingsPage";
import { RegistrationPage } from "./pages/RegistrationPage";
import { VerificationConfirmPage, VerificationNoticePage } from "./pages/VerificationPage";
import { PasswordResetConfirmPage, PasswordResetRequestPage } from "./pages/PasswordResetPage";
import { WorkshopPage } from "./pages/WorkshopPage";
import { WorkshopRecordPage } from "./pages/WorkshopRecordPage";
import {
  ExtractionItemPage,
  ExtractionPage,
  ExtractionPromotePage,
  ExtractionReadPage,
} from "./pages/ExtractionPages";
import {
  SupplierSourcePage,
  SupplierSourcesPage,
  SupplierSourceUploadPage,
} from "./pages/SupplierSourcePages";

/**
 * Gate a route behind a session.
 *
 * `loading` is handled separately from "no user" on purpose: treating them the
 * same would redirect a signed-in user to the login screen for the fraction of
 * a second before the session call returns.
 */
function RequireSession({
  children,
  verified = false,
  creator = false,
}: {
  children: ReactNode;
  verified?: boolean;
  /** Only for a person who may create a safety file. Anyone else sees the
   *  not-found page, as for an address that does not exist. */
  creator?: boolean;
}) {
  const { user, loading, signedOut } = useSession();
  const location = useLocation();

  if (loading) return <PageSpinner label="Checking your session" />;
  // The page asked for is kept for after signing in, unless the person signed
  // out on purpose: then the next person to sign in should not land on it.
  if (!user)
    return <Navigate to="/login" replace state={signedOut ? undefined : { from: location }} />;
  if (verified && !user.is_verified) return <Navigate to="/verify-email" replace />;
  if (creator && !user.can_create_safety_file) return <NotFound />;
  return <>{children}</>;
}

/** What an address that leads nowhere shows. */
function NotFound() {
  return <Text>That page does not exist.</Text>;
}

/** Only an unresolved initial check blocks routes. Later outages keep drafts mounted. */
function SessionRoutes({ children }: { children: ReactNode }) {
  const { status, unavailable, checking, retry } = useSession();
  if (status === "unavailable") {
    return (
      <Stack maw={720}>
        <PageHeader title="Connect to Turva" />
        <SessionUnavailable retrying={checking} onRetry={() => void retry()} />
      </Stack>
    );
  }
  return (
    <>
      {unavailable && <SessionUnavailable retrying={checking} onRetry={() => void retry()} />}
      <Routes>{children}</Routes>
    </>
  );
}

export function App() {
  const { user, loading, signOutError, signOut, signingOut } = useSession();
  const location = useLocation();

  return (
    <>
      <a className="skip-link" href="#main-content">
        Skip to content
      </a>
      <MainLayout
        signedIn={Boolean(user)}
        onSignOut={() => void signOut()}
        signingOut={signingOut}
        signedInAs={user?.full_name}
      >
        {signOutError && (
          // A failure after pressing Sign out: FormStatus makes it an alert and moves focus to it.
          <Box mb="md">
            <FormStatus
              variant="error"
              title="You have not been signed out"
              description={signOutError}
            />
          </Box>
        )}
        <SessionRoutes>
          <Route
            path="/organisations"
            element={
              <RequireSession verified>
                <OrganisationsPage />
              </RequireSession>
            }
          />
          <Route
            path="/organisations/invitations"
            element={
              <RequireSession verified>
                <WaitingInvitationsPage />
              </RequireSession>
            }
          />
          <Route
            path="/organisations/invitations/:invitationId"
            element={
              loading ? <PageSpinner label="Checking your session" /> : <InvitationPage />
            }
          />
          <Route
            path="/organisations/:organisationId"
            element={
              <RequireSession verified>
                <OrganisationPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/team"
            element={
              <RequireSession verified>
                <FileTeamPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/settings"
            element={
              <RequireSession verified>
                <SafetyFileSettingsPage />
              </RequireSession>
            }
          />
          <Route
            path="/register"
            element={
              loading ? <PageSpinner label="Checking your session" /> : <RegistrationPage />
            }
          />
          <Route
            path="/verify-email"
            element={
              <RequireSession>
                <VerificationNoticePage />
              </RequireSession>
            }
          />
          <Route
            path="/accounts/verify/:userId/:token"
            element={
              loading ? (
                <PageSpinner label="Checking your session" />
              ) : (
                <VerificationConfirmPage />
              )
            }
          />
          <Route
            path="/password-reset"
            element={
              loading ? (
                <PageSpinner label="Checking your session" />
              ) : (
                <PasswordResetRequestPage />
              )
            }
          />
          <Route
            path="/accounts/password-reset/:uid/:token"
            element={
              loading ? (
                <PageSpinner label="Checking your session" />
              ) : (
                <PasswordResetConfirmPage />
              )
            }
          />
          <Route
            path="/login"
            element={
              loading ? (
                <PageSpinner label="Checking your session" />
              ) : user ? (
                // The same answer as the sign-in page's own, so whichever
                // redirects first after signing in, the two cannot disagree.
                <Navigate to={signedInDestination(user, location.state)} replace />
              ) : (
                <LoginPage />
              )
            }
          />
          <Route
            path="/safety-files"
            element={
              <RequireSession verified>
                <SafetyFilesPage />
              </RequireSession>
            }
          />
          <Route
            path="/settings"
            element={
              <RequireSession>
                <SettingsPage />
              </RequireSession>
            }
          />
          <Route
            path="/settings/profile"
            element={
              <RequireSession>
                <ProfilePage />
              </RequireSession>
            }
          />
          <Route
            path="/guides"
            element={
              <RequireSession verified>
                <GuidesPage />
              </RequireSession>
            }
          />
          <Route
            path="/guides/:slug"
            element={
              <RequireSession verified>
                <GuidePage />
              </RequireSession>
            }
          />
          {/* The profile's old address, kept so a saved link still works. */}
          <Route path="/profile" element={<Navigate to="/settings/profile" replace />} />
          <Route
            path="/safety-files/new"
            element={
              <RequireSession verified creator>
                <SafetyFileCreatePage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/mitigations/new"
            element={
              <RequireSession verified>
                <MitigationFormPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/mitigations/:mitigationId/edit"
            element={
              <RequireSession verified>
                <MitigationFormPage editing />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/mitigations/:mitigationId/member"
            element={
              <RequireSession verified>
                <MemberMitigationPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/mitigations/:mitigationId"
            element={
              <RequireSession verified>
                <MitigationDetailPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/hazards/new"
            element={
              <RequireSession verified>
                <HazardFormPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/hazards/:hazardId/edit"
            element={
              <RequireSession verified>
                <HazardFormPage editing />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/hazards/:hazardId"
            element={
              <RequireSession verified>
                <HazardDetailPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/documents/:documentKey"
            element={
              <RequireSession verified>
                <SafetyDocumentPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/documents"
            element={
              <RequireSession verified>
                <SafetyFileDocumentsPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/sources/new"
            element={
              <RequireSession verified>
                <SupplierSourceUploadPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/sources/:sourceId/read"
            element={
              <RequireSession verified>
                <ExtractionReadPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/sources/:sourceId/extractions/:extractionId/:itemId/add"
            element={
              <RequireSession verified>
                <ExtractionPromotePage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/sources/:sourceId/extractions/:extractionId/:itemId"
            element={
              <RequireSession verified>
                <ExtractionItemPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/sources/:sourceId/extractions/:extractionId"
            element={
              <RequireSession verified>
                <ExtractionPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/sources/:sourceId"
            element={
              <RequireSession verified>
                <SupplierSourcePage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/sources"
            element={
              <RequireSession verified>
                <SupplierSourcesPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/hazards"
            element={
              <RequireSession verified>
                <SafetyFileHazardsPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/mitigations"
            element={
              <RequireSession verified>
                <SafetyFileMitigationsPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/workshops"
            element={
              <RequireSession verified>
                <SafetyFileWorkshopsPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/workshops/new"
            element={
              <RequireSession verified>
                <WorkshopRecordPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/workshops/:number"
            element={
              <RequireSession verified>
                <WorkshopPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug/audit-trail"
            element={
              <RequireSession verified>
                <SafetyFileAuditTrailPage />
              </RequireSession>
            }
          />
          <Route
            path="/safety-files/:slug"
            element={
              <RequireSession verified>
                <SafetyFileDetailPage />
              </RequireSession>
            }
          />
          <Route
            path="/inbox"
            element={
              <RequireSession>
                <InboxPage />
              </RequireSession>
            }
          />
          <Route path="/" element={<Navigate to="/safety-files" replace />} />
          <Route path="*" element={<NotFound />} />
        </SessionRoutes>
      </MainLayout>
    </>
  );
}
