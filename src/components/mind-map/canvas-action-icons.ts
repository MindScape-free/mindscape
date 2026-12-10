import {
    Archive, BookmarkPlus, ClipboardList, FolderOpen, GitCompareArrows, Info, Swords, Timer, BookMarked, BookOpenText, CopyPlus, Database, MessageCircleQuestionMark, FileSearch,
    FolderTree, GitFork, GitPullRequestCreate, ImagePlus, Images, Link2, ListChecks, ListCollapse,
    ListMinus, MessageCircle, MessageSquarePlus, Network, NotebookText, RotateCcw, SquarePen, Telescope, UploadCloud, Zap,
} from 'lucide-react';

// Reuse the same symbol for the same action, not merely for the same kind of content.
export const CanvasActionIcon = {
    Explore: ListCollapse,
    Branch: GitFork,
    Quiz: ListChecks,
    Practice: MessageCircleQuestionMark,
    MapSummary: NotebookText,
    SourceContext: FileSearch,
    DataView: Database,
    NestedMaps: FolderTree,
    SubMap: GitPullRequestCreate,
    OpenSubMap: FolderOpen,
    ViewDetails: Info,
    CompareDebate: Swords,
    TimelineMap: Timer,
    SaveComparison: BookmarkPlus,
    ComparisonHistory: Archive,
    SwapTopics: GitCompareArrows,
    CopyInsights: ClipboardList,
    CreateMap: Network,
    Gallery: Images,
    GenerateImage: ImagePlus,
    ShareLink: Link2,
    CopyMap: CopyPlus,
    Publish: UploadCloud,
    RegenerateMap: RotateCcw,
    EditNode: SquarePen,
    AskInChat: MessageCircle,
    Explain: BookOpenText,
    Summarize: ListMinus,
    DeepDive: Telescope,
    QuickExplain: Zap,
    NewChat: MessageSquarePlus,
    InterestingFacts: BookMarked,
} as const;

// Titles are shared with icons so each action keeps its identity across surfaces.
export const CanvasActionLabel = {
    EditNode: 'Edit node', Quiz: 'Quiz', Practice: 'Q&A', MapSummary: 'Map Summary',
    GenerateImage: 'Generate image', SubMap: 'Generate sub-map', OpenSubMap: 'Open sub-map',
    CompareDebate: 'Start Debate', TimelineMap: 'Generate Timeline Map',
    ComparisonHistory: 'Comparison History', SaveComparison: 'Save comparison to history',
    SwapTopics: 'Swap Topics', CopyInsights: 'Copy comparison insights',
    ViewDetails: 'View details', AskInChat: 'Ask in Chat', Explain: 'Explain', ExplainInChat: 'Explain in Chat',
    Summarize: 'Summarize', DeepDive: 'Deep Dive', QuickExplain: 'Quick Explain', CreateMap: 'Create Mind Map',
} as const;

export function buildExplainPrompt(subject: string): string {
    return 'Explain ' + subject + ' in plain language. Define the key idea, show how it works, and give one simple example.';
}

export function buildDeepDivePrompt(subject: string): string {
    return 'Give me a detailed deep dive into ' + subject + '. Explain how and why it works, use concrete examples, and, when a map is available, connect it to related ideas in the map.';
}
