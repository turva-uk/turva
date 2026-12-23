# Workshop reminders

The clinical safety workshop is where a safety file's hazards are found, by people in a room or on a call. Turva does not host workshops. It knows when one is due and emails the CSO to arrange one, keeps a record of each one held, and the hazards the workshop finds go in the hazard log as any hazard does. [ADR 0019](https://github.com/turva-uk/turva/blob/main/specifications/adr/0019-workshop-dates-are-recorded.md) records why.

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

On the safety file's page, the **Workshops** card shows when the last workshop was held and when the next is due by. **Open workshops** opens the file's Workshops page, which lists every workshop recorded, newest held first, with the day each was held, its title, who attended and when the next is due by. Reminders go by the latest recorded, which is not always the top row: a workshop recorded late, after a newer one, still counts. Each workshop's own page says who recorded it and when.

The accountable CSO, or a file's owner, records one from that page with **Record a workshop**, which opens its own page. Once recorded, it goes back to the list, which says so. Only the day it was held is needed, which cannot be after today. They may also give:

- **the day the next is due by**, which sets when the reminders start again. It must be after the day held and no more than 2 years after it, so a mistyped year cannot stop the reminders for decades;
- **a title**, which names the workshop in the list. Without one it is called by the day it was held;
- **who attended**, chosen from the organisation's members. Choosing **Other** asks for anyone else, such as a supplier's staff, with the names separated by commas;
- **its minutes**, written in the editor the file's documents use. Do not enter patient data.

Each one recorded is a commit in the safety file, attributed to them. It is never changed: a wrong date, title or attendee is put right by recording another, and the latest recorded is the one that counts, even when it was held before another.

## Minutes

Minutes can be written when the workshop is recorded, or afterwards. Each workshop in the list opens its own page, with everything recorded and its minutes. Anyone who may edit the safety file writes them there with **Write minutes**, or changes them with **Edit minutes**, in the editor the file's documents use. Each save is a commit attributed to them, so the file's history keeps every version. Do not enter patient data. If some gets in, an administrator removes it as [the supplier documents guide](supplier-originals.md#removing-a-mistaken-upload) sets out for an upload.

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
