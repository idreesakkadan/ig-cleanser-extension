# IG Following Cleanser (personal Chrome extension)

Unfollows a list of Instagram accounts from your own logged-in session: paced, capped, and verified.

## Install
1. `chrome://extensions` -> turn on **Developer mode** -> **Load unpacked** -> pick this folder.
2. Open `https://www.instagram.com/` (logged in) and **reload it once** so the extension attaches.
3. Click the extension icon to open the side panel.

## Use
1. Paste usernames/IDs or load a CSV (a `username` / `id` column is detected; otherwise the first column).
2. **Dry-run** first: the log says how many of your list you still follow.
3. **Start** (click twice to confirm). Keep the Instagram tab open. Pause/Stop any time.
4. Progress is saved; reopen and Start again to continue. Done accounts are never repeated.

Defaults: 30-70 s between unfollows, 100 per day (local midnight reset). Settings are clamped for safety: delay is never below 20 s and the daily cap never above 150. Every unfollow is verified against your Following list. The run stops on any block, error or unverified result.

## Rate-limit safeguard
If Instagram answers with a rate limit (HTTP 429, "try again later"), the run does not stop at once. It cools down (15 min the first time, 45 min the second; status shows `cooldown`), retries the same account, and from then on waits 2x (then 3x) longer between unfollows. A third rate limit stops the run: wait 24-48 h. Hard blocks (`feedback_required`, `checkpoint`, `action_blocked`) always stop the run immediately and are never retried. Keep the tab open during a cooldown; Stop cancels it.

## If it stops with "request id may be stale"
Instagram changes an internal request id (`doc_id`) now and then. Click **Learn doc_id: off** (turns ON), unfollow one account by hand on instagram.com, and the new id is captured and saved. Turn learn mode off, then Start again.

## Notes and risks
- Run it in **one Instagram tab at a time**; two tabs running at once would each keep their own pace and cap.
- Automation breaks Instagram's terms; at a human pace on your own account the usual consequence is a temporary "Action Blocked". If you see one, stop for 24-48 h.
- Uses undocumented internals; expect it to need maintenance.
- Nothing leaves your machine. Tests: `npm test` (Node 20+).
