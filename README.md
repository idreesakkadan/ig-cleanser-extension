# IG Following Cleanser (personal Chrome extension)

Unfollows a list of Instagram accounts from your own logged-in session: paced, capped, and verified.

## Install
1. `chrome://extensions` -> turn on **Developer mode** -> **Load unpacked** -> pick this folder.
2. Open `https://www.instagram.com/` (logged in) and **reload it once** so the extension attaches.
3. Click the extension icon to open the side panel.

## Use
1. **Select** tab: press *Load my accounts* (reads your Following and Followers lists). Search, filter (All, Doesn't follow back, Private, Selected), and tick the accounts to unfollow.
2. Pick a pace: Careful (30-70 s), Balanced (20-45 s, default) or Fast (20-30 s), and a daily limit (max 150). The estimate shows how long it will take.
3. **Start** (press twice to confirm). Keep the Instagram tab open. The **Run** tab shows progress and time left; Pause or Stop any time. Progress is saved, so Start again to continue; done accounts are never repeated.
4. **History** tab: every verified unfollow, with **Undo** (follows the account again; counts toward the daily limit and uses an endpoint not yet verified against real Instagram) and **Export CSV**.
5. **Advanced**: paste a username/ID/CSV list to select matching accounts, Dry-run, and Learn doc_id.

Every unfollow is verified against your Following list. The run stops on any block, error or unverified result. Settings are clamped: delay never below 20 s, daily limit never above 150.

## Rate-limit safeguard
If Instagram answers with a rate limit (HTTP 429, "try again later"), the run does not stop at once. It cools down (15 min the first time, 45 min the second; status shows `cooldown`), retries the same account, and from then on waits 2x (then 3x) longer between unfollows. A third rate limit stops the run: wait 24-48 h. Hard blocks (`feedback_required`, `checkpoint`, `action_blocked`) always stop the run immediately and are never retried. Keep the tab open during a cooldown; Stop cancels it.

## If it stops with "request id may be stale"
Instagram changes an internal request id (`doc_id`) now and then. Open **Advanced** and click **Learn doc_id: off** (turns ON), unfollow one account by hand on instagram.com, and the new id is captured and saved. Turn learn mode off, then Start again.

## Notes and risks
- Run it in **one Instagram tab at a time**; two tabs running at once would each keep their own pace and cap.
- Automation breaks Instagram's terms; at a human pace on your own account the usual consequence is a temporary "Action Blocked". If you see one, stop for 24-48 h.
- Uses undocumented internals; expect it to need maintenance.
- Nothing leaves your machine. Tests: `npm test` (Node 20+).
