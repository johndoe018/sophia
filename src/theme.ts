export type Theme = "light" | "dark";

export function applyTheme(theme: Theme) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.style.colorScheme = theme;
  const meta = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (meta) meta.content = theme === "dark" ? "#101113" : "#efefee";
}

export function restoreProfileTheme(theme: Theme) {
  applyTheme(theme);
  try {
    localStorage.setItem("sophia-theme", theme);
  } catch {
    // Supabase is the source of truth. The local copy only helps first paint.
  }
}
