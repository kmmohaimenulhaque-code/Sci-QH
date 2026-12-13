// Pre-paint language/dir (13 app languages; ar/ur are RTL) so there is
      // no LTR flash for returning Arabic/Urdu users. Mirrors src/lib/i18n.ts.
      (function () {
        var langs = ["en","fr","ar","es","pt","de","ru","zh","hi","ur","bn","id","ja"];
        var q = new URLSearchParams(location.search).get("lang");
        var saved = null;
        try { saved = localStorage.getItem("sci-qh-lang"); } catch (e) {}
        var lang = langs.indexOf(q) >= 0 ? q : langs.indexOf(saved) >= 0 ? saved : "en";
        document.documentElement.lang = lang;
        document.documentElement.dir = lang === "ar" || lang === "ur" ? "rtl" : "ltr";
      })();
