'use client';

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from '@/components/ui/dialog';
import { AuthForm } from '@/components/auth-form';

interface LoginDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function LoginDialog({ open, onOpenChange }: LoginDialogProps) {
  const handleSuccess = () => {
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md p-0 border-0 bg-transparent shadow-none sm:rounded-[2rem]">
        <DialogTitle className="sr-only">Sign in to MindScape</DialogTitle>
        <DialogDescription className="sr-only">
          Sign in or create an account to save and sync your mind maps.
        </DialogDescription>
        <AuthForm onSuccess={handleSuccess} headingAs="h2" />
      </DialogContent>
    </Dialog>
  );
}
