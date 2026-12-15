import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

/**
 * A utility function to merge Tailwind CSS classes with clsx.
 * @param {...ClassValue[]} inputs - An array of class values.
 * @returns {string} The merged class string.
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/**
 * Removes citation numbers in brackets (e.g., [1], [2], [1][4]).
 * @param {string} text - The text to clean.
 * @returns {string} The cleaned text.
 */
export const cleanCitations = (text: string): string => {
  if (!text) return '';
  // Match [1], [2], [10] etc. Global flag handles multiple occurrences.
  return text.replace(/\[\d+\]/g, '').trim();
};

/**
 * Formats a date into a short, relative time string (e.g., "5m", "2h", "3d").
 * @param {Date} date - The date to format.
 * @returns {string} The formatted short time string.
 */
export function formatShortDistanceToNow(date: Date): string {
  const now = new Date();
  const seconds = Math.floor((now.getTime() - date.getTime()) / 1000);

  if (seconds < 60) {
    return '1m'; // Show 1m for anything under a minute
  }
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return `${hours}h`;
  }
  const days = Math.floor(hours / 24);
  if (days < 30) {
    return `${days}d`;
  }
  const months = Math.floor(days / 30);
  if (months < 12) {
    return `${months}mo`;
  }
  const years = Math.floor(days / 365);
  return `${years}y`;
}

/**
 * Converts a string to PascalCase.
 * @param {string} str - The string to convert.
 * @returns {string} The PascalCase version of the string.
 */
export function toPascalCase(str: string): string {
  if (!str) return '';
  return str
    .replace(/(?:^\w|[A-Z]|\b\w)/g, (word) => word.toUpperCase())
    .replace(/\s+/g, '')
    .replace(/[^a-zA-Z0-9]/g, '');
}

/**
 * Extracts the YouTube video ID from a URL.
 * Delegates to the single canonical implementation in utils/youtube.
 */
import { getVideoId } from '@/utils/youtube/extract-id';
export { getVideoId as extractYoutubeId };

/**
 * Truncates a string to a specified length and adds an ellipsis if needed.
 * @param {string} text - The text to truncate.
 * @param {number} maxLength - The maximum length of the string.
 * @returns {string} The truncated string.
 */
export function truncateText(text: string, maxLength: number): string {
  if (!text || text.length <= maxLength) return text;
  return text.slice(0, maxLength).trim() + '...';
}

export function depthFromServer(depth: 'low' | 'medium' | 'deep'): 'quick' | 'balanced' | 'detailed' {
  const map: Record<string, 'quick' | 'balanced' | 'detailed'> = { low: 'quick', medium: 'balanced', deep: 'detailed' };
  return map[depth];
}
