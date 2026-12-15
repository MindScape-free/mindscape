import { fireEvent, render, screen } from '@testing-library/react';
import { DeferredChatPanel } from '@/components/chat/deferred-chat-panel';

jest.mock('next/dynamic', () => ({
  __esModule: true,
  default: () => function ChatFixture({ isOpen }: { isOpen: boolean }) {
    return <div hidden={!isOpen} data-testid="chat-fixture"><input aria-label="Chat draft" /></div>;
  },
}));

test('mounts chat only on demand and preserves the conversation panel across close/reopen', () => {
  const props = { topic: 'Stars', onClose: jest.fn() };
  const { rerender } = render(<DeferredChatPanel {...props} isOpen={false} />);
  expect(screen.queryByTestId('chat-fixture')).not.toBeInTheDocument();
  rerender(<DeferredChatPanel {...props} isOpen />);
  fireEvent.change(screen.getByRole('textbox', { name: 'Chat draft' }), { target: { value: 'How do stars form?' } });
  rerender(<DeferredChatPanel {...props} isOpen={false} />);
  expect(screen.getByTestId('chat-fixture')).not.toBeVisible();
  rerender(<DeferredChatPanel {...props} isOpen />);
  expect(screen.getByRole('textbox', { name: 'Chat draft' })).toHaveValue('How do stars form?');
});
