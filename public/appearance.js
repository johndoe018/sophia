// Start with the last saved palette before the app and account load.
try {
  if (localStorage.getItem("sophia-theme") === "dark") {
    document.documentElement.dataset.theme = "dark";
    document.documentElement.style.colorScheme = "dark";
    document.querySelector('meta[name="theme-color"]').content = "#101113";
  }
} catch {
  // A browser that blocks local storage can still use the account preference.
}
