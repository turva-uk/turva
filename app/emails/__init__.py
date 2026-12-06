"""Turva's styled, branded HTML email: a theme, a renderer and its templates.

**The real sending does not use this yet.** Invitations, registration,
email verification and password resets still go out as they did before,
from ``app/accounts/emails.py`` and ``app/organisations/services.py``.
This package exists beside them: one template, the organisation
invitation, rendered with sample values for Storybook's Foundations/Emails
story and for the journey's user story 7.

Nothing here imports Django, so the renderer runs and is tested without a
request or a database.
"""
