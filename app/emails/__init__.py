"""Turva's styled, branded HTML email: a theme, a renderer and its templates.

**The organisation invitation and email confirmation are sent styled**,
through :func:`app.emails.send.send_rendered`, from
``app/organisations/services.py`` and ``app/accounts/emails.py``. Password
resets still go out as plain Django templates, from ``app/accounts/``,
until they move here too. Each template is also rendered with sample values for
Storybook's Foundations/Emails story and for the journey's user story 7.

Only ``send.py`` imports Django. The renderer, the theme and the previews
do not, so they run and are tested without a request or a database.
"""
