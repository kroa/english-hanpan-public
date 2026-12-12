// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Icon } from './Icon';

afterEach(cleanup);

describe('Icon', () => {
  it('renders the SVG inline, hidden from assistive tech, at the asked size', () => {
    const { container } = render(<Icon name="star" size={28} />);
    const wrapper = container.firstElementChild;
    expect(wrapper?.getAttribute('aria-hidden')).toBe('true');
    expect(wrapper?.getAttribute('data-icon')).toBe('star');
    expect(wrapper?.classList.contains('icon--28')).toBe(true);
    expect(wrapper?.querySelector('svg')).not.toBeNull();
  });
});
