/* Woo Brothers: count each time an app is opened from the phone's home screen, in GoatCounter
   (woobrothers.goatcounter.com, cookie-free). Opens in an ordinary browser tab are not counted.

   How to use: paste this whole file into the app's index.html, inside <head>, between a
   script start tag and end tag, and set APP below to the app's id in woobrothers.my apps.json (e.g. "comparecast").
   GoatCounter then shows an event "home-<id>" for every home-screen open.

   - Counted once per launch: reloading or moving around inside the app does not count again.
   - Opened without internet: the open is kept on the phone and sent the next time the app
     has internet (at most 50 are kept).
   - Nothing is downloaded for people using the app in a browser tab. */
(function () {
  var APP = "your-app-id";
  // One key per app: every app on the same github.io address shares this storage.
  var KEY = "wb-home-opens-" + APP;
  var home = navigator.standalone === true || (window.matchMedia &&
    matchMedia("(display-mode: standalone), (display-mode: fullscreen), (display-mode: minimal-ui)").matches);
  function read() { try { return Math.min(+localStorage.getItem(KEY) || 0, 50); } catch (e) { return 0; } }
  function write(n) { try { if (n) localStorage.setItem(KEY, String(n)); else localStorage.removeItem(KEY); } catch (e) {} }
  if (home) {
    var fresh = true;
    try { fresh = !sessionStorage.getItem(KEY); sessionStorage.setItem(KEY, "1"); } catch (e) {}
    if (fresh) write(read() + 1);
  }
  var loading = false;
  function send() {
    var n = read();
    if (!n) return;
    var gc = window.goatcounter;
    if (gc && gc.count) {
      write(0);
      for (var i = 0; i < n; i++) gc.count({ path: "home-" + APP, title: "Home screen: " + APP, event: true });
      return;
    }
    if (loading || navigator.onLine === false) return;
    loading = true;
    var s = document.createElement("script");
    s.async = true;
    s.src = "https://gc.zgo.at/count.js";
    s.setAttribute("data-goatcounter", "https://woobrothers.goatcounter.com/count");
    s.setAttribute("data-goatcounter-settings", '{"no_onload":true,"no_events":true}');
    s.onload = function () { loading = false; send(); };
    s.onerror = function () { loading = false; s.remove(); };
    document.head.appendChild(s);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", send); else send();
  addEventListener("online", send);
})();
