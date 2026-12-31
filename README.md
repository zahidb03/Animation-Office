# Animation Office · Windows preview 0.4.0

Private Windows x64 evaluation build. Based on the original Frame Studio office.html. The desktop client and hosted queue have independent lifecycles. This repository contains no Muse account, models, deployment secrets, private records or automated Muse schedule.

## Launch and workspace

Use the unsigned portable ZIP described below. No admin install is requested. Windows or organization policy may restrict unsigned apps. Do not install over a working NSIS copy. The two installers have separate uninstall records. Extract the downloaded ZIP first. The app asks to use F:\Animation Office on launch. Ensure this drive is available. The first run creates missing subfolders, Agents/office.sqlite and exports. Back up any existing CHATBOX.md and Agents/desk-N.json before first use, since these are generated views. Existing browser storage, salaries in PKR and previous HTML exports are not imported. The five initial profiles have unset Gem amounts.

- Select a desk or room. The inspector opens the profile, bonus, hearts, rank, memory, test history, salary and notes. Work manages deadlines. New assignments are queued. Editing a local deadline does not change an already published task.
- Library imports a picked local image or video, or records an HTTPS bookmark. It does not download TikTok links. Use trusted MP4 with H.264/AAC or WebM. Reference/<id> contains source, metadata, thumbnail, contact sheet and DETAILS.md. Select Assign review to publish a job with the contact sheet. Full clips stay local.
- Hiring reserves a desk and saves drafts. Open Hiring to inspect automatically received assessments. Only an authenticated pass with decodable evidence activates a pending seat.
- Voice note requests mic after a click. The mic button starts recording after permission. Stop previews a note, Send queues it and Cancel discards it. Recording stops after one minute. If denied, check Windows microphone privacy settings and retry. Group notes are ordered by predecessor ID. Returned reply.webm is playable in chat. Real-time calls, on-device AI generation and automatic animation production are not provided in this desktop preview.
- Close or minimize hides the window. Use the tray to reopen, sync or quit. No work occurs when Windows sleeps or the app is closed. Local records remain on disk. Permissions, caches and encrypted device settings use Electron's per-user app data. Use a private OS account. SQLite, Markdown and audio files are not encrypted.

## Bridge

Each task has Community/Tasks/<uuid>/task.json and task.md. Read task.json and its input_files relative to the workspace. Resolve a predecessor before starting a group turn. Complete the task using only one route. The backup route requires separately approved paired file access. Write reply.webm first if applicable, then atomically rename a UTF-8 reply.json containing task_id, exact agent, status (done or failed), Roman Urdu message, completed_at and optional result_files. Do not edit generated CHATBOX.md. Memories use <agent>-memory.md and a sibling .lock during writes. Reopen on conflict. The app ignores duplicate final replies. Independent workers could still start the same task if both routes are used simultaneously.

The primary route is an outbound desktop sync to a private Cloudflare Worker, with a separate MCP endpoint. Use a dedicated private deployment per office. No tunnel, localhost chat or automatic access to F: is required. Setup is manual and subject to hosting permissions and cost approval.

1. Keep the current Worker and database. The review table is created on the first review request. No manual migration is needed.
2. For an existing deployment preserve the existing D1 binding DB, data and Muse connector secret. Do not use the placeholder database ID. Deploy the updated mcp-server/worker.mjs to the existing animation-office.zahidsabir03.workers.dev Worker. Do not deploy another office. No new API key is required in chat or in the desktop form.
3. Open Settings on the intended Windows account. Copy the public fingerprint. The owner must approve this exact value directly in the Cloudflare Worker environment as DEVICE_FINGERPRINT. This is a single-device allowlist. Verify the entire value against the trusted screen. Do not approve values from strangers. The private random device credential stays encrypted by Electron safeStorage on the PC. Connect sends the credential only to the fixed HTTPS Worker, checks /device/check and asks permission before syncing. Existing DEVICE_KEY authentication is supported for legacy clients. To revoke access remove the fingerprint at the Worker and rotate any old device key as needed. An existing encrypted bridge is checked automatically. Quit from the tray to stop syncing. Never post real secrets or private records to GitHub. A verified device is not proof Muse has picked up a task. Keep scheduling and media tests separate.
4. Connect Muse through its secure custom connector to https://YOUR-HOST/mcp with an Authorization Bearer header using MUSE_KEY. Verify connector support first. The service implements stateless JSON responses to Streamable HTTP POST, not OAuth or server push. Set up approved five-minute checks separately. The connected desktop immediately submits new jobs and polls open tasks approximately every 2 to 2.5 seconds plus network time. Unclaimed jobs older than ten minutes back off to ten seconds. Reviews use a separate five-minute cycle. This is not an always-on agent.
5. Muse uses claim_task, read_chat, read_memory, get_reference and post_reply. A claim expires after 30 minutes. Small files are base64. Use WebM voice_base64 for an audio response. Keep each attachment below 1 MB. For larger media use the authorized file bridge. Updates through update_memory, update_candidate, save_test and set_cabin_status appear as proposals in Queue and updates.json. Review and apply manually. Never approve hiring from remote text alone. Replies must come from actual work. No scripted response is generated.
6. Test with a new non-sensitive ID. Check server receipt, claim, returned reply and restart before relying on the connection. Failed exports are distinct from SQLite success. Sync now reconciles job files. A cloud outage does not invalidate the local queue.

## Activity protocol in 0.4.0

Roll out the Worker module and refresh the existing Muse connector tools before changing desktop clients. Preserve the existing DB binding and secrets. The existing updates table stores events. No D1 reset or new service is needed. Review existing deployed edits before merging. Connected means the Worker verified the desktop. Muse starts when its own runner calls claim_task. The desktop cannot wake a sleeping runner. A five-minute runner can still add almost five minutes or longer if busy. An active runner may claim immediately. Keep existing usage limits.

For each claim use the exact agent_id and task_id. Call read_chat and read_memory. The latter returns a structured profile with role, local summary and recent lessons. Consult that agent's actual Muse brain separately. Do not invent access, tool activity, media, salaries or errors. Use get_reference to retrieve an attached WebM. Plan and create the real output. Use post_agent_event for observed transitions and heartbeat every 30 seconds only while processing. The server timestamps receipt. A 90-second gap turns an active desk offline. State is shown on the desk and details appear in chat. Hover for time and activity. Click an underlined result or Open output. Queue includes Event log.

Use file_edit, search, read, command and render for matching tool activity only. Blocked or waiting_permission requires blocker and next_action. For a meeting or tea discussion include actual minutes and action_items on a meeting event. The desktop adds plans, checks and lessons to Mashwara and minutes to the relevant room. Lessons are retained locally in the timeline and included on later tasks. Update the corresponding Muse brain separately.

A successful workflow_version 4 task needs a memory read, a done event with plan, check, rating from 0 to 10 and output_path or output_url, then post_reply with the real result. For chat use output_path equal to chat. Work requires an actual HTTPS URL or workspace path. Use failed with a reason if incomplete. Legacy jobs can still use the earlier reply format. This is a reviewer assertion, not independent verification of output quality. Source events and replies are kept in local SQLite with triggers preventing normal updates and deletes to the timeline. These are not tamper-proof against an administrator.

Salary retains existing monthly rates. Open and inspect a completed output and confirm a single earned salary, bonus and deduction entry with a reason. This records amounts only. No automatic financial policy or money transfer is applied. Output URL availability and quality require human inspection. Back up before upgrade. Do not run two versions simultaneously.

## Build

Windows x64, Node 24, npm and Git. Run from this directory.

```powershell
npm ci
node --test tests/office.test.cjs
npm start
npm run dist
```

GitHub handoff: push the contents of this source tree to the existing Animation-Office repository. Include .github/workflows/windows.yml. Exclude node_modules, dist, user data, credentials and local plans. Verify spending limits before manually dispatching Build Animation Office. The new workflow is designed to run tests, build MSI, check install, packaged launch and uninstall on the runner, then retain the unsigned MSI and SHA256.txt as a private-repository artifact for three days. It does not deploy the Worker.

## Validation and limitations

- Local Node tests passed for SQLite chat and restart, memory conflict, synthetic clip with audio and frame outputs, rejection and acceptance of fixture evidence, watcher reply and duplicate handling, and Worker RPC against a local SQLite adapter.
- Hidden Electron smoke passed with a separate temp workspace, five desks, profile save, tray, private chat and a synthetic file reply. It does not contact Muse.
- NOT TESTED: GitHub-hosted build, setup launch, uninstall/upgrade, live F drive records, live automatic hiring, real voice notes and playback, OS notification delivery, Cloudflare deployment, real D1 and Muse permissions, scheduled claims, real animation or grading, and production security.
- This preview uses Electron's default icon. The included FFmpeg and FFprobe packages are legacy GPL builds. Use only trusted fixtures. Before wider distribution, update and review binaries, bundled notices, matching source availability, signing, security and retention. Keep the preview private.


## Portable use and migration

Quit the old app via its tray menu first. Back up the workspace while closed. Extract the entire portable ZIP to a new writable directory and run Animation Office.exe in it. Do not copy just the executable or launch from a ZIP viewer. Use the same Windows account for remembered settings. Do not run two versions against one workspace. Portable mode still uses the local F drive and Windows app data. Use the MSI only for a clean install. No NSIS launcher is required.

For an existing desktop database, Community/hire-records.json is a private JSON array of objects with name, optional role and optional salary. Existing names are matched case-insensitively. On startup the app retains the old candidate evidence, creates a before-onboarding snapshot for the first migration and reserves available desks.

## Automatic reviews in 0.3.0

Quit the previous desktop from the tray and back up the office first. Keep the existing pairing and schedule. Apply the source changes to the existing repository without overwriting any private configuration. Deploy only mcp-server/worker.mjs on the existing Worker with unchanged DB binding, device fingerprint and connector credentials. Refresh the MCP tool list. Do not deploy the placeholder Wrangler configuration.

The connected app submits pending IDs and names to POST /reviews on startup and every five minutes. In the existing authorized Muse check, call list_pending_reviews. Match the ID and name to an actual original test. Inspect the video and listen to the audio. Obtain role and salary from verified records. If unavailable, leave the seat pending. Use submit_hire_review with all fields defined in tools/list. Send Roman Urdu notes and an explicit pass or fail. Use the original file SHA-256 in lowercase and include an actual H.264/AAC MP4 excerpt as raw base64 with no prefix. Aim for 2 to 5 seconds with movement and audible sound. Keep it below 900000 bytes and within connector limits. Never submit generated placeholders, fabricated grades or a public video URL.

The desktop decodes up to 20 seconds, samples three frames per second, checks for changing frames and non-silent audio, and compares hashes across seats. The reviewer is trusted for authorship, source digest, full-video assessment and grading. Clip checks alone cannot authenticate the original. A valid pass activates the existing desk. Previously recorded salary and role take precedence. Failures and rejections remain pending for corrected evidence. A submission is only confirmed after the desktop saves and acknowledges the revision. An empty pending list alone does not prove hiring.

D1 stores the latest submission per candidate including clips. Local SQLite and Community/Reviews keep results and local evidence. Keep this data private. Automatic hiring still requires write access to the workspace database and Community/Reviews. It does not use Banayi Videos. Permission or connectivity errors should be resolved before retrying.

Local testing uses isolated fixtures. Live Muse delivery, Cloudflare deployment, real D1, connector size limits, real candidate decisions and the five-minute production schedule are NOT TESTED.

