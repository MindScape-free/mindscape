'use client';

import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { CAPABILITY_META, type AgentCapability } from '@/lib/agent-workspace';

interface AddAgentDialogProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (name: string, capability: AgentCapability) => Promise<void>;
}

const field =
  'mt-1.5 h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-zinc-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function AddAgentDialog({ isOpen, onClose, onCreate }: AddAgentDialogProps) {
  const [name, setName] = useState('');
  const [capability, setCapability] = useState<AgentCapability>('image_studio');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a name for the new agent.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await onCreate(name.trim(), capability);
      setName('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create draft agent.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={open => { if (!open) onClose(); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add agent</DialogTitle>
          <DialogDescription>
            Create an inactive draft from a supported capability. It will not go live or override any existing route until tested and published.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="add-agent-capability" className="block text-sm font-medium text-foreground">
              Capability
            </label>
            <select
              id="add-agent-capability"
              className={field}
              value={capability}
              onChange={e => setCapability(e.target.value as AgentCapability)}
            >
              {(Object.keys(CAPABILITY_META) as AgentCapability[]).map(cap => (
                <option key={cap} value={cap}>{CAPABILITY_META[cap].label}</option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">
              {CAPABILITY_META[capability].description}
            </p>
          </div>
          <label className="block text-sm font-medium text-foreground">
            Agent name
            <input
              type="text"
              className={field}
              placeholder={`e.g. ${CAPABILITY_META[capability].label} v2`}
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </label>
          {error && <p role="alert" className="text-xs text-red-300">{error}</p>}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving || !name.trim()}>
              {saving ? 'Creating…' : 'Create draft'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
