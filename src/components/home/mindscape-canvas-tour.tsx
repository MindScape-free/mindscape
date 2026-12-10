'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, CircleCheck, Compass } from 'lucide-react';
import { PracticeQuestionsDialog } from '@/components/practice-questions-dialog';
import type { PracticeScope } from '@/lib/practice-scope';
import { MapStructureStats } from '@/components/mind-map/topic-header';
import { MindMapAccordion } from '@/components/mind-map/mind-map-accordion';
import { MindMapTreeView } from '@/components/mind-map/mind-map-tree-view';
import { ExplanationDialog } from '@/components/mind-map/explanation-dialog';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { MINDSCAPE_TOUR_MAP, MINDSCAPE_TOUR_QUIZ } from '@/lib/mindscape-tour';
import { getAllAccordionExpansionIds, getAllTreeCollapsibleIds, getInitialTreeCollapsed, isAccordionAllExpanded, isTreeAllExpanded } from '@/lib/mind-map-expansion';
import { MindMapToolbar } from '@/components/mind-map/mind-map-toolbar';
import { NestedMapsDialog } from '@/components/nested-maps-dialog';
import { resolveNestedMaps } from '@/lib/nested-maps-group';
import { ImageGalleryDialog } from '@/components/image-gallery-dialog';
import type { ExplanationMode, GeneratedImage, SubCategory } from '@/types/mind-map';

type TourDialog = { title: string; description: string; demo?: string; action?: 'map' | 'quiz' } | 'quiz' | null;
const MAP = MINDSCAPE_TOUR_MAP;
const TOUR_MAIN = { ...MAP, id: 'tour-main-map' };
const TOUR_FAMILY = resolveNestedMaps({
  current: TOUR_MAIN, stack: [], local: [
    { id: 'tour-source-map', parentMapId: TOUR_MAIN.id, parentName: TOUR_MAIN.topic, topic: 'Choosing a source', icon: 'file-text', depth: 1, subCategories: [], createdAt: 0 },
    { id: 'tour-review-map', parentMapId: TOUR_MAIN.id, parentName: TOUR_MAIN.topic, topic: 'Reviewing a concept', icon: 'book-open', depth: 1, subCategories: [], createdAt: 0 },
    { id: 'tour-source-notes-map', parentMapId: 'tour-source-map', parentName: 'Choosing a source', topic: 'Working with notes', icon: 'notebook-text', depth: 2, subCategories: [], createdAt: 0 },
  ],
});

export function MindScapeCanvasTour({ initialGalleryOpen = false }: { initialGalleryOpen?: boolean } = {}) {
  const [view, setView] = useState<'explore' | 'map'>('explore');
  const toolbarSection = useRef<HTMLElement>(null);
  useEffect(() => {
    if (view === 'map') toolbarSection.current?.scrollIntoView?.({ block: 'start' });
  }, [view]);
  const [openBranches, setOpenBranches] = useState<string[]>(['create']);
  const [openGroups, setOpenGroups] = useState<string[]>(['home-modes']);
  const [detail, setDetail] = useState<TourDialog>(null);
  const [qaPreview, setQAPreview] = useState<PracticeScope | null>(null);
  const [explanation, setExplanation] = useState<{ node: SubCategory; mode: ExplanationMode; trigger?: HTMLElement | null } | null>(null);
  const [answer, setAnswer] = useState<number | null>(null);
  const [sourceAware, setSourceAware] = useState(false);
  const [toolbarNote, setToolbarNote] = useState('Try View details on a concept card and pick an explanation level, or switch to Branch View.');
  const [treeCollapsed, setTreeCollapsed] = useState(() => getInitialTreeCollapsed(MAP));
  const [nestedOpen, setNestedOpen] = useState(false);
  const [galleryOpen, setGalleryOpen] = useState(initialGalleryOpen);
  const [galleryImages, setGalleryImages] = useState<GeneratedImage[]>([
    { id: 'tour-illustration', name: 'From idea to map', url: '/mindscape-tour-illustration.svg', description: 'A prebuilt illustration of an idea becoming a map.', status: 'completed',
      settings: { initialPrompt: 'An idea becoming a map', enhancedPrompt: 'A lightbulb connected to three topic cards', model: 'Prebuilt example', aspectRatio: '16:9', style: 'Illustration' } },
  ]);

  const allExpanded = view === 'map' ? isTreeAllExpanded(MAP, treeCollapsed) : isAccordionAllExpanded(MAP.subTopics, openBranches, openGroups);
  const toggleExpansion = () => {
    if (view === 'map') {
      setTreeCollapsed(allExpanded ? new Set(getAllTreeCollapsibleIds(MAP)) : new Set());
    } else {
      const { subTopicIds, categoryIds } = getAllAccordionExpansionIds(MAP.subTopics);
      setOpenBranches(allExpanded ? [] : subTopicIds);
      setOpenGroups(allExpanded ? [] : categoryIds);
    }
    setToolbarNote(allExpanded ? 'All branches are collapsed.' : 'All branches are open.');
  };

  const showTool = (title: string, description: string, demo?: string) => setDetail({ title, description, demo });
  const previewChat = (prompt: string) => showTool('Canvas chat', 'On your own map, this sends a question to Canvas chat. This tour shows the prompt without sending it to AI.', prompt);
  const previewImage = (topic: string) => showTool('Generate image: ' + topic, 'Image Studio creates an illustration for a concept on your own map. No image is generated in this tour.', 'To see a prebuilt image, open Image Gallery.');
  const previewPractice = (scope: PracticeScope) => setQAPreview(scope);
  const switchView = (next: 'explore' | 'map') => {
    setView(next);
    setToolbarNote(next === 'map'
      ? 'Branch View: select a card to fit the map beside its notes. Pan the map, use Fit map to reset, or download the visible branches.'
      : 'Explore View: open a branch and category, then use the concept card’s action row.');
  };
  const openNode = (node: SubCategory, mode?: ExplanationMode, trigger?: HTMLElement | null) => {
    if (mode) setExplanation({ node, mode, trigger });
    else setDetail({
      title: node.name, description: node.description,
      action: node.id === 'map-view' ? 'map' : node.id === 'quizzes' ? 'quiz' : undefined,
    });
  };
  const startQuiz = () => {
    setAnswer(null);
    setDetail('quiz');
  };

  const previewTopicQuiz = (topic: string) => setDetail({
    title: 'Quiz: ' + topic,
    description: 'On your own maps, this opens a quiz for the selected topic. The tour offers a prewritten example instead.',
    action: 'quiz',
  });

  return (
    <div className="mx-auto w-full max-w-6xl px-3 pb-12 pt-5 sm:px-6 sm:pt-7">
      <Link href="/" className="mb-2 inline-flex min-h-10 items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Back to Home
      </Link>
      <header className="relative mb-6 overflow-hidden rounded-3xl border border-violet-500/25 bg-card px-5 py-6 sm:px-9 sm:py-8 lg:px-11">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(139,92,246,0.19),transparent_65%)]" />
        <div className="relative grid items-center gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,0.65fr)]">
          <div>
            <p className="inline-flex items-center gap-2 rounded-full border border-violet-500/30 bg-violet-500/10 px-3 py-1 text-xs font-semibold tracking-wide text-violet-700 dark:text-violet-200">
              <Compass className="h-3.5 w-3.5" aria-hidden="true" /> Interactive Canvas tour
            </p>
            <h1 className="mt-3 text-4xl font-bold tracking-tight text-foreground sm:text-6xl">MindScape</h1>
            <p className="mt-3 max-w-lg text-base leading-relaxed text-muted-foreground sm:text-lg">
              See how MindScape turns topics, files, and links into maps you can explore, study, and share.
            </p>
            <p className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
              <CircleCheck className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-300" aria-hidden="true" />
              Open a topic below to explore this sample map. No sign-in needed for the tour.
            </p>
          </div>
          <MapStructureStats subTopics={MAP.subTopics}
            subMaps={{ count: TOUR_FAMILY.entries.filter(map => map.parentMapId === TOUR_MAIN.id).length, open: () => setNestedOpen(true) }}
            images={{ count: galleryImages.filter(image => image.status === "completed").length, open: () => setGalleryOpen(true) }} />
        </div>
      </header>

      <section ref={toolbarSection} aria-labelledby="sample-toolbar-title" className="mb-5 scroll-mt-24">
        <h2 id="sample-toolbar-title" className="text-lg font-semibold tracking-tight">Try the Canvas toolbar</h2>
        <p className="mb-3 mt-1 text-sm text-muted-foreground">These are the same controls you’ll see on your own maps. Try them here without calling AI or changing your account. Downloads use this sample map.</p>
        <MindMapToolbar
          presentation="tour"
          isAllExpanded={allExpanded}
          onToggleExpandAll={toggleExpansion}
          isCopied={false}
          onCopyPath={() => showTool('Share Link', 'On a supported saved map, Share Link copies a link anyone with the link can open. It does not publish the map in Community.', 'Example: your shared map has a view-only link. No link was copied in this tour.')}
          isSaved
          hasUnsavedChanges
          onSave={() => showTool('Save Map', 'When signed in, Save Map keeps your map and changes in Library.', 'Example Library entry: MindScape · Private. This sample is not added to your Library.')}
          onOpenAiContent={() => showTool('Data View', 'Data View shows the information behind the map.', JSON.stringify({ topic: MAP.topic, branches: MAP.subTopics.map(branch => branch.name) }, null, 2))}
          onOpenNestedMaps={() => setNestedOpen(true)}
          onOpenGallery={() => setGalleryOpen(true)}
          imagesCount={galleryImages.length}
          onDuplicate={() => showTool('Make a copy', 'Make a copy saves a separate map you can edit without changing the original.', 'Example: MindScape → MindScape (Copy). No copy is created in this tour.')}
          isDuplicating={false}
          canRegenerate
          onRegenerate={() => showTool('Regenerate mind map', 'Regenerate asks your provider to rebuild a map for the same topic. A new result can organize it differently.', 'Example: “Create, Explore, Study” could become “Getting started, Using Canvas, Reviewing ideas.” The tour leaves your sample unchanged.')}
          isRegenerating={false}
          nestedExpansionsCount={TOUR_FAMILY.entries.length}
          viewMode={view === 'explore' ? 'accordion' : 'map'}
          onViewModeChange={value => switchView(value === 'map' ? 'map' : 'explore')}
          onPublish={() => showTool('Publish to Community', 'Publishing makes a saved map discoverable in Community, unlike sharing a link privately.', 'Example listing: MindScape · Public in Community. This tour does not publish it.')}
          isPublishing={false}
          isPublic={false}
          onStartGlobalQuiz={startQuiz}
          onOpenSummary={() => showTool('Sample summary', 'This is an example of the recap you can open with Map Summary on your own map.', MAP.summary)}
          hasSourceFile
          useFileAware={sourceAware}
          onToggleFileAware={() => {
            setSourceAware(!sourceAware);
            showTool('Source awareness', 'On maps made from a file, this switch controls whether Canvas uses that file as context.', sourceAware ? 'Sample: file context is now off. No AI ran.' : 'Sample: file context is now on. No AI ran.');
          }}
          onViewSource={() => showTool('Source', 'Source opens the file this map was created from when one is available.', 'Sample source: MindScape notes\nTopics, files and links can be turned into a map. Use Canvas to read the details and connect ideas.')}
          pinnedMessagesCount={1}
          onOpenPinnedMessages={() => showTool('Pinned Messages', 'Pin a useful message in Canvas chat to keep it within reach on that map.', 'Sample pinned note: Compare Topics is for two sides; Combine Sources is for several materials.')}
          hasNoSchedules
        />
        <p role="status" className="mt-2 min-h-5 text-sm text-muted-foreground">{toolbarNote}</p>
      </section>

      {view === 'explore' ? (
        <MindMapAccordion
          mindMap={MAP}
          openSubTopics={openBranches}
          setOpenSubTopics={setOpenBranches}
          openCategories={openGroups}
          setOpenCategories={setOpenGroups}
          onSubCategoryClick={openNode}
          onGenerateNewMap={(topic) => showTool('Sub-map: ' + topic, 'On your own generated maps, the sub-map action makes a separate map for this idea. This tour does not run live generation.')}
          onGenerateImage={node => previewImage(node.name)}
          onExplainInChat={previewChat}
          onStartQuiz={previewTopicQuiz}
          onPracticeClick={previewPractice}
          generatingNode={null}
          nestedExpansions={[]}
        />
      ) : (
        <section aria-label="MindScape Branch View">
          <div className="relative h-[64dvh] min-h-[420px]">
            <MindMapTreeView
              data={MAP}
              collapsedNodes={treeCollapsed}
              onCollapsedNodesChange={setTreeCollapsed}
              onNodeClick={openNode}
              onStartQuiz={previewTopicQuiz}
              onPracticeClick={previewPractice}
              onExplainInChat={previewChat}
              onGenerateImage={previewImage}
            />
          </div>
        </section>
      )}

      <nav aria-label="What to do next" className="mt-4 flex flex-wrap items-center gap-3">
        <Link href="/" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground">
          Create your own map <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
        <Link href="/library" className="inline-flex min-h-10 items-center px-2 text-sm underline">Library</Link>
        <Link href="/community" className="inline-flex min-h-10 items-center px-2 text-sm underline">Community</Link>
        <Link href="/faq" className="inline-flex min-h-10 items-center px-2 text-sm underline">FAQ</Link>
      </nav>

      <NestedMapsDialog
        isOpen={nestedOpen}
        onClose={() => setNestedOpen(false)}
        group={TOUR_FAMILY}
        onExplainInChat={previewChat}
        onOpenMap={(_, id) => {
          const entry = TOUR_FAMILY.entries.find(item => item.id === id);
          if (entry) showTool(entry.topic, 'On your own map, Canvas names the sub-map while it opens, then confirms the new level. This tour previews the action without loading or generating a map.');
        }}
      />

      <ImageGalleryDialog
        isOpen={galleryOpen}
        showChangelogReturn={initialGalleryOpen}
        onClose={() => setGalleryOpen(false)}
        images={galleryImages}
        onDownload={url => {
          const link = document.createElement('a');
          link.href = url;
          link.download = 'mindscape-tour-illustration.svg';
          link.click();
        }}
        onDelete={id => setGalleryImages(images => images.filter(image => image.id !== id))}
        onRegenerate={() => {
          setGalleryOpen(false);
          showTool('Regenerate image', 'On your own map, Regenerate opens Image Studio so you can adjust the prompt and make another image.', 'This gallery contains a prebuilt illustration. The tour does not run image generation.');
        }}
      />

      {explanation && <ExplanationDialog
        isOpen
        title={explanation.node.name}
        onClose={() => setExplanation(null)}
        returnFocus={explanation.trigger}
        content={[`${explanation.mode} explanation preview. This tour uses a sample and does not run AI.`, explanation.node.description]}
        isLoading={false}
        onExplainInChat={prompt => { setExplanation(null); previewChat(prompt); }}
        explanationMode={explanation.mode}
        onExplanationModeChange={mode => setExplanation(prev => prev ? { ...prev, mode } : null)}
        enrichment={null}
        isEnrichmentLoading={false}
        confidenceRating={null}
        quizAnswer={null}
        onQuizAnswer={() => {}}
      />}

      {qaPreview && <PracticeQuestionsDialog
        isOpen
        topic={qaPreview.topic}
        level={qaPreview.level}
        questions={['Can you explain ' + qaPreview.topic + ' and give one example?']}
        isLoading={false}
        onClose={() => setQAPreview(null)}
        onQuestionClick={(question) => {
          setQAPreview(null);
          previewChat(question);
        }}
      />}

      <Dialog open={detail !== null} onOpenChange={(open) => !open && setDetail(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{detail === 'quiz' ? 'MindScape quick check' : detail?.title}</DialogTitle>
            <DialogDescription>{detail === 'quiz' ? MINDSCAPE_TOUR_QUIZ.question : detail?.description}</DialogDescription>
          </DialogHeader>
          {detail && detail !== 'quiz' && detail.demo && (
            <pre className="max-h-60 whitespace-pre-wrap break-words overflow-auto rounded-xl border border-border bg-muted/40 p-3 text-sm leading-relaxed">{detail.demo}</pre>
          )}
          {detail && detail !== 'quiz' && detail.action === 'map' && (
            <Button type="button" onClick={() => { setDetail(null); switchView('map'); }}>Open interactive map</Button>
          )}
          {detail && detail !== 'quiz' && detail.action === 'quiz' && (
            <Button type="button" onClick={startQuiz}>Start quick check</Button>
          )}
          {detail === 'quiz' && (
            <div className="grid gap-2">
              {MINDSCAPE_TOUR_QUIZ.options.map((option, i) => (
                <Button key={option} type="button" variant={answer === i ? 'secondary' : 'outline'} aria-pressed={answer === i} onClick={() => setAnswer(i)}>
                  {option}
                </Button>
              ))}
              {answer !== null && (
                <p role="status" className="text-sm leading-relaxed text-muted-foreground">
                  {answer === MINDSCAPE_TOUR_QUIZ.correctIndex ? 'Correct. ' : 'Not quite. '}
                  {MINDSCAPE_TOUR_QUIZ.explanation}
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
