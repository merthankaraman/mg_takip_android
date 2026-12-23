import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from 'react';

interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  href: string | { pathname?: string; search?: string } | URL;
  replace?: boolean;
  scroll?: boolean;
  children?: ReactNode;
}

function hrefString(href: LinkProps['href']): string {
  if (typeof href === 'string') return href;
  if (href instanceof URL) return `${href.pathname}${href.search}${href.hash}`;
  return `${href.pathname ?? '/'}${href.search ?? ''}`;
}

export default function Link({
  href,
  replace,
  scroll = true,
  onClick,
  children,
  ...rest
}: LinkProps) {
  const url = hrefString(href);
  const external = /^(https?:|mailto:|tel:)/.test(url);
  if (external) {
    return (
      <a href={url} onClick={onClick} {...rest}>
        {children}
      </a>
    );
  }
  return (
    <a
      href={url}
      {...rest}
      onClick={(event: MouseEvent<HTMLAnchorElement>) => {
        onClick?.(event);
        if (
          event.defaultPrevented ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey ||
          event.button !== 0
        ) {
          return;
        }
        event.preventDefault();
        window.dispatchEvent(
          new CustomEvent('mgt:navigate', {
            detail: { href: url, replace: Boolean(replace), scroll },
          }),
        );
      }}
    >
      {children}
    </a>
  );
}
