// A "#heading" link inside a document, named the way GitHub and Notion name
// headings, so a link written for them lands here too.

export function headingSlug(text: string): string {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s+/g, '-');
}

export const isInPageLink = (href: string): boolean => /^#./.test(href);

export function findHeading<T extends { textContent: string | null }>(headings: Iterable<T>, href: string): T | null {
  if (!isInPageLink(href)) return null;
  const want = decodeURIComponent(href.slice(1)).toLowerCase();
  for (const el of headings) if (headingSlug(el.textContent ?? '') === want) return el;
  return null;
}

/** Scrolls the heading a "#" link names into view, inside `root`. False when there is none. */
export function jumpToHeading(root: ParentNode | null | undefined, href: string): boolean {
  const el = root ? findHeading(root.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'), href) : null;
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  return !!el;
}
