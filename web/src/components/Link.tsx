import type { AnchorHTMLAttributes, MouseEvent, ReactNode } from 'react';
import { navigate } from '../hooks/useRoute';
import { routeToPath, type Route } from '../lib/route';

export interface LinkProps extends Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> {
  to: Route;
  replace?: boolean;
  children: ReactNode;
}

/** Plain <a href> that navigates in-app; new-tab and modifier clicks keep the browser's behavior. */
export function Link({ to, replace = false, onClick, children, ...rest }: LinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (rest.target !== undefined && rest.target !== '_self')
    ) {
      return;
    }
    event.preventDefault();
    navigate(to, { replace });
  };
  return (
    <a {...rest} href={routeToPath(to)} onClick={handleClick}>
      {children}
    </a>
  );
}
