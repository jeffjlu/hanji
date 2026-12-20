import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { UpdatePromptView } from './UpdatePrompt';

afterEach(cleanup);

describe('UpdatePromptView', () => {
  it('renders an empty polite status region when nothing is waiting', () => {
    render(<UpdatePromptView ready={false} onReload={() => {}} />);
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('shows the message and a Reload button, and calls back on click', () => {
    const onReload = vi.fn();
    render(<UpdatePromptView ready onReload={onReload} />);
    expect(screen.getByRole('status').textContent).toContain('New version ready.');
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('disables the button while reloading', () => {
    render(<UpdatePromptView ready busy onReload={() => {}} />);
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true);
  });

  it('says when the reload failed, and lets the learner try again', () => {
    render(<UpdatePromptView ready failed onReload={() => {}} />);
    expect(screen.getByRole('status').textContent).toContain('Couldn’t reload');
    expect((screen.getByRole('button', { name: 'Reload' }) as HTMLButtonElement).disabled).toBe(
      false
    );
  });
});
