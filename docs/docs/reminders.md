# Workshop reminders

The clinical safety workshop is where a safety file's hazards are found, by people in a room or on a call. Turva does not host or record workshops. It knows when one is due and emails the CSO to arrange one, and the hazards the workshop finds go in the hazard log as any hazard does. [ADR 0018](https://github.com/turva-uk/turva/blob/main/specifications/adr/0018-workshop-dates-are-recorded.md) records why.

## When a reminder is sent

- **30 days after a safety file is created**, if no workshop is recorded on it. The 30 days count from the file's first commit, so rebuilding the database index does not restart them.
- **From the day after the next workshop's due-by day**, when the latest workshop recorded gave one.
- **Never**, when the latest workshop recorded gave no due-by day, until another is recorded.
- **Then once a week**, until a workshop is recorded. A missed run catches up with one email, not several.

## Who is told

Only the file's accountable CSO, or for a file without a clinical safety team its owner. Turva checks they still hold that role, with an active account and a confirmed email address, every time it sends. Nobody is emailed for being a collaborator, a member, an organisation administrator or a past owner.

## What the email says

Its subject is "Time to arrange a clinical safety workshop". It names the safety file and links to its page, says that Turva does not hold workshops and that the hazards one finds go in the hazard log, and says the reminders stop once the workshop's date is recorded. It holds no hazard or mitigation text.

## Recording a workshop

On the safety file's page, the **Workshops** card shows when the last workshop was held and when the next is due by. **Open workshops** opens the file's Workshops page, which lists every workshop recorded, newest recorded first, with who recorded each and when. The top one is marked as the one reminders go by.

The accountable CSO, or a file's owner, records one from that page with **Record a workshop**, which opens a pop-up form over the list: the day it was held, which cannot be after today, and if they choose the day the next is due by. Each one recorded is a commit in the safety file, attributed to them. It is never changed: a wrong date is put right by recording another, and the latest recorded is the one that counts, even when it was held before another.

## Turning it on

Reminders are off until `REMINDERS_ENABLED=true` is set in `app/.env`. The `send_reminders` command runs every hour and prints how many reminders it sent and skipped. It fails, so the job shows as failed, when a file cannot be read, an email cannot be sent or a reminder was claimed and never sent.

Locally, add `COMPOSE_PROFILES=reminders` to the root `.env` as well, then run `./s/up -d`. The `reminders` service runs the command every hour, and with console mail its emails appear in its log.

The Helm chart runs it as the `reminders` CronJob, seven minutes past each hour, only while the release is serving. It is off until `reminders.enabled` is set to true in the chart's values, which also sets `REMINDERS_ENABLED`. It needs no new keys in `turva-runtime`: it sends by the same SMTP settings as the rest of Turva. A deployment suspends it and asks a run already under way to stop. The run finishes the email it is sending, stops before the next safety file and reports that it stopped early. The next hourly run sends the reminders it did not reach. The deployment never kills a run: it waits up to 13 minutes for it, longer than a run may last.

## Trying the timing

`--as-of` runs the command as though it were another moment, so the timing can be tried at once. It works only with `DEBUG` on and email printed to the log, never with a real mail server:

```sh
./s/manage send_reminders --as-of 2027-01-25T09:00
```

With console mail, the email is printed in the terminal. Each reminder is sent once, so running the same moment again sends nothing.
