import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ImageGenerationDialog } from '@/components/mind-map/image-generation-dialog';

jest.mock('@/components/ui/dialog', () => {
  const Container = ({ children }: { children: React.ReactNode }) => <div>{children}</div>;
  return {
    Dialog: ({ open, children }: { open: boolean; children: React.ReactNode }) => open ? <div>{children}</div> : null,
    DialogContent: Container,
    DialogDescription: Container,
    DialogHeader: Container,
    DialogTitle: Container,
  };
});

it('keeps custom prompts while retrying and enables Generate only when the free renderer is available', async () => {
  const original = global.fetch;
  const onGenerate = jest.fn();
  global.fetch = jest.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ available: false, models: [], message: 'The free image renderer has not been set up yet.' }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ available: true, models: [{ id: 'flux-2-klein-4b', label: 'FLUX.2 Klein 4B', provider: 'Cloudflare Workers AI' }] }) });
  try {
    render(<ImageGenerationDialog isOpen onClose={jest.fn()} onGenerate={onGenerate} nodeName="Water"
      nodeDescription="A topic" initialPrompt="Initial idea" onEnhancePrompt={jest.fn()} isEnhancing={false} />);
    await screen.findByText('The free image renderer has not been set up yet.');
    const prompt = screen.getByRole('textbox', { name: 'Prompt' });
    fireEvent.change(prompt, { target: { value: 'A blue ceramic bowl of water' } });
    const generate = screen.getByRole('button', { name: 'Generate image' });
    expect(generate).toBeDisabled();
    expect(screen.queryByText(/watch progress/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Check again' }));
    await waitFor(() => expect(generate).toBeEnabled());
    expect(prompt).toHaveValue('A blue ceramic bowl of water');
    fireEvent.click(generate);
    await waitFor(() => expect(onGenerate).toHaveBeenCalledWith(expect.objectContaining({
      enhancedPrompt: 'A blue ceramic bowl of water', model: 'auto',
    })));
  } finally {
    global.fetch = original;
  }
});
