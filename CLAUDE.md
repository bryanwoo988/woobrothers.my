# Merging and notifications (Bryan's standing rule, 2026-12-22)

Bryan said: merge without asking him first. Open the PR as usual, then merge it yourself
once the work is done and checked.

Phones that turned on notifications on woobrothers.my get a "new app" notice for every
app id that appears in `apps.json` (the push worker in `push/` checks every 5 minutes after
the site updates). New apps are announced by default:

- Default: add the app as usual, merge, and the notice goes out. Afterwards check the
  worker's log (`POST /admin/log`) that every phone got it.
- Only when Bryan says not to announce an app: add `"notify": false` to that app's entry.
  It is then recorded but never announced.

Changing an existing app never sends anything.

Shared standard for all of Bryan Woo's apps:
https://github.com/bryanwoo988/woobrothers.my/blob/main/APP-STANDARDS.md
