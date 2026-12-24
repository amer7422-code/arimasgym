import AppIcon, { type AppIconName } from "./AppIcon";

/**
 * APPLE-08: the section's own icon before a page's large title, the same tile the sidebar shows, so a person sees at once
 * which page opened. Put it first inside the <h1>. It is decoration: a screen reader hears the title alone, and the
 * switch for state symbols in Settings hides it.
 */
export function PageIcon({ name }: { name: AppIconName }) {
  return (
    <AppIcon
      className="page-icon"
      iconClassName="page-icon-glyph"
      name={name}
      variant="badge"
    />
  );
}

export default PageIcon;
