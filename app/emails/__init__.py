"""Turva's styled, branded HTML email: a theme, a renderer and its templates.

**The organisation invitation, email confirmation and password reset are
sent styled**, through :func:`app.emails.send.send_rendered`, from
``app/organisations/services.py``, ``app/accounts/emails.py`` and
``TurvaPasswordResetForm`` in ``app/accounts/forms.py``. The malware
scanner's alert stays plain text: it goes only to the installation's own
staff. Each template is also rendered with sample values for
Storybook's Foundations/Emails story and for the journey's user story 7.

Only ``send.py`` imports Django. The renderer, the theme and the previews
do not, so they run and are tested without a request or a database.
"""
