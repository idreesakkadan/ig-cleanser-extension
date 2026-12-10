<p align="center"><img src="icons/icon128.png" alt="IG Following Cleanser logo" width="96"></p>

# IG Following Cleanser

Unfollows a list of Instagram accounts from your own logged-in session: paced, capped, and verified.

- [Install](#install)
- [User guide](#user-guide)
- [Rate-limit safeguard](#rate-limit-safeguard)
- [Troubleshooting](#troubleshooting)
- [Notes and risks](#notes-and-risks)

## Install
1. Go to `chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and pick this folder.
2. Open `https://www.instagram.com/` (logged in) and **reload it once** so the extension attaches.
3. Click the extension icon to open the side panel.

## User guide

> The screenshots below use made-up sample accounts.

The panel has three tabs: **Select** (choose accounts and start), **Run** (watch progress) and **History** (review, undo, export). The pill at the top right always shows the current status (Ready, Running, Paused, Cooling down, Finished…).

### 1. Load your accounts

The first time you open the panel you see a short "How it works" note. Press **Got it** to dismiss it, then **Load my accounts**. The extension reads your Following and Followers lists from the open Instagram tab.

<img src="docs/screenshots/01-first-run.png" alt="First run: How it works note and Load my accounts button" width="320">

If the panel says to open instagram.com, switch to a logged-in Instagram tab in the same window.

### 2. Select who to unfollow

Tick the accounts you want to stop following. Each row shows the username, name, whether the account is private, and whether it follows you back.

<img src="docs/screenshots/02-select.png" alt="Select tab with accounts ticked, pace options and Start button" width="320">

- **Search** by username or name.
- **Filter chips**: *All*, *Doesn't follow back*, *Private*, *Selected*.
- **Select shown** ticks everything currently visible (so filter first, then select). **Clear** unticks all. **Reload** re-reads your lists.
- **Pace**: *Careful* (30-70 s between unfollows), *Balanced* (20-45 s, the default) or *Fast* (20-30 s).
- **Daily limit**: how many unfollows per day, up to 150.
- The line under the button estimates how long the run will take.

<img src="docs/screenshots/04-filter-search.png" alt="Filtering to accounts that don't follow back and searching" width="320">

"Doesn't follow back" is greyed out if the Followers list could not be read.

### 3. Start the run

Press **Start unfollowing**. To avoid accidents, the button turns red and asks you to **tap again** within 6 seconds.

<img src="docs/screenshots/03-confirm.png" alt="Start button in its red confirm state" width="320">

Keep the Instagram tab open while it runs.

### 4. Watch progress

The panel switches to the **Run** tab, showing how many accounts are done, the account being processed, and the time left. Use **Pause** / **Resume** or **Stop** at any time. Progress is saved, so pressing Start again continues where you left off and finished accounts are never repeated.

<img src="docs/screenshots/05-running.png" alt="Run tab showing 12 of 40 unfollowed with a progress bar" width="320">

If Instagram asks the extension to slow down, the status changes to **Cooling down**. It waits, retries the same account and then continues at a slower pace. Nothing is skipped. See [Rate-limit safeguard](#rate-limit-safeguard).

<img src="docs/screenshots/06-cooldown.png" alt="Run tab in the cooling down state with a slow-down notice" width="320">

When the run ends you get a summary. **Choose more accounts** takes you back to the Select tab. If you hit your daily limit, come back tomorrow and press Start to continue.

<img src="docs/screenshots/07-finished.png" alt="Run tab after a finished run" width="320">

The **Technical log** at the bottom of the Run tab has the detailed events, with **Export log** if you need to share them.

### 5. Review, undo and export in History

Every verified unfollow is listed with its time. **Undo** follows the account again (it counts toward the daily limit). **Export CSV** saves the whole list.

<img src="docs/screenshots/08-history.png" alt="History tab with unfollowed accounts, Undo buttons and Export CSV" width="320">

Undo uses an endpoint that has not yet been verified against real Instagram.

### 6. Advanced options

Open **Advanced** on the Select tab for extra tools.

<img src="docs/screenshots/09-advanced.png" alt="Advanced section with a pasted username list and match result" width="320">

- **Select from a list**: paste usernames, IDs or a CSV (or choose a `.csv`/`.txt` file) and press **Select from list**. Matching accounts you follow are ticked, and the note tells you how many matched.
- **Work straight from a list**: you don't have to load your accounts first. Press **Dry-run this list** to check how many are still followed, then **Start from this list** (tap twice to confirm).
- **Pace** and **Daily limit** (max 150) can be set here too, and apply to both routes.
- **Dry-run**: checks the selected accounts without unfollowing anyone.
- **Learn doc_id**: see [Troubleshooting](#troubleshooting).

### Safety, at a glance

- Every unfollow is verified against your Following list.
- The run stops on any block, error or unverified result.
- Delay is never below 20 s and the daily limit never above 150.
- Nothing leaves your machine.

## Rate-limit safeguard
If Instagram answers with a rate limit (HTTP 429, "try again later"), the run does not stop at once. It cools down (15 min the first time, 45 min the second; status shows `cooldown`), retries the same account, and from then on waits 2x (then 3x) longer between unfollows. A third rate limit stops the run: wait 24-48 h. Hard blocks (`feedback_required`, `checkpoint`, `action_blocked`) always stop the run immediately and are never retried. Keep the tab open during a cooldown; Stop cancels it.

## Troubleshooting

**"Could not reach the Instagram tab"**: reload instagram.com and try again.

**It stops with "request id may be stale"**: Instagram changes an internal request id (`doc_id`) now and then. Open **Advanced** and click **Learn doc_id: off** (turns ON), unfollow one account by hand on instagram.com, and the new id is captured and saved. Turn learn mode off, then Start again.

**An "Action Blocked" message from Instagram**: stop for 24-48 h, then use the Careful pace.

## Notes and risks
- Run it in **one Instagram tab at a time**; two tabs running at once would each keep their own pace and cap.
- Automation breaks Instagram's terms; at a human pace on your own account the usual consequence is a temporary "Action Blocked". If you see one, stop for 24-48 h.
- Uses undocumented internals; expect it to need maintenance.
- Tests: `npm test` (Node 20+).
