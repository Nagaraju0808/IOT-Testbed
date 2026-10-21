# Feature checklist (sheet-based scope, 21-10-2026)

The website contains only the features of the two spreadsheets
(*Benign_Activity_Schedule_and_Run_Log.xlsx* and *IoT DDoS Testbed — Device Tracker.xlsx*).

| Page | Status |
|---|---|
| Run Log | ✅ database rules tested (Event IDs E0001…, device name from the Device map, unknown codes rejected, end ≥ start, edits kept in history, no hard delete) · 🟡 page not yet clicked through with a real account |
| Daily Checklist | ✅ one per date, Done/Not done/Issue values tested; checks-done count unit-tested · 🟡 page |
| Device Map | ✅ codes unique + fixed after creation · 20 rows imported from the sheet |
| Device Tracker | ✅ S.No unique, change history · 28 rows entered by Jayasree (the sheet's 26 rows were **not** imported, to avoid duplicates) |
| Schedule / Alexa | ✅ schedule slots and Alexa rotation (continues after the last logged query, wraps after #12) unit-tested |
| How to use | 🟡 static content from the sheet |
| CSV download | ✅ escaping tested; columns follow the sheets |
| Sign-in / access | ✅ only active team members see data (RLS tested, live API checked) |

Removed from the website (data kept in the database): daily report, config changes, captures,
attack runs, device impact, clock sync, problems & decisions, 8-week milestones, validation,
exports page, backups page, audit-log page, settings, search, Trash page.

**Known differences from the sheet**
* Run-log rows can be edited (team choice); every change keeps the old value in History.
  The sheet's "never edit, add a Correction row" is still possible with Action = Correction.
* "Run log rows today" and "Checks done" are calculated, not typed.
