# Decisions

Answer these before the review. A short paragraph each is enough. We will walk through them live.

## 1. Root causes found

List all the bugs you found in the starter screen (both the reported tickets and any additional issues you uncovered while auditing the code) and briefly note how you reproduced or verified each one.

### Ticket 1: Search snaps back to old results

**What happened:** When I typed quickly in the search box, the right results showed for a moment, then the list switched back to results for an earlier keystroke.

**Why:** Every keystroke started a new search, but the old searches were never cancelled. The mock API answers short queries slowly (280 ms for 1–2 letters) and longer ones quickly (45 ms). So when I typed `pay`, the search for `pay` finished first, and then the older, slower search for `pa` finished later and overwrote the list.

**How I reproduced it:** I typed `pay` quickly in the simulator. The Payment incidents appeared, then the list changed to include unrelated "read path" incidents, which match `pa` but not `pay`.

**How I verified the fix:** `__tests__/SearchRegression.test.tsx` makes the search for `a` slow and the search for `auth` fast, types both, and checks that only the two auth incidents (INC-002 and INC-003) are shown. INC-001 matches `a` but not `auth`, so if it appears, the old results came back. The test fails without the fix and passes with it.

### Found while fixing ticket 1: "Searching..." could get stuck

The same code had no error handling. If a search failed, the "Searching..." label never went away. I added a `.catch` that turns it off when a search fails.

A second test in `__tests__/SearchRegression.test.tsx` makes one search fail and checks that "Searching..." goes away and the previous list stays. It fails if the `.catch` doesn't turn the label off.

### Ticket 5: Coming back to the app wipes the search results

**What happened:** I searched for `auth`, picked P1, switched to another app and came back. The search box still said `auth`, but the list showed all P1 incidents, not just the auth ones.

**Why:** When the app comes back, a listener calls `refresh()` to reload the list. That listener was set up once, when the screen first opened, and it kept using the `refresh` from that moment, when the search was still empty. So every time I came back, it loaded all incidents and replaced my search results. The search box looked fine because the search text itself never changed. Only the list was replaced.

**How I reproduced it:** I put a `console.log` in `refresh`. After searching `auth` and coming back to the app, it printed `""`, an empty search.

**How I fixed it:** `refresh` no longer loads anything itself. It just tells the normal search code to run again, by bumping a counter that the search effect watches. That code always uses the current search text, and it gets the same cancelling as ticket 1.

**How I verified the fix:** `__tests__/AppStateRefreshRegression.test.tsx` searches `auth`, picks P1, fakes leaving and coming back to the app, and checks that the auth P1 incident (INC-003) is still shown and the payment one (INC-001) doesn't come back. It fails on the old code and passes with the fix.

### Found while fixing ticket 5: live alerts counted two or three times

**What happened:** Each time I left the app and came back, every live alert was counted one more time. After two returns, a single alert added 3 to the live alert counter.

**Why:** The same listener as in ticket 5 also reconnected the alert feed whenever the app came back. Reconnecting called `alertFeed.subscribe(...)` again, which added another listener, and the old ones were never removed. Nothing was cleaned up when the screen closed either: the app-state listener stayed registered and the feed kept running.

**How I reproduced it:** In a test, I left and returned to the app twice. `alertFeed.getListenerCount()` was 3 instead of 1, and one alert showed `3` in the live alert counter. After the screen closed there were still 3 listeners.

**How I fixed it:** I split the code into two effects, each with a cleanup. The first subscribes to the alert feed once, and unsubscribes and stops the feed when the screen closes. The second listens for the app coming back and only calls `refresh()`. It no longer reconnects the feed, because the feed never disconnects while the screen is open. It removes its listener when the screen closes.

**How I verified the fix:** A second test in `__tests__/AppStateRefreshRegression.test.tsx` checks that there is 1 listener after two returns, that one alert counts as 1, and that there are 0 listeners after the screen closes. It fails on the old code and passes with the fix.

### Ticket 4: Bookmarks disappear on rapid taps

**What happened:** When I tapped Save on three incidents quickly, only one stayed saved. Tapping Save right after the app opened could also lose the bookmark.

**Why:** There were two causes, both in `QueueContext.tsx`.

- Each tap read the saved list from storage, added or removed the incident, and wrote the list back. Reading storage takes a moment, so quick taps all read the same old list before any of them had written. Each write then replaced the one before it, and only the last tap survived.
- When the app opens, it loads the saved list from storage. When that load finished, it replaced the list in memory, so a tap made while it was still loading was wiped out.

**How I reproduced it:** In a test, I tapped Save on INC-001, INC-002 and INC-003 without waiting in between. Storage ended up holding only `["INC-003"]`, and the Saved counter never reached 3. For the launch case, a second test makes the first storage read slow (200 ms) and taps Save while it is still loading. When loading finished, the tap disappeared from the screen.

**How I fixed it:** The list in memory is now the one source of truth.

- A tap updates the list in memory right away with `setBookmarkedIds((current) => ...)`. React passes in the newest list, including taps that are not on screen yet, so quick taps build on each other instead of overwriting each other.
- A separate effect saves the whole list to storage every time it changes.
- At launch, the saved list is merged with any taps made while loading, instead of replacing them.
- Nothing is saved until loading has finished. Otherwise the empty list the app starts with would overwrite the saved bookmarks.

**How I verified the fix:** `__tests__/BookmarkRegression.test.tsx` has two tests, one for quick taps and one for tapping while loading. Each checks both the Saved counter on screen and the list in storage. Both fail on the old code and pass with the fix. I also checked that the second test catches mistakes in the fix: it fails if the "wait until loaded" check is removed, or if the merge is replaced with a plain replace.

### Found while fixing ticket 4: a failed bookmark save was silent

**What happened:** If writing bookmarks to storage failed, for example because the disk was full, nothing appeared on screen. The error was never handled, so the user thought their bookmarks were saved, and they would be gone after a restart. The starter code had the same gap.

**How I fixed it:** The save now handles the error and shows a short message under the filters: "Bookmarks couldn't be saved. Your next bookmark change will try again." Every save writes the whole list, so the next successful save also stores the bookmark that failed, and the message goes away.

**How I verified the fix:** A third test in `__tests__/BookmarkRegression.test.tsx` makes one storage write fail. It checks that the message appears and the bookmark stays on screen. It then taps Save on a second incident and checks that the message is gone and storage holds both bookmarks. It fails without the fix.

### Ticket 2: Expanded notes show up on the wrong incident

**What happened:** I expanded INC-001 and typed the note `db is down`. Then I tapped the P2 filter. INC-001 disappeared, as expected, but INC-002 now showed as expanded, with `db is down` in its note box.

**Why:** FlashList does not create a new row for every incident. To save work, it reuses rows that are already on screen and gives them a different incident to show. The row kept its "expanded" flag and its draft note in its own `useState`, so that state belonged to the reused row, not to the incident. When the row was given INC-002, it still had INC-001's open state and note. Scrolling causes the same thing, because FlashList also reuses rows as they scroll off screen.

**How I reproduced it:** In the tests, the FlashList mock in `jest.setup.js` reuses rows by their position in the list, as the real list does. INC-001 is first in the list. The P2 filter hides it, so INC-002 moves into first place and gets INC-001's old row.

**How I fixed it:** I moved the expanded flags and draft notes out of the row and into a small zustand store (`src/store/incidentUiStore.ts`). The store keeps them by incident id, for example `drafts["INC-001"] = "db is down"`. Each row reads only the values for its own incident, so whichever row shows INC-002 looks up INC-002's own state, which is empty.

**How I verified the fix:** `__tests__/RowStateRegression.test.tsx` expands INC-001, types a note, applies the P2 filter and checks that INC-002 is not expanded. It then goes back to all incidents and checks that INC-001 is still expanded with its own note. It fails on the old code and passes with the fix.

### Ticket 3: Constant stutter and jank

**What happened:** The list re-rendered once a second even when nothing was happening, and tapping Save on one incident re-rendered every row.

**Why:** Two things worked together.

- The context held a clock, `now`, that changed every second. It was only used for the "Synced 3s ago" text in the header, but because it was part of the context value, every component that read the context re-rendered every second.
- Every row called `useQueue()` to get the bookmark list. That subscribed every row to every change in the context: the clock, the search text, live alerts and bookmarks. So a single Save tap re-rendered all rows.

**How I reproduced it:** `__tests__/RenderIsolation.test.tsx` uses `jest.mock` to wrap the real row in a counter, so it can count how many times each row renders. On the old code, all 60 rows re-rendered on every clock tick while the app was idle, and all 60 re-rendered when I tapped Save on INC-002.

**How I fixed it:**

- I moved the clock out of the context into a small `SyncStatus` component in the screen, so only the "Synced ... ago" text re-renders every second.
- Rows no longer read the context. The screen passes each row `bookmarked` (true or false) and `onToggleBookmark` as props.
- I wrapped the row in `React.memo`, so a row re-renders only when its own props change.
- `toggleBookmark` and `renderItem` use `useCallback`, and the filtered list uses `useMemo`, so they stay the same between renders. A function created again on every render would count as a changed prop and stop `memo` from skipping rows.

**How I verified the fix:** With the fix, no row re-renders during 3 seconds of idle time while the "Synced" text keeps counting, and tapping Save re-renders only INC-002. Both tests fail on the old code and pass with the fix. The Save test also fails if `React.memo` is removed. It caught a real mistake while I was fixing this: I had left one `useQueue()` call in the row, and that alone made every row re-render again on Save. The idle test also checks the full header text, because a leftover from this change once made the header show the count twice (see section 4).

### Found while auditing: live alert updates were undone by a search or a return to the app

**What happened:** A live alert adds to an incident's alert count, and can change its status. After a search, or after leaving the app and coming back, the row showed its old count again. The "Live alerts" counter in the header still included the alert, so the screen disagreed with itself.

**Why:** Live alerts only changed the list in memory. The mock API never hears about them, so every search returned the API's own copies with the old counts, and `setIncidents(results)` replaced the whole list. Coming back to the app runs a search too (ticket 5), so this happened on every return. An alert for an incident hidden by the current search was lost the same way.

**How I reproduced it:** In a test, I sent an alert that added 5 alerts to INC-001. Its row went from 14 to 19 alerts. After a fake return to the app it showed 14 again, while the live counter still said 1. Typing a search did the same. On a device, you can watch a row's alert count go up (the feed sends an alert every 4 seconds), then switch apps and come back.

**How I fixed it:** `QueueContext.tsx` now remembers what live alerts changed, by incident id: how many extra alerts, the new status or summary, and the time of the last alert. When search results arrive, `applyLiveUpdates` puts those changes back on top of the API's copy before the list is shown. There are three cases:

- **No alerts for this incident:** show the API's copy as it is.
- **The API's copy is newer than the last alert:** the API already includes those alerts, so show its copy and forget the saved changes. Without this check, a real backend would count the same alerts twice.
- **Otherwise:** show the API's copy plus the alert changes.

The changes are kept in a `useRef`, not in state. Nothing on screen reads them directly, so updating them shouldn't re-render anything, and the search callback needs the latest value at the moment results arrive.

**How I verified the fix:** `__tests__/LiveAlertRegression.test.tsx` has three tests. An alert is kept after returning to the app, including its status change. Alerts are kept after a search, including one that arrives while the search is still running. And once the API's copy already includes the alerts, they are not added again. The first two fail on the old code. The third fails if the "API's copy is newer" check is removed: INC-001 then shows 18 alerts instead of 16.

## 2. State architecture and render isolation

How did you restructure state, context/store subscriptions, and list rows to eliminate unnecessary re-renders and FlashList cell state leaks?

### Expanded rows and draft notes

Expanded rows and draft notes now live in a small zustand store, kept by incident id, instead of inside each row. This fixes ticket 2, because the state belongs to the incident and not to whichever row FlashList happens to reuse.

Each row subscribes to only its own values, with selectors like `state.drafts[incident.id]`. When the store changes, each row compares its value with the previous one and re-renders only if it changed. Typing in one note re-renders only that row.

I considered two other options:

- **React context.** It would also fix the bug, but context sends every change to every component that reads it. Typing one letter in a note would re-render the whole screen and every visible row.
- **FlashList's `useRecyclingState`.** It resets a row's state when the row is given a new incident. That stops the wrong note from showing up, but it also throws away a half-written note as soon as the row scrolls off screen. Losing an on-call engineer's notes is worse than the original bug.

The store is one shared object for the whole app, which is fine for a one-screen app. My tests reset it before each test, so one test's notes can't leak into the next. A test file that doesn't call `reset()` would carry expanded rows and notes from one test into the next. If that became a problem, I would create the store inside the provider instead. Draft notes are kept in memory only, as before: they are not saved when the app is closed.

### Row re-renders

Before, every row read the whole context, and the context changed every second because of the clock. Now:

- **The clock** lives in a small `SyncStatus` component and re-renders only its own line of text.
- **Rows don't read the context.** Each row gets the incident, whether it is bookmarked, and the toggle function as props. Its expanded state and draft note come from the zustand store, by its own id.
- **Rows are wrapped in `React.memo`**, and their props stay the same between renders unless they really changed: `toggleBookmark` and `renderItem` use `useCallback`, and the filtered list uses `useMemo`.

So while idle, no rows re-render. Tapping Save re-renders only the tapped row. A live alert re-renders only the incident it updates, because only that incident object changes.

The screen itself still re-renders when bookmarks, the search text or alerts change, because it needs those values for the filter, the "Saved (n)" count and the header. That is one cheap render, and the rows skip it. For the same reason I did not memoize the context value: once the clock was gone, the screen became the only component reading the context, and it needs every change.

When new search results arrive, every row does re-render, because the API returns new copies of every incident. That is expected, since the list itself changed.

## 3. Async safety and optimistic updates

How did you make async operations and the new optimistic Acknowledge flow safe under rapid taps, slow networks, or failures?

### Search requests

Each search now gets its own cancel handle (`AbortController`). When the user types another letter, React runs the cleanup for the previous search before starting the new one, and that cleanup cancels the old request. So only the latest search can update the list, however slow or fast each response is.

A cancelled search ends with an `AbortError`. That is expected, so the code ignores it. Any other error is a real failure, so the code turns off the "Searching..." label.

I chose cancelling over debouncing (waiting until the user stops typing). Debouncing would make the problem rarer, but a slow response could still arrive late and overwrite newer results. Cancelling makes that impossible.

### Bookmarks

Saving a bookmark no longer waits for storage. A tap updates the list in memory immediately, and an effect then writes the whole list to AsyncStorage. Every write holds the complete, latest list. AsyncStorage handles one operation at a time, in the order it receives them (it uses a serial queue on both iOS and Android), so the last write to finish is always the newest list.

At launch, a tap made before the saved list has loaded is merged into it, not dropped. I chose merging over disabling the Save button until loading finishes, so a tap is never ignored.

If a write fails, the screen still shows the right bookmarks and a short message says they weren't saved. The next change saves the whole list again, and the message goes away once a save works.

### Live alerts while a search is running

Live alerts and search results both change the incident list, and they arrive in any order. An alert can arrive while a search is still running, and the search's results don't include it. So each alert is also remembered by incident id, and every search result gets those changes applied before it is shown. An alert is never lost, whichever finishes first. See the live alert entry in section 1.

## 4. AI usage note

Where did an assistant accelerate your triage, and where did it miss an interaction or suggest a flawed fix that you had to override?

I used Claude (Claude Code in VS Code) throughout. I typed every fix and test myself once I understood it, and I reproduced tickets 1, 2 and 5 in the emulator before fixing them.

**Where it helped:**

- **Explaining unfamiliar parts:** how FlashList reuses rows (ticket 2), why the app-state listener kept an old `refresh` (ticket 5), and why every component that reads a context re-renders when it changes (ticket 3).
- **Writing the regression tests.** Fake timers, a slow storage mock and the render-counting row were new to me. It drafted them and explained each line.
- **Proving the tests work.** It ran each new test against the old code to confirm the test fails, and ran `npx tsc --noEmit` and the full test suite before each commit.
- **Looking past the tickets.** While fixing ticket 5, it noticed that the same listener subscribed to the alert feed again on every return. That became the alert-leak fix.

**Where it missed something:**

- **Ticket 4:** the first version of the "tap right after launch" test passed even without the fix, so it wasn't testing the race at all. We rewrote it to make the first storage read slow, and checked that it now fails if either part of the fix is removed.
- **Ticket 3:** the idle test first expected "Synced 3s ago" after three seconds, but the screen said 2s, because the first sync finishes about 60 ms after launch. I changed the test to check that "Synced 0s ago" goes away.
- **Ticket 3, a bug we introduced:** after the clock moved into `SyncStatus`, the old wrapper `<Text>` and the old count line stayed in the header, so it read "60 shown60 shown". Every test passed, and it was merged before I found it in a final review. I fixed it, and the idle test now checks the whole header text. My lesson: render-count tests prove what re-renders, not what the user sees, so I still check the screen myself.
