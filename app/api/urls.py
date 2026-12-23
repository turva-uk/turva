"""API routes, version 1.

Versioned from the first release rather than retrofitted. ADR 0002 was right
that a half-specified API is worse than none, and the cheapest moment to add a
version segment is before anything depends on its absence.

`NamespaceVersioning` means the version is this URL namespace, so `v2` would be
a second `include()` rather than a branch inside every view.
"""

from django.urls import path

from app.api import (
    confidentiality,
    evidence,
    inbox,
    members,
    organisations,
    sources,
    views,
    workshops,
)

app_name = "v1"

urlpatterns = [
    path("organisations/", organisations.OrganisationListView.as_view(), name="organisation-list"),
    path(
        "organisations/<uuid:organisation_id>/",
        organisations.OrganisationDetailView.as_view(),
        name="organisation-detail",
    ),
    path(
        "organisations/<uuid:organisation_id>/members/<uuid:member_id>/",
        organisations.MembershipView.as_view(),
        name="organisation-member",
    ),
    path(
        "organisations/<uuid:organisation_id>/standards/",
        organisations.StandardsView.as_view(),
        name="organisation-standards",
    ),
    path(
        "organisations/<uuid:organisation_id>/invitations/",
        organisations.InvitationView.as_view(),
        name="organisation-invite",
    ),
    path(
        "organisations/<uuid:organisation_id>/name/",
        organisations.OrganisationNameView.as_view(),
        name="organisation-name",
    ),
    path(
        "organisations/<uuid:organisation_id>/administrator-invitation/",
        organisations.AdministratorInvitationView.as_view(),
        name="organisation-administrator-invitation",
    ),
    path(
        "organisations/<uuid:organisation_id>/administrator-invitation/withdraw/",
        organisations.AdministratorInvitationWithdrawView.as_view(),
        name="organisation-administrator-invitation-withdraw",
    ),
    path(
        "organisations/<uuid:organisation_id>/invitations/<uuid:invitation_id>/revoke/",
        organisations.InvitationRevokeView.as_view(),
        name="organisation-invitation-revoke",
    ),
    path(
        "invitations/waiting/",
        organisations.WaitingInvitationsView.as_view(),
        name="invitations-waiting",
    ),
    path(
        "invitations/<uuid:invitation_id>/accept-waiting/",
        organisations.WaitingInvitationAcceptView.as_view(),
        name="invitation-accept-waiting",
    ),
    path(
        "invitations/<uuid:invitation_id>/preview/",
        organisations.InvitationPreviewView.as_view(),
        name="invitation-preview",
    ),
    path(
        "invitations/<uuid:invitation_id>/accept/",
        organisations.InvitationAcceptView.as_view(),
        name="invitation-accept",
    ),
    path(
        "safety-files/<slug:slug>/team/",
        organisations.FileTeamView.as_view(),
        name="safety-file-team",
    ),
    path(
        "safety-files/<slug:slug>/confidentiality/",
        confidentiality.ConfidentialityView.as_view(),
        name="safety-file-confidentiality",
    ),
    path(
        "safety-files/<slug:slug>/workshops/",
        workshops.WorkshopsView.as_view(),
        name="safety-file-workshops",
    ),
    path(
        "safety-files/<slug:slug>/workshops/<int:number>/minutes/",
        workshops.WorkshopMinutesView.as_view(),
        name="safety-file-workshop-minutes",
    ),
    # Session and authentication. `session/` also sets the CSRF cookie, so the
    # client calls it before its first unsafe request.
    path("auth/session/", views.SessionView.as_view(), name="session"),
    path("auth/login/", views.LoginView.as_view(), name="login"),
    path("auth/logout/", views.LogoutView.as_view(), name="logout"),
    path("auth/register/", views.RegistrationView.as_view(), name="register"),
    path("auth/verify/", views.VerificationView.as_view(), name="verify"),
    path("auth/verify/resend/", views.VerificationResendView.as_view(), name="verify-resend"),
    path("auth/password-reset/", views.PasswordResetRequestView.as_view(), name="password-reset"),
    path(
        "auth/password-reset/confirm/",
        views.PasswordResetConfirmView.as_view(),
        name="password-reset-confirm",
    ),
    path("profile/", views.ProfileView.as_view(), name="profile"),
    path("profile/options/", views.ProfileOptionsView.as_view(), name="profile-options"),
    path("hazard-options/", views.HazardOptionsView.as_view(), name="hazard-options"),
    path("mitigation-options/", views.MitigationOptionsView.as_view(), name="mitigation-options"),
    path("assessment-preview/", views.AssessmentPreviewView.as_view(), name="assessment-preview"),
    path("safety-files/", views.SafetyFileListView.as_view(), name="safety-file-list"),
    path(
        "safety-files/<slug:slug>/",
        views.SafetyFileDetailView.as_view(),
        name="safety-file-detail",
    ),
    path(
        "safety-files/<slug:slug>/pdf/",
        views.SafetyFilePDFView.as_view(),
        name="safety-file-pdf",
    ),
    path(
        "safety-files/<slug:slug>/documents/<slug:key>/",
        views.SafetyDocumentView.as_view(),
        name="safety-document",
    ),
    path(
        "safety-files/<slug:slug>/responsible-people/",
        views.ResponsiblePeopleView.as_view(),
        name="responsible-people",
    ),
    path(
        "safety-files/<slug:slug>/mitigations/",
        views.MitigationListView.as_view(),
        name="mitigation-list",
    ),
    path(
        "safety-files/<slug:slug>/mitigations/<str:mitigation_id>/",
        views.MitigationDetailView.as_view(),
        name="mitigation-detail",
    ),
    path(
        "safety-files/<slug:slug>/mitigations/<str:mitigation_id>/members/",
        members.MitigationMembersView.as_view(),
        name="mitigation-members",
    ),
    path(
        "safety-files/<slug:slug>/mitigations/<str:mitigation_id>/members/<uuid:membership_id>/take-back/",
        members.MitigationMemberView.as_view(),
        name="mitigation-member-take-back",
    ),
    path(
        "safety-files/<slug:slug>/mitigations/<str:mitigation_id>/as-member/",
        members.MemberMitigationView.as_view(),
        name="member-mitigation",
    ),
    path(
        "safety-files/<slug:slug>/mitigations/<str:mitigation_id>/as-member/seen/",
        members.MemberMitigationSeenView.as_view(),
        name="member-mitigation-seen",
    ),
    path("inbox/", inbox.InboxView.as_view(), name="inbox"),
    path("inbox/items/", inbox.InboxItemsView.as_view(), name="inbox-items"),
    path(
        "safety-files/<slug:slug>/mitigations/<str:mitigation_id>/evidence/",
        evidence.MitigationEvidenceView.as_view(),
        name="mitigation-evidence",
    ),
    path(
        "safety-files/<slug:slug>/mitigations/<str:mitigation_id>/evidence/<uuid:submission_id>/verify/",
        evidence.EvidenceDecisionView.as_view(outcome="verify"),
        name="mitigation-evidence-verify",
    ),
    path(
        "safety-files/<slug:slug>/mitigations/<str:mitigation_id>/evidence/<uuid:submission_id>/return/",
        evidence.EvidenceDecisionView.as_view(outcome="return"),
        name="mitigation-evidence-return",
    ),
    path(
        "safety-files/<slug:slug>/sources/",
        sources.SourceListView.as_view(),
        name="source-list",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/",
        sources.SourceDetailView.as_view(),
        name="source-detail",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/withdraw/",
        sources.SourceWithdrawView.as_view(),
        name="source-withdraw",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/extractions/",
        sources.ExtractionListView.as_view(),
        name="extraction-list",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/extractions/preview/",
        sources.ExtractionPreviewView.as_view(),
        name="extraction-preview",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/extractions/<str:extraction_id>/",
        sources.ExtractionDetailView.as_view(),
        name="extraction-detail",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/extractions/<str:extraction_id>/decisions/",
        sources.DecisionView.as_view(),
        name="extraction-decisions",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/original/",
        sources.SourceOriginalView.as_view(),
        name="source-original",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/document/",
        sources.SupplierDocumentView.as_view(),
        name="source-document",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/document/pictures/<int:number>/",
        sources.SupplierPictureView.as_view(),
        name="source-document-picture",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/document/pages/",
        sources.SupplierPagesView.as_view(),
        name="source-document-pages",
    ),
    path(
        "safety-files/<slug:slug>/sources/<str:source_id>/document/pages/<int:number>/",
        sources.SupplierPageView.as_view(),
        name="source-document-page",
    ),
    path(
        "safety-files/<slug:slug>/hazards/",
        views.HazardListView.as_view(),
        name="hazard-list",
    ),
    path(
        "safety-files/<slug:slug>/hazards/<str:hazard_id>/",
        views.HazardDetailView.as_view(),
        name="hazard-detail",
    ),
]
