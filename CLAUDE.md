# Adding an app: ask about the notification first

Phones that turned on notifications on woobrothers.my get a "new app" notice for every
app id that appears in `apps.json` (the push worker in `push/` checks every 5 minutes after
the site updates). So before merging a new app, always ask Bryan:
"要发通知吗？" (send a notification?)

- Yes: add the app as usual.
- No: add `"notify": false` to that app's entry. It is then recorded but never announced.

Never merge a new app without asking. The question is only for new apps; changing an
existing app never sends anything.

Shared standard for all of Bryan Woo's apps:
https://github.com/bryanwoo988/woobrothers.my/blob/main/APP-STANDARDS.md
