# Animation Office · Windows preview 0.1

Private Windows x64 evaluation build. Based on the original Frame Studio office.html. The desktop client and hosted queue have independent lifecycles. This repository contains no Muse account, models, deployment secrets, private records or automated Muse schedule.

## Launch and workspace

Use the unsigned per-user Animation-Office-Setup.exe on a Windows test account. No admin install is requested. Windows or organization policy may restrict unsigned apps. The app asks to use F:\Animation Office on launch. Ensure this drive is available. The first run creates missing subfolders, Agents/office.sqlite and exports. Back up any existing CHATBOX.md and Agents/desk-N.json before first use, since these are generated views. Existing browser storage, salaries in PKR and previous HTML exports are not imported. The five initial profiles have unset Gem amounts.

- Select a desk or room. The inspector opens the profile, bonus, hearts, rank, memory, test history, salary and notes. Work manages deadlines. New assignments are queued. Editing a local deadline does not change an already published task.
- Library imports a picked local image or video, or records an HTTPS bookmark. It does not download TikTok links. Use trusted MP4 with H.264/AAC or WebM. Reference/<id> contains source, metadata, thumbnail, contact sheet and DETAILS.md. Select Assign review to publish a job with the contact sheet. Full clips stay local.
- Review a video by opening the contact sheet, playing with sound, filling the script and weaknesses, rating it, and explicitly confirming both checks. The app can verify playback events, not human perception. A still, silent video or bookmark cannot pass the audiovisual gate.
- Hire agent supports one draft. Supply CV, training duration, evidence and Pass for every stage, a passed video assessment and Zahid's final decision. These are manual attestations. Verify the candidate actually produced that clip. There is no separate Windows identity check for Zahid. Hire six starts floor two. Maximum 30 seats. Compensation is bookkeeping only.
- Voice note requests mic after a click. Recording stops on pause or manual Send voice. Confirm before queuing. End releases the mic. If permission fails, type. Group notes are ordered by predecessor ID. Returned reply.webm is playable in chat. Real-time calls, on-device AI generation and automatic animation production are not provided in this desktop preview.
- Close or minimize hides the window. Use the tray to reopen, sync or quit. No work occurs when Windows sleeps or the app is closed. Local records remain on disk. Permissions, caches and encrypted device settings use Electron's per-user app data. Use a private OS account. SQLite, Markdown and audio files are not encrypted.

## Bridge

Each task has Community/Tasks/<uuid>/task.json and task.md. Read task.json and its input_files relative to the workspace. Resolve a predecessor before starting a group turn. Complete the task using only one route. The backup route requires separately approved paired file access. Write reply.webm first if applicable, then atomically rename a UTF-8 reply.json containing task_id, exact agent, status (done or failed), Roman Urdu message, completed_at and optional result_files. Do not edit generated CHATBOX.md. Memories use <agent>-memory.md and a sibling .lock during writes. Reopen on conflict. The app ignores duplicate final replies. Independent workers could still start the same task if both routes are used simultaneously.

The primary route is an outbound desktop sync to a private Cloudflare Worker, with a separate MCP endpoint. Use a dedicated private deployment per office. No tunnel, localhost chat or automatic access to F: is required. Setup is manual and subject to hosting permissions and cost approval.

1. In mcp-server use a configured Wrangler CLI. Create a D1 database with `wrangler d1 create animation-office`. Insert its ID in wrangler.toml locally. Apply `wrangler d1 execute animation-office --remote --file=schema.sql`.
2. Configure separate high-entropy MUSE_KEY and DEVICE_KEY via secure secret settings, never chat or Git. Use `wrangler secret put MUSE_KEY` and `wrangler secret put DEVICE_KEY` or the dashboard. Deploy with `wrangler deploy` after approval. Empty or identical keys are rejected.
3. In desktop Settings enter the HTTPS origin and DEVICE_KEY. Windows safeStorage protects the local credential. Confirm only a trusted origin. All pending and future jobs can sync with six recent room messages, a memory excerpt, voice notes and contact sheets. Set up with synthetic data first. The server stores those records in D1 until manually removed. Disconnecting stops future sync, not in-flight requests or retained data. Do not switch deployments with unfinished tasks. There is no automatic deletion or signed large-file service.
4. Connect Muse through its secure custom connector to https://YOUR-HOST/mcp with an Authorization Bearer header using MUSE_KEY. Verify connector support first. The service implements stateless JSON responses to Streamable HTTP POST, not OAuth or server push. Set up approved five-minute checks separately. The desktop polls every five minutes, or use Sync now. This is not an always-on agent.
5. Muse uses claim_task, read_chat, read_memory, get_reference and post_reply. A claim expires after 30 minutes. Small files are base64. Use WebM voice_base64 for an audio response. Keep each attachment below 1 MB. For larger media use the authorized file bridge. Updates through update_memory, update_candidate, save_test and set_cabin_status appear as proposals in Queue and updates.json. Review and apply manually. Never approve hiring from remote text alone. Replies must come from actual work. No scripted response is generated.
6. Test with a new non-sensitive ID. Check server receipt, claim, returned reply and restart before relying on the connection. Failed exports are distinct from SQLite success. Sync now reconciles job files. A cloud outage does not invalidate the local queue.

## Build

Windows x64, Node 24, npm and Git. Run from this directory.

```powershell
npm ci
node --test tests/office.test.cjs
npm start
npm run dist -- --publish never
```

GitHub handoff: push the contents of this source tree to the private Animation-Office repository. Include .github/workflows/windows.yml. Exclude node_modules, dist, user data, credentials and local plans. Verify spending limits before manually dispatching Build Animation Office. The workflow runs tests, builds NSIS and retains the unsigned EXE and SHA256.txt as a private-repository artifact for three days. It does not deploy the Worker.

## Validation and limitations

- Local Node tests passed for SQLite chat and restart, memory conflict, synthetic clip with audio and frame outputs, rejection and acceptance of fixture evidence, watcher reply and duplicate handling, and Worker RPC against a local SQLite adapter.
- Hidden Electron smoke passed with a separate temp workspace, five desks, profile save, tray, private chat and a synthetic file reply. It does not contact Muse.
- NOT TESTED: GitHub-hosted build, setup launch, uninstall/upgrade, live F drive records, full manual hiring and media playback, real voice notes and playback, OS notification delivery, Cloudflare deployment, real D1 and Muse permissions, scheduled claims, real animation or grading, and production security.
- This preview uses Electron's default icon. The included FFmpeg and FFprobe packages are legacy GPL builds. Use only trusted fixtures. Before wider distribution, update and review binaries, bundled notices, matching source availability, signing, security and retention. Keep the preview private.
