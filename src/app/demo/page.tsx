import { redirect } from 'next/navigation';
import { MINDSCAPE_TOUR_URL } from '@/lib/mindscape-tour';

export default function DemoPage() {
  redirect(MINDSCAPE_TOUR_URL);
}
