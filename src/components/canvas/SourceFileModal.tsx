'use client';

import { useState } from 'react';
import Image from 'next/image';
import { X, Globe, Video, FileText, Image as ImageIcon, ArrowRight } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { BlobPdfViewer } from './BlobPdfViewer';
import { parseSourceContent } from './SourceParser';
import { cn, extractYoutubeId } from '@/lib/utils';
import { formatText } from '@/lib/source-text-format';
import 'katex/dist/katex.min.css';
import 'prismjs/themes/prism-tomorrow.css';
import { MindMapData } from '@/types/mind-map';

interface SourceFileModalProps {
  isOpen: boolean;
  onClose: () => void;
  sourceFileContent: string | null;
  sourceFileType: string | null;
  originalPdfFileContent: string | null;
  sourceFile2Content?: string | null;
  sourceFile2Type?: string | null;
  originalPdf2FileContent?: string | null;
  mindMap?: MindMapData | null;
}

export function SourceFileModal({
  isOpen,
  onClose,
  sourceFileContent,
  sourceFileType,
  originalPdfFileContent,
  sourceFile2Content,
  sourceFile2Type,
  originalPdf2FileContent,
  mindMap,
}: SourceFileModalProps) {
  const [activeTab, setActiveTab] = useState<'A' | 'B'>('A');
  const hasPrimarySource = Boolean(sourceFileContent || originalPdfFileContent);
  const hasSecondSource = Boolean(sourceFile2Content || originalPdf2FileContent);
  if (!hasPrimarySource && !hasSecondSource) return null;

  const visibleTab = hasPrimarySource && hasSecondSource ? activeTab : hasPrimarySource ? 'A' : 'B';
  const currentContent = visibleTab === 'A' ? sourceFileContent : sourceFile2Content;
  const currentType = visibleTab === 'A' ? sourceFileType : sourceFile2Type;
  const currentPdf = visibleTab === 'A' ? originalPdfFileContent : originalPdf2FileContent;
  const currentTopic = visibleTab === 'A' ? (mindMap as any)?.topic1 || 'Topic A' : (mindMap as any)?.topic2 || 'Topic B';

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent showCloseButton={false} className="w-[95vw] sm:max-w-7xl h-[92vh] flex flex-col gap-0 rounded-[2rem] p-0 overflow-hidden outline-none shadow-[0_0_50px_rgba(0,0,0,0.5)]">
        <DialogHeader className="px-6 py-2 border-b border-white/10 shrink-0 bg-black/60 flex flex-row items-center justify-between space-y-0">
          <DialogDescription className="sr-only">
            Source preview for {currentTopic}
          </DialogDescription>
          <DialogTitle className="text-xl font-bold text-white flex items-center gap-2 font-orbitron tracking-wide whitespace-nowrap">
            {currentType === 'website' && mindMap?.sourceUrl ? (
              <>
                <Globe className="h-5 w-5 text-blue-400" />
                <div className="flex items-center gap-2">
                  <span>{currentTopic}</span>
                  <a
                    href={mindMap.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-2 flex items-center gap-1 px-2 py-1 rounded-md bg-blue-500/20 text-blue-400 text-[10px] hover:bg-blue-500/30 transition-all font-bold"
                  >
                    Open Original <ArrowRight className="h-3 w-3" />
                  </a>
                </div>
              </>
            ) : currentType === 'image' ? (
              <><ImageIcon className="h-5 w-5 text-purple-400" /> {currentTopic}</>
            ) : currentType === 'youtube' ? (
              <><Video className="h-5 w-5 text-red-500" /> YouTube Video</>
            ) : currentType === 'website' ? (
              <><Globe className="h-5 w-5 text-blue-400" /> {currentTopic}</>
            ) : (
              <><FileText className="h-5 w-5 text-blue-400" /> {currentTopic}</>
            )}
          </DialogTitle>
          <div className="flex items-center gap-3">
            {hasPrimarySource && hasSecondSource && (
              <div role="tablist" aria-label="Source files" className="flex items-center bg-white/5 rounded-full p-1 border border-white/10 mr-4">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'A'}
                  onClick={() => setActiveTab('A')}
                  className={cn(
                    "px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    activeTab === 'A' ? "bg-primary text-white shadow-lg shadow-primary/20" : "text-zinc-400 hover:text-zinc-200"
                  )}
                >
                  Source A
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === 'B'}
                  onClick={() => setActiveTab('B')}
                  className={cn(
                    "px-4 py-1.5 rounded-full text-[10px] font-black uppercase tracking-widest transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    activeTab === 'B' ? "bg-primary text-white shadow-lg shadow-primary/20" : "text-zinc-400 hover:text-zinc-200"
                  )}
                >
                  Source B
                </button>
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center text-zinc-400 hover:text-white rounded-full hover:bg-white/10 transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Close modal"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 pb-2 pt-0 bg-black/5 custom-scrollbar flex flex-col">
          <div className="flex-1 min-h-0 flex flex-col pt-0">
            {currentType === 'image' && currentContent ? (
              <div className="relative flex items-center justify-center flex-1 bg-black/20 rounded-xl overflow-hidden border border-white/5 min-h-[300px]">
                <Image
                  src={currentContent}
                  alt={`Source image for ${currentTopic}`}
                  fill
                  unoptimized
                  className="object-contain shadow-2xl"
                />
              </div>
            ) : currentPdf ? (
              <div className="flex-1 w-full rounded-xl overflow-hidden shadow-inner clay-inset">
                <BlobPdfViewer
                  key={visibleTab}
                  dataUri={currentPdf}
                  className="border-none w-full h-full block bg-white"
                />
              </div>
            ) : currentType === 'youtube' && currentContent ? (
              <div className="flex-1 w-full rounded-xl overflow-hidden border border-white/10 shadow-inner bg-black">
                <iframe
                  src={`https://www.youtube.com/embed/${extractYoutubeId(currentContent)}`}
                  width="100%"
                  height="100%"
                  className="border-none w-full h-full block"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                  title="YouTube Video Player"
                />
              </div>
            ) : (
              <div className="flex-1 overflow-y-auto space-y-6 pb-6">
                {parseSourceContent(currentContent || '').map((source, idx) => (
                  <div 
                    key={idx} 
                    className="bg-white/5 border border-white/10 rounded-2xl overflow-hidden shadow-sm hover:border-white/20 transition-all"
                  >
                    <div className="px-5 py-3 bg-white/10 border-b border-white/5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {source.type.toLowerCase().includes('youtube') ? (
                          <Video className="h-4 w-4 text-red-500" />
                        ) : source.type.toLowerCase().includes('website') ? (
                          <Globe className="h-4 w-4 text-blue-400" />
                        ) : (
                          <FileText className="h-4 w-4 text-purple-400" />
                        )}
                        <span className="text-xs font-bold font-orbitron tracking-wider text-zinc-300 uppercase">
                          {source.type}
                        </span>
                      </div>
                      <span className="text-[10px] text-zinc-500 font-medium">Source #{idx + 1}</span>
                    </div>
                    <div className="p-6">
                      <h3 className="text-lg font-bold text-white mb-4 leading-tight">{source.title}</h3>
                      <div
                        className="text-zinc-300 font-sans text-base leading-relaxed break-words prose prose-invert prose-sm max-w-none prose-a:text-blue-400 prose-a:no-underline hover:prose-a:underline"
                        onClick={(e) => {
                          const target = e.target as HTMLElement | null;
                          const copyBtn = target?.closest('.code-copy-btn, .table-copy-btn') as HTMLElement | null;
                          if (!copyBtn) return;
                          const encoded = copyBtn.getAttribute('data-code') || copyBtn.getAttribute('data-table');
                          if (!encoded) return;
                          try {
                            const binary = atob(encoded);
                            const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
                            const decoded = new TextDecoder().decode(bytes);
                            void navigator.clipboard?.writeText(decoded);
                          } catch {
                            // Ignore malformed clipboard payloads
                          }
                        }}
                        dangerouslySetInnerHTML={{ __html: formatText(source.content || 'No content found.') }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
