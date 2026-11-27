
    // ======================================================================
    //  ЗАПУСК
    // ======================================================================
    (function boot() {
      paintLogos();
      const u = restoreSession();
      if (u) { sessionUser = u; startWorkspace(); return; }
      if (location.hash === '#staff' || location.hash === '#admin') { openStaffAuth(); return; }
      renderStorefront();
    })();
    // Обновление витрины, если данные поменялись в другой вкладке
    window.addEventListener('storage', e => {
      if (e.key !== DB_KEY) return;
      db = normalizeDb(Storage.load());
      if (sessionUser) sessionUser = db.users.find(u => u.id === sessionUser.id) || sessionUser;
      if (!$('storefront-view').classList.contains('hidden')) renderStorefront();
    });
  </script>
</body>
</html>
