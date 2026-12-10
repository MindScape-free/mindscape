
import { Sparkles, Zap, Palette, Layout, Network, Image as ImageIcon, FastForward, Shield, Brain, RefreshCw, Trash2, Eye, FileText, MessageSquare, Video, Layers, Globe, Folders, SlidersHorizontal, BarChart2, Wrench, MousePointerClick, Gem, PanelRight, BookOpen, Star } from 'lucide-react';

export interface ChangelogHighlight {
    icon: any;
    color: string;
    title: string;
    description: string;
}

export interface ChangelogVersion {
    version: string;
    slug: string;
    date: string;
    title: string;
    description?: string;
    summary: string;
    coverImage: string;
    tags: string[];
    impact: 'major' | 'minor' | 'patch';
    highlights: ChangelogHighlight[];
    content: string[];
}

const PREVIOUS_RELEASES: ChangelogVersion[] = [
    {
        version: '1.7.0',
        slug: 'admin-suite-faq-quick-start',
        date: 'July 5, 2026',
        title: 'Admin Suite, FAQ System & Quick Start Categories',
        summary: 'A massive platform expansion introducing a comprehensive Admin Dashboard, a new FAQ system, leaf node card synthesis, and a revamped Quick Start category browser.',
        coverImage: '/changelog/homepage-hero.png',
        tags: ['Admin', 'FAQ', 'UI/UX', 'Mind Maps'],
        impact: 'major',
        highlights: [
            {
                icon: Shield,
                color: 'text-rose-400 bg-rose-500/10',
                title: 'Comprehensive Admin Dashboard',
                description: 'A powerful new admin suite with unified analytics tracking and robust user profile management capabilities.',
            },
            {
                icon: MessageSquare,
                color: 'text-blue-400 bg-blue-500/10',
                title: 'FAQ System & Community',
                description: 'A fully integrated FAQ system and new community interaction actions to foster collaboration and support.',
            },
            {
                icon: Network,
                color: 'text-emerald-400 bg-emerald-500/10',
                title: 'Leaf Node Synthesis & Chat',
                description: 'Mind map leaf nodes now support deep expansion, contextual chat, and multi-node synthesis right from the card.',
            },
            {
                icon: Layout,
                color: 'text-violet-400 bg-violet-500/10',
                title: 'Quick Start Categories',
                description: 'The Quick Start grid now features horizontally scrollable category chips, dynamic scroll indicators, and a View More option.',
            },
        ],
        content: [
            "v1.7.0 is a massive platform expansion that bridges the gap between administrators, the community, and individual learners. This release introduces entirely new systems for platform management while simultaneously refining the core mind mapping experience.",
            "## Comprehensive Admin Dashboard",
            "We have launched a full-scale administrative suite designed to give platform managers deep insights. The new **Admin Dashboard** provides unified analytics tracking, real-time public usage statistics, and comprehensive user profile management tools. Backfill utilities and sync services ensure data consistency across the platform.",
            "## FAQ System & Community Interactions",
            "To better support our growing user base, we've implemented a robust **FAQ System**. Alongside this, new community interaction actions allow users to engage more deeply with shared content, fostering a collaborative learning environment.",
            "## Advanced Leaf Node Cards",
            "Mind map exploration has leveled up. Leaf node cards now feature built-in **expansion, chat, and synthesis functionality**. We also refined the UI layout, keeping action buttons neatly aligned in a single row without awkward wrapping, making deep exploration both powerful and visually pleasing.",
            "## Quick Start Category Filtering",
            "Finding your next learning topic is easier than ever. The **Quick Start Grid** now features a sleek, horizontally scrollable row of category chips (like Science, History, and Business). Dynamic gradient scroll indicators provide intuitive feedback, and a new **View More Topics** button lets you expand the grid infinitely without cluttering the page.",
            "## Source Selection & UI Polish",
            "We introduced new animated public usage statistic components and revamped the source type selection cards. Additionally, we implemented crucial UI fixes, including professional Markdown table formatting (no more mid-word line breaks in chat logs!) and resolved critical Vercel build TDZ (Temporal Dead Zone) errors to ensure rock-solid stability.",
        ],
    },
    {
        version: '1.6.7',
        slug: 'explanation-dialog-chat-rework',
        date: 'July 14, 2025',
        title: 'Explanation Dialog 2.0 & Chat Card Rework',
        summary: 'A complete visual overhaul of the Explanation Dialog with collapsible accordion sections, Orbitron typography, a redesigned Learning Path, and a new glassmorphism user message card in the chat panel.',
        coverImage: '/changelog/homepage-hero.png',
        tags: ['UI/UX', 'Chat', 'Explanation', 'Typography'],
        impact: 'minor',
        highlights: [
            {
                icon: BookOpen,
                color: 'text-violet-400 bg-violet-500/10',
                title: 'Collapsible Accordion Sections',
                description: 'All enrichment sections are now collapsible with accordion behavior. Opening one auto-closes the rest. Explanation cards and Confidence Rating stay always visible.',
            },
            {
                icon: Star,
                color: 'text-amber-400 bg-amber-500/10',
                title: 'Learning Path Redesign',
                description: 'Previous, Current, and Next cards in a clean single-row layout with Orbitron labels. Clicking sends a context-aware AI prompt tied to the learning journey.',
            },
            {
                icon: Palette,
                color: 'text-pink-400 bg-pink-500/10',
                title: 'Orbitron Typography System',
                description: 'Section headers use bold Orbitron uppercase with brighter white text. Content text is standardized to match the leaf node card style across all dialog sections.',
            },
            {
                icon: PanelRight,
                color: 'text-blue-400 bg-blue-500/10',
                title: 'Glassmorphism User Chat Card',
                description: 'User messages are now frosted glass cards with a You Orbitron label, replacing the solid primary-color bubble. Pin button removed from user cards.',
            },
        ],
        content: [
            "v1.6.7 is a focused UI quality release that brings the Explanation Dialog and Chat Panel up to the same visual standard as the rest of the platform.",
            "## Explanation Dialog Typography",
            "Every section in the Explanation Dialog now follows a consistent typography system. Section headers use font-orbitron font-bold uppercase with brighter white text. Content text across all sections is standardized to text-sm text-zinc-400 leading-relaxed, matching the leaf node card description style for visual harmony.",
            "## Collapsible Sections with Accordion Behavior",
            "All six enrichment sections — Learning Path, Related, Applications, Timeline, Myths, and Quiz — are now collapsible and default to closed so the dialog opens clean and focused. Opening one section automatically closes all others. The Explanation cards and Confidence Rating remain always visible and unaffected.",
            "## Learning Path Card Redesign",
            "The Learning Path section was reworked into a professional three-card single-row design. Each card (Previous, Current, Next) takes equal width with a stacked Orbitron label and text layout. Clicking Previous or Next sends a contextual AI prompt — for example, Before learning X, you should understand Y. Can you explain Y and how it connects to X? — instead of a generic explain request.",
            "## Chat Panel User Message Card",
            "User messages in the chat panel have been redesigned from a solid primary-color pill into a glassmorphism card with a subtle border and a small Orbitron You label at the top. The user avatar is now a clean rounded icon box. The pin button is only shown on AI messages — user cards no longer have it.",
        ],
    },
    {
        version: '1.6.6',
        slug: 'feedback-profile-pollination-sync',
        date: 'April 8, 2026',
        title: 'Feedback, Profile Rework & Pollination Sync',
        summary: 'A massive intelligence and UX update introducing a new Feedback system, a completely rebuilt Profile Dashboard, and automated AI model synchronization via Pollination.',
        coverImage: '/changelog/homepage-hero.png',
        tags: ['Feedback', 'Profile', 'AI', 'Sync'],
        impact: 'major',
        highlights: [
            {
                icon: MessageSquare,
                color: 'text-violet-400 bg-violet-500/10',
                title: 'New Feedback Feature',
                description: 'Share your thoughts directly from the navbar with our new context-aware feedback system supporting bugs, suggestions, and feature requests.',
            },
            {
                icon: Layout,
                color: 'text-blue-400 bg-blue-500/10',
                title: 'Profile Dashboard Rework',
                description: 'A premium glassmorphic overhaul of your profile with real-time health scores, engagement metrics, and an 84-day visual activity heatmap.',
            },
            {
                icon: RefreshCw,
                color: 'text-emerald-400 bg-emerald-500/10',
                title: 'AI Model Auto-Sync',
                description: 'Pollination.ai integration now automatically syncs your preferred models and API keys across the platform with zero manual configuration.',
            },
        ],
        content: [
            "v1.6.6 is a significant platform update focusing on closing the loop between users and developers while surfacing deeper personal analytics.",
            "## New Feedback Loop",
            "We've added a dedicated **Feedback** portal accessible from the navbar. You can now submit bugs, suggestions, and feature requests directly to the development team. Each submission is tracked in real-time, allowing us to prioritize what matters most to you.",
            "## Reimagined Profile Dashboard",
            "Your profile is now a high-fidelity command center. We've introduced a **User Health Score** and **Engagement Rate** analytics suite to help you track your learning progress. The new **Activity Heatmap** provides an 84-day birds-eye view of your mind map creation and study habits, all wrapped in a sleek glassmorphic design.",
            "## Pollination AI Auto-Sync",
            "No more manual model setup. Our new **Pollination Auth Handler** automatically synchronizes your API keys and preferred AI models (including the newly added Dirtberry Pro and FLUX.2 Klein 4B). This ensures a consistent generation experience across all your devices and sessions.",
        ],
    },
    {
        version: '1.6.5',
        slug: 'modernization-analytics-reliability',
        date: 'March 29, 2026',
        title: 'Modernization, Analytics & Reliability',
        summary: 'Premium glassmorphic UI, robust JSON repair engine, VIBGYOR analytics, interactive source intelligence, and a refined creation flow.',
        coverImage: '/changelog/homepage-hero.png',
        tags: ['UI/UX', 'AI', 'Analytics', 'Reliability'],
        impact: 'minor',
        highlights: [
            {
                icon: Gem,
                color: 'text-violet-400 bg-violet-500/10',
                title: 'Premium Glassmorphic Dashboard',
                description: 'Re-imagined Library and User Profile with a high-end translucent design system featuring 3xl backdrop blurs and refined border treatments.',
            },
            {
                icon: Wrench,
                color: 'text-blue-400 bg-blue-500/10',
                title: 'Robust JSON Repair Engine',
                description: 'Dual-layered JSON recovery using the jsonrepair library and custom structural step-back logic ensures even the most complex maps render without errors.',
            },
            {
                icon: BarChart2,
                color: 'text-emerald-400 bg-emerald-500/10',
                title: 'VIBGYOR Analytics Standard',
                description: 'Sidebar stats and source badges now use a consistent VIBGYOR color palette. Hover the Source Badge for a detailed multi-source breakdown.',
            },
            {
                icon: MousePointerClick,
                color: 'text-pink-400 bg-pink-500/10',
                title: 'Refined Creation Flow',
                description: 'Suggested topics now offer two clear paths: Background Generation (stay in current view) or Immediate Creation (jump to Canvas).',
            },
        ],
        content: [
            "v1.6.5 is a focused quality release that raises the visual bar, hardens AI reliability, and makes analytics instantly readable.",
            "## Premium Glassmorphic Dashboard",
            "The Library and User Profile pages have been re-imagined with a high-end translucent design system featuring `3xl` backdrop blurs and refined border treatments. The Neural Expansion Sidebar also received a dedicated `ScrollArea` and improved structural hierarchy.",
            "## Robust JSON Repair Engine",
            "A dual-layered JSON recovery system using the `jsonrepair` library and custom structural step-back logic was implemented. This ensures that even the most complex, deep mind maps render correctly without errors. AI generation protocols were also updated to prioritize closing data structures correctly when approaching output limits.",
            "## VIBGYOR Analytics Standard",
            "Sidebar stats (Depth, Architecture, Nodes, Pathways) are now standardized with a consistent VIBGYOR color palette. The Source Badge supports a multi-source breakdown — hovering reveals a detailed tooltip showing exact counts of IMAGES, PDF, WEBSITES, YOUTUBE, and TEXT sources.",
            "## Refined Creation Flow",
            "Suggested topics in the Info sidebar now offer a clear two-path creation choice: **Background Generation** (build your next map while staying in the current view) or **Immediate Creation** (jump directly to the Canvas). Background generation also features real-time success/error alerts and persistent links in the Notification Center.",
            "## Multi-Source Naming",
            "'Documents' has been renamed to **TEXT** across the application for clearer differentiation between source types.",
        ],
    },
    {
        version: '1.6.0',
        slug: 'multi-source-auto-depth',
        date: 'March 20, 2026',
        title: 'Multi-Source Mode & Auto Depth Intelligence',
        summary: 'Merge PDFs, URLs, text, and images into one mind map. AI now auto-selects the ideal depth. New image models, multi-file upload, and a polished source management UI.',
        coverImage: '/changelog/homepage-hero.png',
        tags: ['AI', 'Multi-Source', 'UI/UX', 'Image Models'],
        impact: 'major',
        highlights: [
            {
                icon: Folders,
                color: 'text-violet-400 bg-violet-500/10',
                title: 'Multi-Source Mode',
                description: 'Combine PDFs, URLs, plain text, and images into a single merged mind map. Sources are delimited and fed as unified context to the AI.',
            },
            {
                icon: Sparkles,
                color: 'text-pink-400 bg-pink-500/10',
                title: 'Auto Depth Intelligence',
                description: 'A new "Auto" depth option lets the AI analyze your topic and decide whether Low, Medium, or Deep is the ideal exploration level.',
            },
            {
                icon: ImageIcon,
                color: 'text-amber-400 bg-amber-500/10',
                title: 'Updated Image Model Roster',
                description: 'Dirtberry Pro and FLUX.2 Klein 4B added to the Visual Insight Lab and AI Lab model selectors, matching the current Pollinations free model list.',
            },
            {
                icon: SlidersHorizontal,
                color: 'text-emerald-400 bg-emerald-500/10',
                title: 'Source Management UI',
                description: 'New Sources pill list with a context usage progress bar, percentage label, and a Clear All button. Multi-file upload now supports selecting multiple files at once.',
            },
        ],
        content: [
            "This is the biggest input-layer upgrade MindScape has ever received. You can now feed the AI from multiple sources simultaneously, let it decide how deep to go, and manage everything from a polished source panel.",
            "## Multi-Source Mode",
            "The new **Multi-Source** mode (marked NEW in the mode selector) lets you combine any mix of PDFs, website URLs, plain text, and images into a single generation. Each source is processed and merged into a `--- SOURCE: label (TYPE) ---` delimited string, giving the AI full context from all your materials at once. A 100,000 character (~25K token) budget ceiling is enforced with a live progress bar so you always know how much context you've used.",
            "## Auto Depth Intelligence",
            "Choosing the right depth used to be a manual guess. The new **Auto** option (with a pink Sparkles icon in the depth selector) makes a fast AI call before generation to analyze your topic's complexity. Simple topics like 'Apple fruit' resolve to Quick, moderately complex ones like 'Machine Learning' resolve to Balanced, and vast multi-disciplinary topics like 'Quantum Computing' resolve to Detailed. This works across all generation paths — topic, PDF, text, and website.",
            "## Updated Image Model Roster",
            "The Visual Insight Lab dialog and the AI Lab model selector on the profile page now reflect the current free Pollinations model list. Two models were missing and have been added: **Dirtberry Pro** (api.airforce, 650 imgs/pollen, $0.0015/img) and **FLUX.2 Klein 4B** (100 imgs/pollen, $0.01/img). A stale legacy remap (`flux-pro` → `klein-large`) in the profile page was also corrected to properly remap to `flux`.",
            "## Source Management UI",
            "The SourcePillList component received several quality-of-life improvements. The header now shows `Sources : {count}` for clarity. A **Clear All** button appears as a pill next to the count, styled subtly and turning red on hover. The context usage progress bar now includes a percentage label at the right end, color-matched to the bar's fill state (green → amber → red as you approach the limit).",
            "## Multi-File Upload",
            "The hidden file input in Multi-Source mode now has the `multiple` attribute, allowing you to select several PDFs, images, or text files in a single file picker dialog. Each file is processed and added as a separate source automatically.",
            "## Scroll & Layout Fix",
            "Multi-Source mode previously locked the page scroll, making the source pill list unreachable on smaller screens. The root wrapper now switches between `overflow-hidden` (single/compare) and `overflow-y-auto` (multi) based on the active mode, and the body overflow lock is keyed to the same state.",
        ],
    },
    {
        version: '1.5.5',
        slug: 'library-badge-youtube-fix',
        date: 'March 11, 2026',
        title: 'Library Badge & YouTube Intelligence Fix',
        summary: 'Consistent badge terminology, horizontal source/depth alignment, and fixed depth detection for YouTube mind maps.',
        coverImage: '/changelog/library-badges-refinement.png',
        tags: ['UI/UX', 'YouTube', 'Refinement', 'Library'],
        impact: 'minor',
        highlights: [
            {
                icon: Layers,
                color: 'text-blue-400 bg-blue-500/10',
                title: 'Quick, Balanced, Detailed',
                description: 'Standardized depth terminology across the platform for better clarity on generation intensity.',
            },
            {
                icon: Video,
                color: 'text-red-400 bg-red-500/10',
                title: 'YouTube Data Tracking',
                description: 'Fixed a critical issue where YouTube-sourced mind maps were missing depth information and source badges.',
            },
            {
                icon: Layout,
                color: 'text-purple-400 bg-purple-500/10',
                title: 'Perfect Badge Alignment',
                description: 'Refined Library cards with a grid-based badge system, ensuring uniform horizontal alignment and readability.',
            },
            {
                icon: Globe,
                color: 'text-emerald-400 bg-emerald-500/10',
                title: 'Community Centering',
                description: 'Public mind maps now feature a perfectly centered community badge for a symmetrical and balanced card UI.',
            },
        ],
        content: [
            "This refinement update focuses on visual harmony and data consistency across your mind map library, with a special emphasis on YouTube-sourced intelligence.",
            "## Standardized Terminology",
            "We've moved away from generic 'Low/Medium/Deep' labels. All mind maps now clearly state their complexity level as **Quick**, **Balanced**, or **Detailed**. This change is reflected in both the library cards and the quick-details preview sheet for a unified experience.",
            "## Architectural Badge Alignment",
            "The top of each mind map card has been redesigned with a 3-column grid system. This ensures that the Depth badge (left), Community badge (center), and Source badge (right) are always perfectly aligned horizontally, maintaining a consistent height of 20px even when multiple badges are present.",
            "## YouTube Intelligence Fix",
            "We resolved a data-passing issue in the YouTube AI flow that caused videos to lose their 'Depth' metadata after generation. YouTube sources are now correctly identified and display their corresponding depth intensity and source icons in the library.",
            "## Readability Upgrades",
            "All badges now feature enhanced backdrop blurs (`backdrop-blur-xl`), increased background opacity, and subtle text shadows. This ensures that labels remain razor-sharp and legible even when positioned over vibrant or complex map thumbnails.",
        ],
    },
    {
        version: '1.5.0',
        slug: 'pdf-mastery-ai-image-lab',
        date: 'March 9, 2026',
        title: 'PDF Mastery & AI Image Lab Rework',
        summary: 'Deep PDF data extraction, a completely rebuilt AI Image Lab, and AI chat with real-time web search and document context.',
        coverImage: '/changelog/pdf-ai-lab.png',
        tags: ['AI', 'PDF', 'UI/UX', 'Knowledge'],
        impact: 'major',
        highlights: [
            {
                icon: FileText,
                color: 'text-blue-400 bg-blue-500/10',
                title: 'PDF Deep Extraction',
                description: 'Generate comprehensive mind maps directly from PDF raw data with a new specialized extraction engine.',
            },
            {
                icon: ImageIcon,
                color: 'text-amber-400 bg-amber-500/10',
                title: 'AI Image Lab Rework',
                description: 'A completely redesigned interface for generating and enhancing AI images with improved prompt intelligence.',
            },
            {
                icon: MessageSquare,
                color: 'text-purple-400 bg-purple-500/10',
                title: 'Contextual AI Chat',
                description: 'AI chat now supports real-time web search and integrates PDF context for highly accurate responses.',
            },
            {
                icon: Layout,
                color: 'text-emerald-400 bg-emerald-500/10',
                title: 'UI & Profile Rework',
                description: 'A cleaner profile page and massive performance cleanup, removing redundant legacy modules.',
            },
        ],
        content: [
            "This major update (synchronizing with v.7.x development) represents a massive leap in how MindScape handles deep knowledge and creative workflows.",
            "## PDF Deep Extraction & Mastery",
            "We've implemented a 'Deep Mode' for PDF analysis. Instead of just reading text, the system now performs structured raw data extraction. This allows MindScape to build extremely detailed mind maps from complex documents, maintaining hierarchies and technical context that simple LLM parsing often misses.",
            "## AI Image Lab Overhaul",
            "The Image Lab has been completely rebuilt from the ground up. We've introduced a more intuitive manual and automatic prompting system, better model selection (Respecting your preferred providers), and a sleek gallery-style interface for previewing and regenerating visuals.",
            "## Smarter AI Chat",
            "Your AI assistant is now more capable than ever. It can now reference 'Raw PDF Data' directly in its chat responses. We've also integrated a standard web search feature, allowing the assistant to pull in real-world facts and news to supplement your mind maps and study sessions.",
            "## Platform Consolidation",
            "In this cycle, we've also performed a massive 'spring cleaning' of the codebase. We removed several legacy modules like the Pollen tracker and experimental DOC features, resulting in a significantly faster and more stable platform. The profile page was also redesigned for better accessibility and clarity.",
        ],
    },
    {
        version: '1.4.0',
        slug: 'intelligence-engine-overhaul',
        date: 'February 28, 2026',
        title: 'Intelligence Engine Overhaul',
        summary: 'Major AI reliability improvements — smarter model selection, template echo protection, and real-time thumbnail updates for nested maps.',
        coverImage: '/changelog/canvas-mindmap.png',
        tags: ['AI', 'Reliability', 'UX', 'Performance'],
        impact: 'major',
        highlights: [
            {
                icon: Brain,
                color: 'text-purple-400 bg-purple-500/10',
                title: 'Consistent Model Selection',
                description: 'Your chosen AI model is now respected across all generation modes — single, compare, and sub-maps. No more silent overrides.',
            },
            {
                icon: Shield,
                color: 'text-emerald-400 bg-emerald-500/10',
                title: 'Template Echo Protection',
                description: 'New validation layer detects when AI echoes prompt templates instead of generating real content. Auto-retries with model rotation for guaranteed results.',
            },
            {
                icon: Eye,
                color: 'text-blue-400 bg-blue-500/10',
                title: 'Live Thumbnail Refresh',
                description: 'Nested map thumbnails now update in real-time when generated — no more manual page refresh needed.',
            },
            {
                icon: Trash2,
                color: 'text-red-400 bg-red-500/10',
                title: 'Codebase Cleanup',
                description: 'Removed experimental Warp and Mentor features. Deprecated deepseek-chat model removed with automatic fallback for users with stale preferences.',
            },
        ],
        content: [
            "This release focuses on the invisible but critical infrastructure that powers every mind map you generate. We've rebuilt the model selection pipeline to be more predictable, more reliable, and fully respectful of your preferences.",
            "## Smarter Model Selection",
            "Previously, when you selected a specific AI model in your profile, the system would silently override your choice for certain generation modes like Compare or deep-dive maps. This happened because the internal 'capability' system would discard your model when it decided a different capability (like 'reasoning') was needed.",
            "Now, your model choice is always passed through first. The capability hint is still sent for auto-select fallback, but it never overrides an explicit user selection. This means consistent output quality across single mode, compare mode, and all sub-map generations.",
            "## Template Echo Protection",
            "We discovered a rare but frustrating bug where some AI models would echo back the JSON template from our prompt instead of generating real content. The result was a mind map filled with placeholder text like 'Subtopic Name' and 'Category Name'.",
            "The new template detection system checks every generation against a set of known placeholder markers. If 2+ markers are found, the generation is automatically retried with a different model — up to 3 attempts with automatic model rotation. The system prompt was also enhanced with explicit anti-template instructions.",
            "## Real-Time Thumbnail Updates",
            "The nested maps dialog (Knowledge Navigator) now reflects thumbnail changes instantly. Previously, when you generated a new thumbnail for a sub-map, the card in the navigator would still show the old image until you refreshed the browser. The fix was a priority resolution change — the dialog now reads from the live `thumbnailOverrides` state before falling back to persisted Firestore data.",
            "## Cleanup & Deprecations",
            "The experimental **Warp** (Perspective Warp) and **Mentor Roleplay** features have been fully removed. These were partially wired handlers with no clear product surface. The deprecated `deepseek-chat` model was also removed from the available models list, with a sanitization layer added to gracefully handle users whose saved preferences reference it.",
        ],
    },
    {
        version: '1.3.0',
        slug: 'quantum-navigation-skeletons',
        date: 'February 26, 2026',
        title: 'Quantum Navigation & Skeletons',
        summary: 'Massive performance upgrade for navigation and loading states with instant canvas transitions.',
        coverImage: '/changelog/library-thumbnails.png',
        tags: ['Performance', 'UX', 'Navigation'],
        impact: 'major',
        highlights: [
            {
                icon: FastForward,
                color: 'text-emerald-400 bg-emerald-500/10',
                title: 'Instant Navigation',
                description: 'We removed blocking home page overlays. Click "Generate" and jump straight to the canvas instantly.',
            },
            {
                icon: Network,
                color: 'text-primary bg-primary/10',
                title: 'Mind Map Skeletons',
                description: 'New specialized radial skeletons show a pulsing "building" state for your maps while AI works.',
            },
            {
                icon: Layout,
                color: 'text-blue-400 bg-blue-500/10',
                title: 'Page Recovery',
                description: 'Added high-fidelity skeletons for Community and Profile pages for a flicker-free experience.',
            },
        ],
        content: [
            "This release is all about speed and perceived performance. We've fundamentally changed how navigation works in MindScape to eliminate the feeling of 'waiting'.",
            "## Instant Canvas Navigation",
            "Previously, clicking 'Generate' on the home page would show a full-screen overlay while the AI started working. This blocked all interaction and felt slow. Now, you're immediately routed to the canvas page where a beautiful radial skeleton animation plays while your map generates in the background.",
            "## Skeleton Loading States",
            "Every major page now has purpose-built skeleton states. The mind map canvas shows an animated radial network, the Community page shows card placeholders, and the Profile page shows a structured layout skeleton. These are designed to match the final UI layout, so the transition from loading to loaded feels seamless.",
            "## Technical Details",
            "The navigation change was achieved by moving the generation trigger from the home page to the canvas page's `useEffect`. The canvas now reads URL parameters to determine what to generate, and the generation happens client-side after mount. This eliminates the need for any blocking overlay.",
        ],
    },
    {
        version: '1.2.5',
        slug: 'nested-maps-miller-columns',
        date: 'February 20, 2026',
        title: 'Nested Maps: Miller Columns',
        summary: 'The Knowledge Navigator gets a powerful Miller Columns interface for deep, multi-level exploration.',
        coverImage: '/changelog/nested-maps-miller.png',
        tags: ['Navigation', 'UX', 'Nested Maps'],
        impact: 'minor',
        highlights: [
            {
                icon: Network,
                color: 'text-purple-400 bg-purple-500/10',
                title: 'Miller Columns',
                description: 'The Nested Maps explorer now uses a smooth, multi-column Miller Columns interface for deep navigation.',
            },
            {
                icon: ImageIcon,
                color: 'text-amber-400 bg-amber-500/10',
                title: 'Visual Insight Lab',
                description: 'Generate and enhance high-resolution thumbnails for your nested maps directly from the new Insight Lab.',
            },
        ],
        content: [
            "This release introduces a completely new way to navigate your knowledge graph. The flat list of nested maps has been replaced with an elegant Miller Columns interface — the same pattern used by macOS Finder.",
            "## Miller Columns Navigation",
            "Each level of your mind map hierarchy gets its own scrollable column. Click a node to reveal its children in the next column. This makes it intuitive to explore deep, multi-level structures without losing context of where you are.",
            "## Visual Insight Lab",
            "Every nested map card now has a sparkle button that opens the Visual Insight Lab. Here you can generate high-resolution AI thumbnails for your sub-maps, making the Knowledge Navigator visually rich and easier to scan.",
        ],
    },
    {
        version: '1.2.0',
        slug: 'visual-polish-stability',
        date: 'February 15, 2026',
        title: 'Visual Polish & Stability',
        summary: 'Redesigned toolbar, improved persistence, and squashed circular reference bugs.',
        coverImage: '/changelog/toolbar-polish.png',
        tags: ['Design', 'Stability', 'Persistence'],
        impact: 'minor',
        highlights: [
            {
                icon: Palette,
                color: 'text-pink-400 bg-pink-500/10',
                title: 'Redesigned Toolbar',
                description: 'Fresh look for the MindMap toolbar with distinct colors for Imaging, Challenge, and Summary.',
            },
            {
                icon: Zap,
                color: 'text-amber-400 bg-amber-500/10',
                title: 'Better Persistence',
                description: 'Fixed issues with map saving and circular reference errors during complex AI generations.',
            },
        ],
        content: [
            "A focused polish release that improves the visual quality of the toolbar and fixes several data persistence bugs.",
            "## Redesigned Toolbar",
            "The mind map toolbar has been completely refreshed with distinct color-coded sections. The Imaging tools use violet, Challenge/Quiz uses amber, and Summary uses blue. Each tool now has a more prominent icon and label with hover effects that feel premium.",
            "## Persistence Fixes",
            "We fixed a critical bug where complex mind maps with deeply nested sub-maps would fail to save due to circular reference errors in the JSON serialization. The fix uses a custom serializer that strips circular references before saving to Firestore.",
        ],
    },
];

export const LATEST_RELEASE = {
    version: '1.8.0',
    date: 'December 10, 2026',
    coverImage: '/changelog/homepage-hero.png',
    tags: ['Canvas', 'Map Creation', 'Images'],
    impact: 'minor' as const,
    slug: 'canvas-tour-compare-and-image-updates',
    title: 'Canvas tour, flexible source creation, and background images',
    summary: 'Try the Canvas tour, create a map from one or more inputs, and keep working while images generate.',
    highlights: [
        { feature: 'tour', icon: Network, color: 'text-violet-400 bg-violet-500/10', title: 'Try the real Canvas toolbar', description: 'The sample MindScape map opens without signing in or calling an AI provider.' },
        { feature: 'sources', icon: Layers, color: 'text-sky-400 bg-sky-500/10', title: 'Start with one source or several', description: 'Combine Sources now takes a topic, link, or file on its own, or uses several inputs together.' },
        { feature: 'gallery', icon: ImageIcon, color: 'text-emerald-400 bg-emerald-500/10', title: 'Keep working while images generate', description: 'Progress appears on the Library thumbnail or in Canvas Image Gallery while the tab stays open.' },
        { feature: 'guest', icon: Folders, color: 'text-amber-400 bg-amber-500/10', title: 'Carry guest maps into your account', description: 'Eligible, unexpired guest maps can be saved privately from the same browser.' },
    ],
    content: [
        '## First visit and Canvas tour',
        'The sample map is about MindScape itself. It uses the real Canvas toolbar, with Explore View and Branch View, a sample summary, image gallery, and quiz. The toolbar wraps on smaller screens. Save, Share, and Publish are demonstrations in the tour; they do not save or publish anything.',
        '## Combine Sources',
        'Create Map is still available. Combine Sources can start from one topic, link, file, or note and can include additional sources. New comparison maps are no longer available; saved comparisons still open from the Library.',
        '## Images in Canvas and Library',
        'Image Studio closes after a request is accepted. Library covers show their own loading state and keep the previous cover until the replacement is saved. In Canvas you can generate images from supported nodes and see pending jobs in Image Gallery, where failed jobs can be retried or dismissed. Keep the tab open while a job runs. Generation uses the configured Cloudflare image service, with no Pollinations image fallback.',
        '## Guest maps',
        'Unexpired guest maps can be imported privately into your Library after signup and sign-in in the same browser. If you already have an account, use Save guest maps to Library. A draft stays in the browser after a failed save, until it expires.',
        '## Home, help, and navigation',
        'The Home composer cycles through example prompts and respects reduced-motion settings. The public stats count-up takes about 1.5 seconds once visible if the totals are ready; late totals appear without restarting the animation. The FAQ now reflects current sources, account rules, and sharing options. About tells the project’s story. The sign-in page pairs MindScape artwork with the existing login form, and the changelog links to features you can try.',
    ],
} satisfies ChangelogVersion & { highlights: Array<ChangelogHighlight & { feature: import('./changelog-preview').ReleasePreviewKey }> };

export const CHANGELOG_DATA = [LATEST_RELEASE, ...PREVIOUS_RELEASES];
export const CHANGELOG_ENTRIES = CHANGELOG_DATA;

export const CURRENT_VERSION = LATEST_RELEASE.version;
export const STORAGE_KEY = 'mindscape_changelog_version';
