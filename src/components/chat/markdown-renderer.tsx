'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import 'katex/dist/katex.min.css';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import { normalizeChatMath } from './normalize-chat-math';
import rehypeKatex from 'rehype-katex';
import { Copy, Play, Check, Code, ExternalLink, Maximize2, Download, X, Quote } from 'lucide-react';
import { RecallChallenge } from './recall-challenge';
import { toast } from '@/hooks/use-toast';
import { cn } from '@/lib/utils';
import { remarkEntityLink } from './remark-entity-link';
import { getChatLinkHref, remarkChatMediaLinks } from './remark-chat-media-links';
import { QuizCard } from './quiz-card';
import { EntityActionMenu, EntityAction } from './entity-action-menu';
import { motion, AnimatePresence } from 'framer-motion';

let mermaidInitialized = false;

const DynamicSyntaxHighlighter = dynamic(
  async () => {
    const [{ Prism }, { vscDarkPlus }] = await Promise.all([
      import('react-syntax-highlighter'),
      import('react-syntax-highlighter/dist/esm/styles/prism'),
    ]);
    const HighlightedCode = ({ code, language }: { code: string; language: string }) => (
      <Prism
        language={language || 'text'}
        style={vscDarkPlus}
        customStyle={{
          margin: 0,
          padding: '2rem',
          background: 'transparent',
          fontSize: '13px',
          lineHeight: '1.7',
          fontFamily: 'var(--font-mono)',
        }}
      >
        {code}
      </Prism>
    );
    HighlightedCode.displayName = 'DynamicSyntaxHighlighter';
    return HighlightedCode;
  },
  {
    ssr: false,
    loading: () => (
      <div className="p-8 text-xs font-mono text-muted-foreground animate-pulse">
        Loading code view...
      </div>
    ),
  }
);

/**
 * Mermaid Diagram Block
 */
function MermaidBlock({ code }: { code: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string>('');
  const [isRendering, setIsRendering] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showSource, setShowSource] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const id = React.useMemo(() => `mermaid-${crypto.randomUUID()}`, []);

  useEffect(() => {
    let cancelled = false;
    const renderDiagram = async () => {
      if (!ref.current || !code) return;
      setIsRendering(true);

      let cleanCode = code.trim();
      if (cleanCode.startsWith('```mermaid')) cleanCode = cleanCode.replace(/^```mermaid\n?/, '').replace(/\n?```$/, '');
      if (cleanCode.startsWith('```')) cleanCode = cleanCode.replace(/^```\n?/, '').replace(/\n?```$/, '');

      cleanCode = cleanCode.replace(/(\w+)(\[|\(|\{\{|\{|\(\(|\>)([^"'][^\]\)\}]*)([\]\)\}]+\>|\]|\)\)|\)|\}\}|\})/g, (match, nodeId, open, content, close) => {
        const trimmed = content.trim();
        if (!trimmed) return match;
        const escaped = trimmed.replace(/"/g, '#quot;');
        if (/[:+&?|]/.test(escaped) || escaped.includes(' ') || escaped.includes('#quot;')) {
          return `${nodeId}${open}"${escaped}"${close}`;
        }
        return match;
      });

      try {
        const { default: mermaid } = await import('mermaid');
        if (!mermaidInitialized) {
          mermaid.initialize({
            startOnLoad: false,
            theme: 'base',
            themeVariables: {
              primaryColor: '#18181b',
              primaryTextColor: '#f4f4f5',
              primaryBorderColor: '#3f3f46',
              lineColor: '#52525b',
              secondaryColor: '#27272a',
              tertiaryColor: '#09090b',
              mainBkg: '#09090b',
              nodeBorder: '#3f3f46',
              clusterBkg: '#18181b',
              clusterBorder: '#3f3f46',
              defaultLinkColor: '#71717a',
              titleColor: '#ffffff',
              edgeLabelBackground: '#18181b',
              nodeRadius: '6px',
              fontSize: '14px',
              fontFamily: 'sans-serif',
            },
            securityLevel: 'strict',
            fontFamily: 'sans-serif',
            flowchart: {
              htmlLabels: false,
              curve: 'basis',
              padding: 20,
              nodeSpacing: 50,
              rankSpacing: 60,
            },
            suppressErrorRendering: true,
          });
          mermaidInitialized = true;
        }
        const { svg: renderedSvg } = await mermaid.render(id, cleanCode);
        if (!cancelled) {
          setSvg(renderedSvg);
          setError(null);
        }
      } catch (err) {
        console.error('Mermaid render error:', err);
        if (!cancelled) {
          setError('Could not display this diagram. Check the diagram syntax.');
        }
      } finally {
        if (!cancelled) {
          setIsRendering(false);
        }
      }
    };

    renderDiagram();
    return () => {
      cancelled = true;
    };
  }, [code, id]);

  const downloadSvg = () => {
    if (!svg) return;
    const blob = new Blob([svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `mindscape-flowchart-${Date.now()}.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast({ title: 'Downloaded', description: 'Flowchart saved successfully.' });
  };

  if (error) {
    return (
      <div className="p-5 my-6 bg-red-500/10 border border-red-500/20 rounded-2xl space-y-4">
        <div className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-red-500/20 flex items-center justify-center">
            <Code className="h-4 w-4 text-red-400" />
          </div>
          <div className="text-xs font-bold text-red-400 uppercase tracking-widest">Syntax Alert</div>
        </div>
        <div className="text-[11px] text-red-300 font-mono leading-relaxed">{error}</div>
        <button
          onClick={() => setShowSource(!showSource)}
          className="text-[10px] text-zinc-500 hover:text-zinc-300 font-bold uppercase tracking-wider underline underline-offset-4"
        >
          {showSource ? 'Hide Blueprint' : 'Examine Blueprint'}
        </button>
        {showSource && (
          <pre className="p-4 bg-zinc-900 rounded-xl text-[10px] text-zinc-400 overflow-x-auto border border-zinc-800 font-mono">
            {code}
          </pre>
        )}
      </div>
    );
  }

  const containerClasses = isFullscreen
    ? "fixed inset-0 z-[250] bg-zinc-950 flex items-center justify-center overflow-auto"
    : "w-full bg-zinc-950/50 rounded-2xl border border-zinc-800 flex items-center justify-center relative group/container";

  return (
    <div className="my-6 flex flex-col items-center w-full">
      <style jsx global>{`
        /* Clean Flat CSS */
        .mermaid-svg svg {
          max-width: 100% !important;
          height: auto !important;
          display: block;
        }
        .mermaid-svg .nodeLabel {
          line-height: 1.4 !important;
          padding: 8px !important;
        }
      `}</style>
      
      <div className={containerClasses}>
        
        {/* Simple Action Bar */}
        <div className="absolute top-3 right-3 flex items-center gap-2 z-30 opacity-0 group-hover/container:opacity-100 group-focus-within/container:opacity-100 transition-opacity duration-200">
           <button type="button" onClick={() => setShowSource(!showSource)} aria-label="View diagram source" className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" title="View Source"><Code className="w-4 h-4" /></button>
           <button type="button" onClick={downloadSvg} aria-label="Download diagram SVG" className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" title="Download SVG"><Download className="w-4 h-4" /></button>
           <button type="button" onClick={() => setIsFullscreen(!isFullscreen)} aria-label={isFullscreen ? "Exit fullscreen" : "View diagram fullscreen"} className="p-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 text-zinc-300 hover:text-white transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring" title={isFullscreen ? "Close Fullscreen" : "Fullscreen"}>
             {isFullscreen ? <X className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
           </button>
        </div>

        {isRendering && (
          <div className="absolute inset-0 flex items-center justify-center bg-zinc-950/80 z-20">
            <span className="text-sm font-medium text-zinc-400">Rendering...</span>
          </div>
        )}

        <div
          ref={ref}
          className={cn(
            "mermaid-svg w-full overflow-x-auto flex justify-center py-8 px-4",
            isFullscreen ? "h-full items-center p-8" : ""
          )}
          dangerouslySetInnerHTML={{
            __html: svg
              .replace(/<script[\s\S]*?<\/script>/gi, '')
              .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, '')
              .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
              .replace(/(href|xlink:href)\s*=\s*(?:"\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, '$1="#"'),
          }}
        />
      </div>

      <AnimatePresence>
        {showSource && !isFullscreen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="w-full mt-4 overflow-hidden"
          >
            <div className="p-4 bg-zinc-900 rounded-xl border border-zinc-800 font-mono">
              <pre className="text-xs text-zinc-400 overflow-x-auto leading-relaxed scrollbar-thin">
                {code}
              </pre>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Enhanced Code Block with Copy/Run
 */
function CodeBlock({ code, language }: { code: string; language: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    toast({
      title: "Copied!",
      description: "Code copied to clipboard",
    });
    setTimeout(() => setCopied(false), 2000);
  }, [code]);

  const handleRun = useCallback(() => {
    toast({
      title: "Execution Coming Soon",
      description: `${language || 'Code'} runner is being safely sandboxed!`,
    });
  }, [language]);

  if (language === 'mermaid') {
    return <MermaidBlock code={code} />;
  }

  return (
    <div className="block w-full relative my-8 group rounded-3xl overflow-hidden border border-white/10 bg-zinc-950 shadow-2xl not-prose transition-all duration-500 hover:border-white/20">
      <div className="flex items-center justify-between px-6 py-4 bg-white/[0.02] border-b border-white/5">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-xl bg-white/5 flex items-center justify-center">
            <Code className="w-4 h-4 text-zinc-500 group-hover:text-primary transition-colors" />
          </div>
          <span className="text-xs font-bold tracking-widest text-zinc-400 uppercase">{language || 'text'}</span>
        </div>
        <div className="flex items-center gap-3 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-300">
          <button
            type="button"
            onClick={handleCopy}
            aria-label="Copy code"
            className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-zinc-300 hover:text-white transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            title="Copy code"
          >
            {copied ? <Check className="w-4 h-4 text-emerald-500" /> : <Copy className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={handleRun}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-primary/15 border border-primary/30 text-[10px] font-bold text-violet-300 hover:bg-primary/25 transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            RUN
          </button>
        </div>
      </div>
      <DynamicSyntaxHighlighter code={code.trim()} language={language || 'text'} />
    </div>
  );
}

/**
 * Premium Table Component
 */
function TableBlock({ children, compactOnMobile }: { children: React.ReactNode; compactOnMobile?: boolean }) {
  const tableRef = useRef<HTMLDivElement>(null);

  const handleCopyMarkdown = useCallback(() => {
    const table = tableRef.current?.querySelector('table');
    if (!table) return;

    let markdown = '';
    const rows = Array.from(table.rows);
    rows.forEach((row, rowIndex) => {
      const cells = Array.from(row.cells);
      const cellTexts = cells.map(cell => cell.innerText.trim());
      markdown += `| ${cellTexts.join(' | ')} |\n`;

      if (rowIndex === 0) {
        markdown += `| ${cells.map(() => '---').join(' | ')} |\n`;
      }
    });

    navigator.clipboard.writeText(markdown);
    toast({
      title: "Table Copied!",
      description: "Markdown table copied to clipboard",
    });
  }, []);

  return (
    <div className={cn("group relative my-10 w-fit max-w-full", compactOnMobile && "max-sm:my-4")}>
      <div className="absolute -top-12 right-0 opacity-0 group-hover:opacity-100 transition-all duration-300 translate-y-2 group-hover:translate-y-0">
        <button
          onClick={handleCopyMarkdown}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-zinc-900 border border-white/10 text-[10px] font-bold text-zinc-400 hover:text-white hover:border-white/20 transition-all shadow-2xl shadow-black"
        >
          <Copy className="w-3.5 h-3.5" />
          COPY MARKDOWN
        </button>
      </div>
      <div ref={tableRef} tabIndex={compactOnMobile ? 0 : undefined} role={compactOnMobile ? "region" : undefined} aria-label={compactOnMobile ? "Answer table" : undefined} className={cn("overflow-x-auto rounded-[2rem] border border-white/5 bg-zinc-950 shadow-2xl not-prose p-1", compactOnMobile && "focus-visible:outline-ring max-sm:rounded-xl max-sm:shadow-none max-sm:overscroll-x-contain max-sm:[&_td]:min-w-[9rem] max-sm:[&_td]:px-3 max-sm:[&_th]:px-3 max-sm:[&_td]:py-2.5 max-sm:[&_th]:py-2.5 max-sm:[&_td]:[word-break:normal] max-sm:[&_td]:[overflow-wrap:break-word]")}>
        <table className="w-full border-collapse text-left text-sm font-medium">
          {children}
        </table>
      </div>
    </div>
  );
}

interface MarkdownRendererProps {
  content: string;
  compactOnMobile?: boolean;
  className?: string;
  onEntityClick?: (topic: string) => void;
  onEntityAction?: (action: EntityAction, topic: string) => void;
  onQuizSubmit?: (quiz: any, answers: Record<string, string>) => void;
}

export function MarkdownRenderer({ content, className, onEntityClick, onEntityAction, onQuizSubmit, compactOnMobile }: MarkdownRendererProps) {
  return (
    <div className={cn("markdown-content min-w-0 [&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath, remarkEntityLink, remarkChatMediaLinks]}
        skipHtml
        rehypePlugins={[rehypeKatex]}
        components={{
          // Code Blocks
          code({ node, inline, className, children, ...props }: any) {
            const match = /language-(\w+)/.exec(className || '');
            const language = match ? match[1] : '';

            if (inline) {
              return (
                <code className="px-1.5 py-0.5 bg-zinc-800/80 rounded text-[13px] font-mono text-zinc-200 border border-white/5" {...props}>
                  {children}
                </code>
              );
            }
            if (language === 'recall') {
              try {
                const recallData = JSON.parse(String(children));
                return (
                  <RecallChallenge 
                    {...recallData} 
                    onAccept={() => {
                      const chatInput = document.getElementById('chat-input') as HTMLTextAreaElement;
                      if (chatInput) {
                        chatInput.focus();
                        chatInput.placeholder = "Explain the connection...";
                      }
                    }} 
                  />
                );
              } catch (e) {
                console.error('Failed to parse recall challenge:', e);
              }
            }

            if (language === 'quiz' || (language === 'json' && String(children).includes('"type": "quiz"'))) {
              try {
                const quizData = JSON.parse(String(children));
                if (quizData.type === 'quiz') {
                  return (
                    <div className="my-8 not-prose">
                      <QuizCard
                        quiz={quizData}
                        onSubmit={(answers: Record<string, string>) => onQuizSubmit?.(quizData, answers)}
                      />
                    </div>
                  );
                }
              } catch (e) {
                console.error('Failed to parse inline quiz:', e);
              }
            }

            return <CodeBlock code={String(children)} language={language} />;
          },
          // @ts-ignore - custom node from remarkEntityLink
          entityLink: ({ topic, children }: any) => {
            return (
              <EntityActionMenu
                topic={topic}
                onAction={(action, t) => {
                  if (action === 'explore') {
                    onEntityClick?.(t);
                  }
                  onEntityAction?.(action, t);
                }}
              >
                {children}
              </EntityActionMenu>
            );
          },
          // Tables
          table: ({ children }) => <TableBlock compactOnMobile={compactOnMobile}>{children}</TableBlock>,
          thead: ({ children }) => <thead className="bg-white/[0.03] border-b border-white/5">{children}</thead>,
          th: ({ children }) => <th className="px-6 py-4 font-bold uppercase tracking-tight text-zinc-400 text-[11px] whitespace-nowrap">{children}</th>,
          td: ({ children }) => <td className="px-6 py-4 text-zinc-300 border-b border-white/[0.02] leading-relaxed align-top min-w-[120px] break-words">{children}</td>,
          tr: ({ children }) => <tr className="hover:bg-white/[0.01] transition-colors">{children}</tr>,

          // External references are links, not media players.
          a({ href, children }) {
            const link = getChatLinkHref(href);
            if (!link) return <>{children}</>;
            return (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="text-zinc-300 underline underline-offset-4 decoration-dotted decoration-zinc-500 hover:text-accent hover:decoration-accent inline break-all transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded"
              >
                {children}
                <ExternalLink className="inline-block w-3 h-3 opacity-50 ml-1 align-middle" aria-hidden="true" />
              </a>
            );
          },

          // Typography
          h1: ({ children }) => (
            <h1 className="text-xl font-bold mt-10 mb-6 text-white flex items-center gap-3">
              <span className="w-1 h-6 bg-primary rounded-full" />
              {children}
            </h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-lg font-bold mt-8 mb-4 text-zinc-100 flex items-center gap-2">
              <span className="w-1 h-4 bg-primary/40 rounded-full" />
              {children}
            </h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-base font-bold mt-6 mb-3 text-zinc-200">
              {children}
            </h3>
          ),
          p: ({ children }) => (
            <p className="mb-5 leading-[1.8] text-zinc-300 selection:bg-primary/30 last:mb-0">
              {children}
            </p>
          ),
          ul: ({ children }) => (
            <ul className="list-none pl-2 mb-6 space-y-3">
              {React.Children.map(children, (child: any) => {
                if (!child) return null;
                // Safely extract children from the li element
                const content = React.isValidElement(child) ? (child.props as any)?.children : child;
                // If it's just whitespace, skip it
                if (typeof content === 'string' && !content.trim()) return null;
                
                return (
                  <li className="flex items-start gap-3 group">
                    <span className="mt-2.5 w-1.5 h-1.5 rounded-full bg-primary/40 group-hover:bg-primary transition-colors shrink-0" />
                    <span className="text-zinc-300 group-hover:text-white transition-colors leading-relaxed">
                      {content}
                    </span>
                  </li>
                );
              })}
            </ul>
          ),
          ol: ({ children }) => (
            <ol className="list-none pl-2 mb-6 space-y-4">
              {React.Children.map(children, (child: any, i) => {
                if (!child) return null;
                // Safely extract children from the li element
                const content = React.isValidElement(child) ? (child.props as any)?.children : child;
                // If it's just whitespace, skip it
                if (typeof content === 'string' && !content.trim()) return null;

                return (
                  <li className="flex items-start gap-4 group">
                    <span className="mt-1 flex items-center justify-center w-5 h-5 rounded-md bg-white/5 border border-white/10 text-[10px] font-bold text-zinc-400 group-hover:text-accent group-hover:border-accent/30 transition-all shrink-0">
                      {i + 1}
                    </span>
                    <span className="text-zinc-300 group-hover:text-white transition-colors leading-relaxed">
                      {content}
                    </span>
                  </li>
                );
              })}
            </ol>
          ),
          blockquote: ({ children }) => (
            <blockquote className="relative border-l border-primary/30 bg-white/[0.02] px-8 py-6 my-8 rounded-r-2xl italic text-zinc-300 font-medium overflow-hidden group">
              <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-r from-primary/5 to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
              <Quote className="absolute top-4 right-6 w-6 h-6 text-zinc-700/60" />
              <div className="relative z-10">{children}</div>
            </blockquote>
          ),
          hr: () => <hr className="my-10 border-white/5" />,
        }}
      >
        {normalizeChatMath(content)}
      </ReactMarkdown>
    </div>
  );
}
