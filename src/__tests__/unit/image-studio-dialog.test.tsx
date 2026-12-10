import { useState } from 'react';
import { MapActionsMenu } from '@/components/library/map-actions-menu';
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ImageGenerationDialog } from '@/components/mind-map/image-generation-dialog';

const catalogue = {
  available: true,
  models: [{ id: 'flux-2-klein-4b', label: 'FLUX.2 Klein 4B', provider: 'Cloudflare Workers AI' }],
};

function renderStudio(onGenerate = jest.fn<Promise<void>, []>().mockResolvedValue(undefined)) {
  const onClose = jest.fn();
  render(<ImageGenerationDialog
    isOpen
    target="thumbnail"
    onClose={onClose}
    onGenerate={onGenerate}
    nodeName="Orbital motion"
    nodeDescription="Mind map thumbnail"
    initialPrompt="An orbital diagram"
    onEnhancePrompt={async prompt => prompt}
    isEnhancing={false}
  />);
  return { onClose, onGenerate };
}

let originalFetch: typeof global.fetch;
beforeEach(() => { originalFetch = global.fetch; });
afterEach(() => { global.fetch = originalFetch; });

it('shows an unavailable renderer clearly and disables Generate', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true, json: async () => ({ available: false, models: [], message: 'Free renderer not configured.' }),
  });
  const { onGenerate } = renderStudio();
  expect(await screen.findByText('Free renderer not configured.')).toBeVisible();
  expect(screen.getByRole('button', { name: 'Generate thumbnail' })).toBeDisabled();
  expect(onGenerate).not.toHaveBeenCalled();
});

it('keeps the prompt open on failure and lets the user retry', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => catalogue });
  const generate = jest.fn<Promise<void>, []>().mockRejectedValueOnce(new Error('Free quota reached.')).mockResolvedValueOnce(undefined);
  const { onClose } = renderStudio(generate);
  const submit = screen.getByRole('button', { name: 'Generate thumbnail' });
  await waitFor(() => expect(submit).toBeEnabled());
  const prompt = screen.getByRole('textbox', { name: 'Prompt' });
  fireEvent.change(prompt, { target: { value: 'Orbiting planet, editorial illustration' } });
  fireEvent.click(submit);
  expect(await screen.findByRole('alert')).toHaveTextContent('Free quota reached.');
  expect(prompt).toHaveValue('Orbiting planet, editorial illustration');
  expect(onClose).not.toHaveBeenCalled();
  fireEvent.click(submit);
  await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
  expect(generate).toHaveBeenLastCalledWith(expect.objectContaining({
    model: 'auto', width: 1024, height: 576, enhancedPrompt: 'Orbiting planet, editorial illustration',
  }));
});

it('restores Library clicks after opening Image Studio from More actions and generating', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => catalogue });
  const initialPointerEvents = document.body.style.pointerEvents;
  const onLibraryClick = jest.fn();
  const onGenerate = jest.fn().mockResolvedValue(undefined);
  function LibraryThumbnailFlow() {
    const [studioOpen, setStudioOpen] = useState(false);
    return <>
      <button onClick={onLibraryClick}>Open canvas</button>
      <MapActionsMenu>
        <DropdownMenuTrigger>More actions</DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onClick={() => setStudioOpen(true)}>AI Image Generator</DropdownMenuItem>
        </DropdownMenuContent>
      </MapActionsMenu>
      {studioOpen && <ImageGenerationDialog isOpen target="thumbnail"
        onClose={() => setStudioOpen(false)} onGenerate={onGenerate}
        nodeName="Figma" nodeDescription="Cover" initialPrompt="A designer reviewing a prototype"
        onEnhancePrompt={async prompt => prompt} isEnhancing={false} />}
    </>;
  }

  const { unmount } = render(<LibraryThumbnailFlow />);
  try {
    fireEvent.keyDown(screen.getByRole('button', { name: 'More actions' }), { key: 'Enter' });
    fireEvent.click(await screen.findByRole('menuitem', { name: 'AI Image Generator' }));
    const generate = await screen.findByRole('button', { name: 'Generate thumbnail' });
    await waitFor(() => expect(generate).toBeEnabled());
    expect(document.body.style.pointerEvents).toBe('none');
    fireEvent.click(generate);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(document.body.style.pointerEvents).toBe(initialPointerEvents);
    fireEvent.click(screen.getByRole('button', { name: 'Open canvas' }));
    expect(onLibraryClick).toHaveBeenCalledTimes(1);
  } finally {
    unmount();
    document.body.style.pointerEvents = initialPointerEvents;
  }
});
