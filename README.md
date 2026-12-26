# Ora

**A schedule watcher for the date you live in.** A stream moves by two hours in California. In Pristina, that changes which day you need to show up.

Ora follows one organizer notice, checks it against one saved calendar item and points out the local consequences. It keeps the last accepted revision, suppresses repeated alerts, refuses older or contradictory notices and waits for a person before writing a calendar copy.

**[Try the interactive example in English](https://mimsadiku60-bot.github.io/ora-schedule-watch/) · [Provoje në shqip](https://mimsadiku60-bot.github.io/ora-schedule-watch/?lang=sq)**

The hosted page uses the bundled fictional records. It makes no requests to the organizer and uploads no files. The connected watcher runs separately on a Sprite.

## Try it in under a minute

Use Node.js 20 or later. No install, payment, API key or calendar account is required for the examples.

```sh
node server.mjs
# Open http://127.0.0.1:4177
```

1. In **Pristina**, choose **On time**, then **Rescheduled**. Monday 28 December, 23:30 becomes Tuesday 29 December, 01:30.
2. Choose **Los Angeles**. Both local starts fall on Monday, at 14:30 and 16:30.
3. Select **See evidence** to compare the event ID, revision, offset and source records. In **Review change** the save button requires a check. Any file you create is a separate copy.
4. Choose **Cancelled**. The copy action disappears. You may edit a question to the organizer. Sending is up to you.
5. Choose **SQ** to try Albanian. The offline files work without the local server once built.

```sh
node build.mjs
# Open dist/Ora_Demo.html or dist/Ora_Demo_SQ.html in a browser.
node --test test/*.test.mjs
node cli.mjs --fixture moved
node cli.mjs --fixture cancelled
```

The fictional North Window Observatory examples use a clock fixed to 26 December 2026, 12:00 UTC. Local imports and connected checks use the current time. After an event begins, Ora will decline to make a correction. Keep the sample out of your real calendar.

## The agent

A watch cycle reads the calendar, discovers a named connector with `sprite-env connectors find` and requests exactly `GET /v1/notice` from the returned gateway. The organizer receives no calendar contents, user time zone or event ID from Ora. The gateway supplies a dedicated read credential. No organizer key belongs on the reader Sprite.

```text
 Organizer API                       Reader Sprite
 ┌──────────────────┐                ┌────────────────────────────┐
 │ one JSON notice  │◀── connector ──│ poll, validate and compare │◀── one .ics
 │ GET /v1/notice   │                │ remember the last revision │
 └──────────────────┘                └─────────────┬──────────────┘
                                                   ▼
                                        a local-time alert
                                                   ▼
                                       review → separate .ics
```

The command line runs the watcher. The browser is a local explainer and file checker. Its example buttons replay the same fictional data without contacting Fly. The decisions are deterministic, so no language model, prompt, model subscription or AI-generated date is part of the runtime.

### Watch a connected event

On the **reader Sprite**, with the named connector available and access restricted to that Sprite, run these commands from this directory. Replace the connector name if needed. Keep the organizer pinned.

```sh
node cli.mjs --connector ora-window --organizer "North Window Observatory" --watch 30 --checks 4
node cli.mjs --connector ora-window --organizer "North Window Observatory"
```

With `--watch`, a fresh observation prints an alert. A repeated observation is silent. If the source fails, the watcher reports an unverified check and retries. Use `--checks` to bound a watch, or Ctrl+C to stop. A plain check prints the summary even if it is unchanged. A suspended Sprite needs waking for further checks. This demo does not keep a machine running or set up scheduled jobs.

After reviewing a specific notice and its event ID, use its exact revision on a separate, one-shot check. The CLI fetches the notice again. The example below assumes revision 2 and a future event. Existing filenames are never overwritten.

```sh
node cli.mjs --connector ora-window --organizer "North Window Observatory" --approve 2 --export reviewed.ics
node cli.mjs --connector ora-window --organizer "North Window Observatory" --calendar reviewed.ics
```

The existing event ID is retained. Import behavior depends on the calendar application and may replace an item or create a duplicate. Ora never imports the result, edits an account or sends a message.

### Use a private Sprite as the organizer

This is the preferred configuration for a bounded rehearsal. It needs two Sprites. Assign separate names to the reader and publisher and set a small spend limit in the dashboard before starting either. Keep both service URLs private. Copy the project into a directory owned by the account that will run Node on each machine. Only the publisher needs `publisher.mjs`.

1. On the publisher, run `node publisher.mjs original` to prepare the first synthetic revision. Use its private HTTP service on port 8080 to run `node publisher.mjs serve-private` with `ORA_UPSTREAM_AUTH=private-sprite` and `ORA_LISTEN=0.0.0.0`. Set the service working directory to the project directory.
2. In this explicit mode Fly authenticates each external request at the private URL. The process only serves exact copies of the three fictional examples. **Never use this mode behind a public URL.** Requests to the process from the local machine are already inside the private boundary.
3. Use a short-lived credential limited to the publisher’s HTTP service. Fly describes [scoped tokens](https://docs.fly.io/sprites/sprites-2/scoped-tokens) and [private URL authentication](https://docs.fly.io/sprites/sprites-2/service-urls). Restrict the credential to the single publisher with only the `proxy` action, service `http` on port 8080 and privilege `service.proxy`. Keep this credential in the connector. Never give the reader a token that manages the publisher.
4. Verify an anonymous JSON request to `/v1/notice` is refused and an authorized one returns the fictional revision. Configure a new custom connector with the private HTTPS origin, a Bearer header and the unique reader name as its required prefix. The publisher accepts only the one read route.
5. On the reader, run the watch command above with your connector name. Publish the next revision from the other Sprite with `node publisher.mjs moved`. Review the change, then run `node publisher.mjs cancelled`. The normal calendar file is never overwritten. Remove the connector and both temporary Sprites and revoke temporary access after recording the results.

### Connect another source or try app-level authentication

* The service has to return one UTF-8 JSON object in the format of [moved.json](public/moved.json) with `Content-Type: application/json`. A notice includes a stable UID, organizer, title, revision, status, integer duration in minutes, ISO timestamp with numeric offset or Z, and matching IANA zone.
* In Fly's [Sprites Connectors](https://docs.fly.io/sprites/sprites-2/connectors), create a dedicated custom HTTP API connector to the source's HTTPS origin. Use header authentication with the Bearer prefix and a private, read-only demo key. Restrict the name prefix to the full unique reader name, allow only `/v1/notice` and keep all-Sprites access off. Use a new connector name. Creating one with an existing name can replace it.
* For a reproducible source there is a small [sample publisher](publisher.mjs). On a separate machine, run `node publisher.mjs init` once. It writes a random credential and a fictional schedule inside `.state`. Use a trusted secret manager to provision this credential into the connector. Never put it in a command line, recording or issue.
* For a private local test run `node publisher.mjs serve` on the publisher. For this separate app-level authentication mode, register its HTTP service on port 8080 with `ORA_LISTEN=0.0.0.0` and this directory as the working directory. Expose a dedicated HTTPS URL only after verifying anonymous requests receive 401. The route requires the demo credential and rejects other paths and methods. See [Fly service URLs](https://docs.fly.io/sprites/sprites-2/service-urls).
* From the publisher directory, run `node publisher.mjs moved`, then later `node publisher.mjs cancelled`. Check what happens on the reader between transitions. To run the live path after December 2026, use a future matching invite and notices with valid offsets. Use a new state file for a new event. The example viewer uses only the bundled invite.
* Cloud usage may cost money. Check the available credit first, set [per-Sprite limits](https://docs.fly.io/sprites/sprites-2/spend-limits) and remove the demo connector, Sprites and temporary credentials after the test. Usage estimates can lag and storage at rest is separate.

## Local files and boundaries

**Check my files** reads the selected pair entirely in the browser. It does not upload or save their contents. In the CLI, the files stay on the machine where the command runs. To test without a connector use `node cli.mjs --calendar my.ics --notice my.json --state .state/my-event.json`. Use one state path per source and event. CLI state contains the notice, comparison data and the last 20 changes. Treat it as private.

* Use a single, timed iCalendar 2.0 event, whole minutes, in UTC or with an IANA TZID. A time that never occurs or occurs twice must be disambiguated. For Pristina the example uses the daylight-saving rules of Europe/Belgrade.
* Ora intentionally rejects recurrence, alarms, invitations, all-day events and multi-event files. Extra event fields make the comparison read-only. No automatic merge. Only a limited subset of iCalendar is supported.
* A matching ID does not authenticate a file. Verify where the notice came from. Name pinning and revision memory help detect changes across connected checks.
* State is local to one reader. Running multiple concurrent writers against the same state file is unsupported. No continuous uptime, external notification service or production security audit is implied.

## Shqip

Zgjidh **SQ**. Provo «Në orar», «Ora ndryshoi» dhe «Anuluar». Kur ngjarja shtyhet nga ora 14:30 në 16:30 në Los Anxhelos, në Prishtinë ndryshon edhe dita. Ora tregon cilat të dhëna krahasoi dhe kërkon miratimin tënd para se të përgatisë kopjen. Kalendari origjinal mbetet i paprekur.

## Development

Built during Hack-mas 2026 with substantial implementation, test and documentation assistance from OpenAI Codex. The sample organization, schedule and identifiers are fictional.
