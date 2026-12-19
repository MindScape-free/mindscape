import { useState } from 'react';
import { MapActionsMenu } from '@/components/library/map-actions-menu';
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ImageGenerationDialog } from '@/components/mind-map/image-generation-dialog';
import { ideateImageConceptsAction } from '@/app/actions/nodes';

jest.mock('@/app/actions/nodes', () => ({
  ideateImageConceptsAction: jest.fn(),
}));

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

it('supports visual aspect/style cards, safety preflight cleaning, and AI scene ideas', async () => {
  global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => catalogue });
  jest.mocked(ideateImageConceptsAction).mockResolvedValue({
    concepts: [
      {
        title: 'Focused Orbit',
        approach: 'Literal Scene',
        prompt: 'A brass planetary orrery on a sunlit wooden desk, shallow depth of field.',
      },
    ],
    error: null,
  });

  const onGenerate = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
  renderStudio(onGenerate);
  const submit = screen.getByRole('button', { name: 'Generate thumbnail' });
  await waitFor(() => expect(submit).toBeEnabled());

  // Switch aspect ratio to 1:1 Square and style to Minimal
  fireEvent.click(screen.getByRole('radio', { name: /Square/i }));
  fireEvent.click(screen.getByRole('radio', { name: 'Minimal' }));

  // Trigger safety preflight warning and clean it
  const prompt = screen.getByRole('textbox', { name: 'Prompt' });
  fireEvent.change(prompt, { target: { value: 'Orbital motion diagram with text saying Gravity' } });
  expect(await screen.findByRole('button', { name: 'Clean prompt' })).toBeVisible();
  fireEvent.click(screen.getByRole('button', { name: 'Clean prompt' }));
  expect(prompt).not.toHaveValue('Orbital motion diagram with text saying Gravity');

  // Suggest 3 AI scene ideas and apply one
  fireEvent.click(screen.getByRole('button', { name: 'Suggest 3 ideas' }));
  const conceptBtn = await screen.findByRole('button', { name: /Focused Orbit/i });
  fireEvent.click(conceptBtn);
  expect(prompt).toHaveValue('A brass planetary orrery on a sunlit wooden desk, shallow depth of field.');

  fireEvent.click(submit);
  await waitFor(() => expect(onGenerate).toHaveBeenCalledWith(expect.objectContaining({
    aspectRatio: '1:1',
    width: 1024,
    height: 1024,
    style: 'minimal illustration',
    enhancedPrompt: 'A brass planetary orrery on a sunlit wooden desk, shallow depth of field.',
  })));
});

it('renders dynamic styles and quick chips returned by /api/generate-image', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      ...catalogue,
      agentConfig: {
        enableConceptIdeation: true,
        enableSafetyPreflight: true,
        defaultStyle: 'none',
        styles: [
          { value: 'none', label: 'Auto' },
          { value: 'blueprint', label: 'Blueprint', promptHint: 'technical isometric blueprint' },
        ],
        quickChips: [{ label: '+ Blueprint', text: 'clean technical blueprint lines' }],
      },
    }),
  });

  const onGenerate = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
  renderStudio(onGenerate);
  const submit = screen.getByRole('button', { name: 'Generate thumbnail' });
  await waitFor(() => expect(submit).toBeEnabled());

  fireEvent.click(screen.getByRole('radio', { name: 'Blueprint' }));
  fireEvent.click(screen.getByRole('button', { name: '+ Blueprint' }));
  fireEvent.click(submit);

  await waitFor(() => expect(onGenerate).toHaveBeenCalledWith(expect.objectContaining({
    style: 'blueprint',
    enhancedPrompt: 'An orbital diagram, clean technical blueprint lines',
  })));
});
