'use client';

import { useRef, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from '@/components/ui/dialog';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { MindMapData } from '@/types/mind-map';
import { Button } from './ui/button';
import { Checkbox } from './ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from './ui/select';
import { useToast } from '@/hooks/use-toast';
import { downloadKnowledgePack } from '@/lib/knowledge-pack-pdf';
import { FileText, Copy as CopyIcon, CheckCircle2, Download, Loader2, X, GitBranch, Sparkles, Settings2 } from 'lucide-react';


/**
 * Props for the AiContentDialog component.
 * @interface AiContentDialogProps
 * @property {boolean} isOpen - Whether the dialog is open.
 * @property {() => void} onClose - Function to call when the dialog should be closed.
 * @property {MindMapData} mindMap - The mind map data to display.
 */
interface AiContentDialogProps {
  isOpen: boolean;
  onClose: () => void;
  mindMap: MindMapData;
  isGlobalBusy?: boolean;
}

/**
 * A dialog component that displays the raw AI-generated content of a mind map
 * in a structured, readable format. It also provides an option to download the content as a PDF.
 * @param {AiContentDialogProps} props - The props for the component.
 * @returns {JSX.Element | null} The dialog component or null if no mind map data is provided.
 */
export function AiContentDialog({
  isOpen,
  onClose,
  mindMap,
  isGlobalBusy = false,
}: AiContentDialogProps) {
  const contentRef = useRef<HTMLDivElement>(null);
  const { toast } = useToast();
  const [isDownloading, setIsDownloading] = useState(false);
  const [isCopyingMarkdown, setIsCopyingMarkdown] = useState(false);
  const [showExportOptions, setShowExportOptions] = useState(false);
  const [exportOptions, setExportOptions] = useState<{
    pageSize: 'a4' | 'letter';
    includeCoverPage: boolean;
    includeTableOfContents: boolean;
    includeReferences: boolean;
  }>({
    pageSize: 'a4',
    includeCoverPage: true,
    includeTableOfContents: true,
    includeReferences: true,
  });

  const toggleOption = (key: 'includeCoverPage' | 'includeTableOfContents' | 'includeReferences') =>
    (checked: boolean | 'indeterminate') =>
      setExportOptions((current) => ({ ...current, [key]: checked === true }));

  const handleDownloadPDF = async () => {
    setIsDownloading(true);

    try {
      const fileName = downloadKnowledgePack(mindMap, exportOptions);
      toast({
        title: 'Export Successful',
        description: `"${fileName}" is ready with typed sections, page numbers and running headers.`,
      });
    } catch (error) {
      console.error("Failed to download PDF:", error);
      toast({
        variant: 'destructive',
        title: 'Export Failed',
        description: 'An error occurred while generating the PDF.',
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const copyToMarkdown = () => {
    setIsCopyingMarkdown(true);
    let md = `# ${mindMap.topic}\n\n`;

    if (mindMap.mode === 'compare') {
      const { compareData } = mindMap;
      md += `> ${compareData.root.description || 'Comparison Analysis'}\n\n`;

      md += `## Unity Nexus: Shared Core Principles\n\n`;
      (compareData.unityNexus || []).forEach(node => {
        md += `### ${node.title}\n${node.description || ''}\n\n`;
      });

      md += `## Comparison Dimensions\n\n`;
      (compareData.dimensions || []).forEach(dim => {
        md += `### ${dim.name}\n`;
        md += `- **Topic A Insight**: ${dim.topicAInsight}\n`;
        md += `- **Topic B Insight**: ${dim.topicBInsight}\n`;
        md += `- **Synthesis**: ${dim.neutralSynthesis}\n\n`;
      });

      md += `## Synthesis Horizon\n\n`;
      md += `### Expert Verdict\n${compareData.synthesisHorizon?.expertVerdict || ''}\n\n`;
      md += `### Future Evolution\n${compareData.synthesisHorizon?.futureEvolution || ''}\n\n`;

    } else if (mindMap.subTopics) {
      mindMap.subTopics.forEach(st => {
        md += `## ${st.name}\n\n`;
        (st.categories || []).forEach(cat => {
          md += `### ${cat.name}\n\n`;
          (cat.subCategories || []).forEach(sc => {
            md += `- **${sc.name}**: ${sc.description}\n`;
          });
          md += `\n`;
        });
      });
    }

    navigator.clipboard.writeText(md);
    toast({
      title: 'Copied to Clipboard',
      description: 'Knowledge package copied as Markdown.',
    });
    setTimeout(() => setIsCopyingMarkdown(false), 2000);
  };

  if (!mindMap) return null;

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-6xl h-[90vh] flex flex-col" showCloseButton={false}>
        <DialogHeader className="flex flex-row items-center justify-between border-b pb-4">
          <div>
            <DialogTitle className="text-2xl">Knowledge Package</DialogTitle>
            <DialogDescription>
              High-fidelity {mindMap.mode === 'compare' ? 'comparison analysis' : 'knowledge structure'} for &quot;{mindMap.topic}&quot;.
            </DialogDescription>
          </div>
          <div className="flex items-center gap-2">
            <Button onClick={copyToMarkdown} disabled={isCopyingMarkdown || isGlobalBusy} variant="outline" size="sm" className="hidden md:flex gap-2 rounded-xl">
              {isCopyingMarkdown ? <CheckCircle2 className="h-4 w-4 text-emerald-400" /> : <CopyIcon className="h-4 w-4" />}
              {isCopyingMarkdown ? 'Copied' : 'Copy MD'}
            </Button>
            <Button
              onClick={() => setShowExportOptions((value) => !value)}
              disabled={isGlobalBusy}
              variant="outline"
              size="sm"
              aria-expanded={showExportOptions}
              className="gap-2 rounded-xl"
            >
              <Settings2 className="h-4 w-4" />
              <span className="hidden md:inline">Options</span>
            </Button>
            <Button onClick={handleDownloadPDF} disabled={isDownloading || isGlobalBusy} variant="outline" size="sm" className="hidden md:flex gap-2 rounded-xl">
              {isDownloading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <FileText className="h-4 w-4" />
              )}
              {isDownloading ? 'Processing...' : 'Export PDF'}
            </Button>
            <Button onClick={handleDownloadPDF} disabled={isDownloading || isGlobalBusy} variant="outline" size="icon" aria-label="Download PDF" className="md:hidden">
              <Download className="h-4 w-4" />
            </Button>
            <DialogClose asChild>
              <Button variant="ghost" size="icon" aria-label="Close dialog" className="rounded-xl">
                <X className="h-5 w-5" />
              </Button>
            </DialogClose>
          </div>
        </DialogHeader>

        {showExportOptions && (
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3 border-b border-white/5 bg-white/[0.02] px-2 py-3 text-xs text-zinc-400">
            <span className="text-[10px] font-black uppercase tracking-[0.18em] text-zinc-500">PDF layout</span>
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox
                checked={exportOptions.includeCoverPage}
                onCheckedChange={toggleOption('includeCoverPage')}
                className="border-white/20"
              />
              Cover page
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox
                checked={exportOptions.includeTableOfContents}
                onCheckedChange={toggleOption('includeTableOfContents')}
                className="border-white/20"
              />
              Table of contents
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <Checkbox
                checked={exportOptions.includeReferences}
                onCheckedChange={toggleOption('includeReferences')}
                className="border-white/20"
              />
              References
            </label>
            <div className="ml-auto flex items-center gap-2">
              <span>Page size</span>
              <Select
                value={exportOptions.pageSize}
                onValueChange={(value) => setExportOptions((current) => ({ ...current, pageSize: value as 'a4' | 'letter' }))}
              >
                <SelectTrigger className="h-8 w-[112px] rounded-lg border-white/10 bg-white/5 text-xs">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="a4">A4</SelectItem>
                  <SelectItem value="letter">US Letter</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        )}

        <ScrollArea className="flex-grow -mx-6 px-6 bg-zinc-950/20">
          <div ref={contentRef} className="space-y-6 py-8">
            <div className="mb-10 text-center">
              <h1 className="text-4xl font-black mb-2 text-white">{mindMap.topic}</h1>
              <p className="text-zinc-500 font-medium">
                {mindMap.mode === 'compare' ? 'Side-by-Side Comparison' : 'Comprehensive Knowledge Pack'} • Generated by MindScape AI
              </p>
            </div>

            {mindMap.mode === 'compare' ? (
              <div className="space-y-12">
                {/* Unity Nexus */}
                <div>
                  <h2 className="text-2xl font-bold text-emerald-400 mb-6 flex items-center gap-2">
                    <CheckCircle2 className="h-6 w-6" /> Unity Nexus: Shared Core Principles
                  </h2>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                    {(mindMap.compareData.unityNexus || []).map((node, i) => (
                      <Card key={i} className="bg-zinc-900/50 border-white/5 h-full">
                        <CardHeader className="pb-2">
                          <CardTitle className="text-base text-white">{node.title}</CardTitle>
                        </CardHeader>
                        <CardContent className="text-xs text-zinc-400 leading-relaxed">
                          {node.description}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>

                {/* Dimensions */}
                <div>
                  <h2 className="text-2xl font-bold text-primary mb-6 flex items-center gap-2">
                    <GitBranch className="h-6 w-6" /> Comparison Dimensions
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    {(mindMap.compareData.dimensions || []).map((dim, i) => (
                      <Card key={i} className="bg-zinc-900/50 border-white/5 overflow-hidden">
                        <CardHeader className="bg-white/5 border-b border-white/5 py-4">
                          <CardTitle className="text-lg text-white uppercase tracking-tighter">{dim.name}</CardTitle>
                        </CardHeader>
                        <CardContent className="p-6 space-y-6">
                          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-2">
                              <span className="text-[10px] font-black text-red-500/80 uppercase tracking-widest block">Topic A Insight</span>
                              <p className="text-sm text-zinc-300 leading-relaxed">{dim.topicAInsight}</p>
                            </div>
                            <div className="space-y-2">
                              <span className="text-[10px] font-black text-blue-500/80 uppercase tracking-widest block">Topic B Insight</span>
                              <p className="text-sm text-zinc-300 leading-relaxed">{dim.topicBInsight}</p>
                            </div>
                          </div>
                          <div className="pt-4 border-t border-white/5">
                            <div className="bg-primary/5 border border-primary/10 rounded-xl p-4">
                              <span className="text-[10px] font-black text-primary uppercase tracking-widest block mb-1">Architect&apos;s Synthesis</span>
                              <p className="text-[11px] italic text-zinc-400">{dim.neutralSynthesis}</p>
                            </div>
                          </div>
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                </div>

                {/* Synthesis Horizon */}
                <Card className="bg-zinc-900/50 border-white/10 overflow-hidden rounded-[2rem]">
                  <CardHeader className="bg-amber-500/5 border-b border-amber-500/10">
                    <CardTitle className="text-xl text-amber-500 font-bold flex items-center gap-2">
                      <Sparkles className="h-5 w-5" /> Synthesis Horizon
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-8 grid grid-cols-1 md:grid-cols-2 gap-10">
                    <div className="space-y-3">
                      <h4 className="text-xs font-black text-zinc-500 uppercase tracking-widest">Expert Verdict</h4>
                      <p className="text-zinc-200 text-lg font-medium italic leading-relaxed">
                        &quot;{mindMap.compareData.synthesisHorizon?.expertVerdict}&quot;
                      </p>
                    </div>
                    <div className="space-y-3">
                      <h4 className="text-xs font-black text-zinc-500 uppercase tracking-widest">Future Evolution</h4>
                      <p className="text-zinc-400 text-base leading-relaxed">
                        {mindMap.compareData.synthesisHorizon?.futureEvolution}
                      </p>
                    </div>
                  </CardContent>
                </Card>
              </div>
            ) : mindMap.subTopics ? (
              mindMap.subTopics.map((subTopic, subIndex) => (
                <Card key={`sub-${subIndex}`} className="bg-zinc-900/50 border-white/5 shadow-2xl overflow-hidden rounded-[2rem] break-inside-avoid">
                  <CardHeader>
                    <CardTitle className="text-xl">{subTopic.name}</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3 pl-10">
                    {subTopic.categories?.map((category, catIndex) => (
                      <div key={`cat-${catIndex}`} className="break-inside-avoid">
                        <h4 className="font-semibold text-lg text-primary">
                          {category.name}
                        </h4>
                        <ul className="list-disc pl-6 mt-2 space-y-2 text-muted-foreground">
                          {category.subCategories?.map(
                            (subCategory, subCatIndex) => (
                              <li key={`subcat-${subCatIndex}`}>
                                <strong className="text-foreground">
                                  {subCategory.name}:
                                </strong>{' '}
                                {subCategory.description}
                              </li>
                            )
                          )}
                        </ul>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              ))
            ) : null}
          </div>
        </ScrollArea>
      </DialogContent>
    </Dialog>
  );
}
