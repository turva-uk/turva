---
title: Clinical safety evidence, kept together
description: Turva is an open-source platform for managing clinical safety evidence. Run your own instance or explore upcoming hosting options.
template: home.html
hide:
  - navigation
  - toc
  - path
  - footer
---

<!-- markdownlint-disable MD033 -->

<section class="turva-hero" aria-labelledby="turva-purpose">
  <h1 id="turva-purpose">Clinical safety evidence,<br>kept together.</h1>
  <p class="turva-hero__intro">Turva is an open-source platform for healthcare IT teams to manage hazards, risk assessments, mitigations and safety cases, with an attributable history of changes.</p>
  <div class="turva-actions">
    <a class="md-button md-button--primary" href="self-hosting/">Explore self-hosting</a>
    <a class="md-button" href="documentation/">Read the documentation</a>
  </div>
  <p class="turva-hero__status"><strong>Pre-release, under development.</strong> Not yet suitable for a real safety case an organisation will rely on. <a href="https://github.com/turva-uk/turva/blob/main/SAFETY.md">Read the safety status</a>.</p>
</section>

<section class="turva-options" aria-labelledby="get-turva">
  <h2 id="get-turva">Choose how to run Turva</h2>
  <p>The same open-source software, with a choice of who runs it.</p>

  <section class="turva-self-host" aria-labelledby="self-host">
    <div>
      <h3 id="self-host">Self-hosting</h3>
      <p>Run Turva on infrastructure you control. Your team operates the instance, manages updates and looks after backups.</p>
      <p>The source is available under the AGPL v3 licence. Production self-hosting guidance is being prepared; you can try the development version locally now.</p>
    </div>
    <div class="turva-self-host__actions">
      <a class="md-button md-button--primary" href="self-hosting/">Self-hosting documentation</a>
      <a href="https://github.com/turva-uk/turva">View the source on GitHub</a>
    </div>
  </section>

  <div class="turva-hosting-options">
    <section aria-labelledby="private-hosting">
      <h3 id="private-hosting">Your private instance,<br>managed by Turva</h3>
      <p>A dedicated Turva instance for your organisation, with the hosting managed by the Turva team.</p>
      <p class="turva-availability"><strong>Coming soon Q1 2027</strong><br>Pricing TBA</p>
      <a href="mailto:sales@turva.org?subject=Turva%20private%20managed%20hosting">Enquire about managed hosting</a>
    </section>
    <section aria-labelledby="managed-accounts">
      <h3 id="managed-accounts">Individual and team accounts</h3>
      <p>Paid accounts on Turva's managed instance, for individuals and teams who do not want to run their own server.</p>
      <p class="turva-availability"><strong>Coming Q2 2027</strong><br>Pricing TBA</p>
      <a href="mailto:sales@turva.org?subject=Turva%20individual%20and%20team%20accounts">Enquire about individual or team accounts</a>
    </section>
  </div>
  <p>Questions about either hosting option? Email <a href="mailto:sales@turva.org">sales@turva.org</a>. These services are not yet available to purchase.</p>
</section>

<section class="turva-evidence" aria-labelledby="evidence-history">
  <div>
    <h2 id="evidence-history">Evidence, with its history</h2>
    <p>Each Clinical Safety Management File is a Git repository. Turva's web interface handles the Git operations, so the people doing the safety work do not need to.</p>
    <a href="technical-overview/">Read how Turva stores evidence</a>
  </div>
  <ul>
    <li><strong>Hazards and mitigations</strong><br>Keep the risk assessment and the evidence for each control together.</li>
    <li><strong>Attributable changes</strong><br>Record who saved a change and when, with checks for conflicting edits.</li>
    <li><strong>Version-specific documents</strong><br>Read safety documents and download a draft PDF tied to a saved version.</li>
  </ul>
</section>

<section class="turva-boundary" aria-labelledby="clinical-judgement">
  <h2 id="clinical-judgement">The judgement stays with your Clinical Safety Officer</h2>
  <p>Turva supports clinical safety work. It does not make clinical decisions, process patient data, certify that a system is safe or guarantee regulatory compliance. Supplier-document import and formal sign-off remain planned work.</p>
  <a href="https://github.com/turva-uk/turva/blob/main/specifications/phase-one-scope.md">Read the current build scope</a>
</section>
