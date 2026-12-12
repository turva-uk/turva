# ADR 0013: Scan supplier uploads with ClamAV

- **Status**: Accepted, by Mark Bailey as CSO on 14 December 2026, in review of [#305](https://github.com/turva-uk/turva/pull/305). He decided on 9 December 2026 that an upload the scanner cannot check is refused, that signatures over 7 days old are not trusted, that the scan is recorded only in the application log, and that a developer's stack runs `clamd` only when asked, and later that a download of an original is rescanned by the same rules. Implemented: uploads and downloads are scanned
- **Date**: 2026-12-12
- **Decision-maker**: Mark Bailey
- **Related**: [ADR 0004](0004-serialised-safety-file-saves.md), [ADR 0008](0008-kubernetes-and-helm-deployment.md), [ADR 0011](0011-supplier-documents-in-git-and-the-nda-setting.md), [ADR 0012](0012-supplier-pdf-pages-shown-in-place.md), TH-012 in [SAFETY.md](../../SAFETY.md)

## Context

A CSO uploads a supplier's DCB0129 as a Word document or a PDF, and Turva commits the original into the safety file's Git history (ADR 0011). The CSO can download it and open it in their own Word or PDF reader, so a harmful document puts their computer at risk, and through it their organisation's network. Turva also draws a PDF's pages on its own server with PDFium (ADR 0012), so a PDF built to exploit PDFium reaches the server too. And a document in Git history cannot simply be deleted: removing it is a history rewrite outside Turva, recorded as an incident.

Turva already refuses whole classes of active content before anything is written: macros, embedded objects, fields and relationships that fetch content, and PDF scripts and actions. A refusal list catches only what it names, and it cannot see malware that attacks Word or a PDF reader through a flaw in how they read an ordinary-looking file. A scan for known malware covers that gap.

## Decision

1. **Every supplier upload is scanned for known malware by ClamAV's daemon, `clamd`, before it is stored.** ClamAV is open source and runs inside the installation, so no supplier document leaves it to be scanned, which matters because a supplier's DCB0129 is often confidential.
2. **The scan runs after Turva's own refusals and before any lock is taken.** The refusals are cheap, so a document they refuse never reaches the scanner. A slow scan then holds up only its own upload, never another save to the file (ADR 0004). `check_upload` in `safety_file/sources/scanning.py` runs both and hands back the only thing `add_source` will store.
3. **Only a plain `OK` from `clamd` is clean.** A signature match refuses the upload, naming the signature. Anything else refuses it as not scanned: no answer, a timeout, an error, or a scan that stopped at one of `clamd`'s limits, which `AlertExceedsMax` makes it report rather than pass.
4. **An upload the scanner cannot check is refused, fail closed**, as Mark Bailey decided on 9 December 2026. An upload can be tried again later; an unscanned document in Git history cannot be taken out without an incident.
5. **Signatures more than 7 days old are not trusted**, as Mark Bailey decided: a scan against them misses recent malware while looking like a pass, so the upload is refused and the CSO is told the scanner is out of date. `clamd` reports its signature database's date with every scan.
6. **Signatures are updated by `freshclam`, inside the scanner's container, from ClamAV's public mirrors**, so every installation allows it outbound HTTPS to them. No local mirror is documented. A network that blocks them makes the signatures stale, which the 7-day limit catches and an alert at 4 days warns of, by email to the people running the installation.
7. **The scan is recorded in the application log only**, as Mark Bailey decided: the user, the safety file, the document's checksum, the result, any signature and the signature version, and never the document's bytes or its supplier text. Nothing about the scan is written to the safety file.
8. **Every installation runs `clamd`.** A production installation refuses to start without one: Django's system check `safetyfiles.E001` fails while `CLAMD_HOST` is unset and `DEBUG` is off. A developer's stack runs it only in the `scanner` Compose profile; without it, a `DEBUG` stack scans with a stand-in that flags only the EICAR test string. The Helm chart (ADR 0008) runs `clamd` beside `web`, from the same image and the same `clamd.conf`, kept in `helm/turva/files/` so both can read it.
9. **A download of an original is rescanned first, by the same rules**, as Mark Bailey decided: a signature published after the upload still protects the CSO who downloads it, and nothing is given out unscanned. `check_download` in `safety_file/sources/scanning.py` runs it, after the repository is let go. Drawing a PDF's pages is not rescanned, since the original itself is never sent. `scan_supplier_originals` rescans every stored original on demand, and changes nothing.
10. **`clamd` runs unprivileged**: ClamAV's official Debian image, as its own `clamav` user, uid 1000, with a read-only root filesystem, every capability dropped and its signatures on a volume of their own, so a restart does not download them again.

## Consequences

- An upload with known malware, or one that cannot be checked, is never stored, so it never reaches a CSO's computer or Turva's page worker.
- Uploads and downloads of originals stop while the scanner is down or its signatures are over 7 days old. The CSO is told to try again later or to tell their administrator, and the alert reaches the administrator first.
- `clamd` holds about 1 GiB of memory once its signatures are loaded, measured with ClamAV 1.5.5 on 12 December 2026, and briefly about twice that while it reloads them after an update. ClamAV's own documentation recommends 3 to 4 GiB for a machine running it. That is a real cost to every installation, and to a developer's machine when the `scanner` profile is on.
- A scan adds time to each upload: about a second for a typical document.
- Signatures catch known malware only. A new document built to look clean still passes the scan, which is why Turva's own refusals run first and why TH-012 stays open.
