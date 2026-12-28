import type { Category, SingleMindMapData, SubCategory, SubTopic } from '@/types/mind-map';

export const MINDSCAPE_TOUR_URL = '/canvas?tour=mindscape';
// Update only after reviewing the visitor-facing tour against the release.
export const TOUR_REVIEWED_FOR_VERSION = '1.9.0';

const node = (id: string, name: string, description: string, icon: string): SubCategory =>
  ({ id, name, description, icon });

const group = (id: string, name: string, thought: string, subCategories: SubCategory[]): Category =>
  ({ id, name, thought, icon: 'layers', subCategories });

const branch = (id: string, name: string, icon: string, thought: string, categories: Category[]): SubTopic =>
  ({ id, name, icon, thought, insight: thought, categories });

export const MINDSCAPE_TOUR_MAP: SingleMindMapData = {
  mode: 'single',
  topic: 'MindScape',
  summary: 'Turn topics and sources into maps you can explore, study, organize, and share.',
  icon: 'brain-circuit',
  subTopics: [
    branch('create', 'Create a map', 'sparkles', 'Choose a mode on Home based on what you want to learn.', [
      group('home-modes', 'Two ways to create', 'Start with one topic or build a map from one or more sources.', [
        node('create-map', 'Create Map', 'Enter a topic, paste a supported link, or attach a PDF, image, or plain-text file on Home. If asked to sign in, your submitted topic or notes return to Home; reattach any file before generating. Your first 5 mind maps are free with no API key required.', 'file-text'),
        node('combine-sources', 'Combine Sources', 'Sign in and enter a topic, paste a link or note, or attach a file. One source is enough; add more before generating if you need them.', 'layers'),
      ]),
      group('source-types', 'What can I add?', 'Start from a question or bring material you already have.', [
        node('files', 'Files and notes', 'PDFs need readable text. You can also add images or plain text; Combine Sources supports DOCX as well. Avoid uploading sensitive material.', 'paperclip'),
        node('links', 'YouTube and websites', 'Paste a link. Videos need a usable transcript, and websites need readable page content. If a source fails, try pasting the relevant text as a note.', 'globe'),
      ]),
    ]),
    branch('explore', 'Explore in Canvas', 'network', 'You are in Canvas. Read the outline here, or open the Branch View card to see the same ideas as connected branches.', [
      group('canvas-views', 'Two ways to look at a map', 'Both views are available on this tour. In Profile → Preferences, choose the Canvas view and map depth that MindScape should start with on your account.', [
        node('explore-view', 'Explore View', 'Map at a glance shows counts for the map you are viewing. Use its sub-map and image counts to open Nested Maps or Image Gallery when available. Use Expand All or Collapse All beside the view switcher to open or close the entire outline. Open a branch and a category, then use View details to pick Beginner, Intermediate, or Expert. The icons in the same row are shortcuts for that concept.', 'list'),
        node('map-view', 'Branch View', 'Select a card to open its notes. On phones, selecting a card brings its notes into view below the map. On wider screens, the map fits alongside the notes. The icons below the notes offer actions for that card. On your own maps, pan the fixed Branch View rather than scrolling the page. Hide details for more map space. Opening or closing branches fits the visible map automatically. Use Fit map to reset after zooming. Download branches exports the visible diagram as PDF, PNG, or PowerPoint, without notes.', 'network'),
      ]),
      group('canvas-tools', 'Go deeper on your own maps', 'Matching actions use the same labels and icons across Canvas modes. The tour does not make live AI requests.', [
        node('explanations', 'Node explanations and examples', 'Concept cards give you the key idea and a supporting detail. Use View details when you want a fuller explanation or example.', 'lightbulb'),
        node('nested-maps', 'Nested maps', 'Generate sub-map creates a map for one idea. Saved sub-maps appear here under their parent, not as separate Library cards. Open Nested Maps from any map. Select a card to light up its route and see its actions. On narrow screens, the action card scrolls into view below the diagram. The green Current label marks the map already open in Canvas. On your own saved maps, Edit node in Explore or Branch View can regenerate or delete a node. Sub-topics and categories also offer Generate more nodes. When an edit affects linked sub-maps, you can keep them in Nested Maps or explicitly choose to delete them.', 'layers'),
        node('summaries', 'Map Summary and read aloud', 'Use Map Summary on a generated map to recap the whole map. Choose Quiz on a sub-topic to test that branch. In either Canvas view, Q&A suggests questions for the selected card. Choose Short, Standard, or Detailed, then select a question to open it in Chat. Only the question is shown in the chat bubble. Use Listen to play or pause the summary aloud. Voice and Playback speed open their own controls beside the summary. The free English voice pack downloads in the background and enables MP3 export.', 'volume-2'),
      ]),
    ]),
    branch('study', 'Study and practice', 'graduation-cap', 'Test what you understood, then revisit the ideas that need work.', [
      group('study-tools', 'Practice tools', 'Try the tour quiz, or use the study tools on a generated map.', [
        node('quizzes', 'Quizzes and node Q&A', 'Quiz checks understanding with answer choices. Q&A suggests questions about the selected node and opens answers in Chat. Select Start quick check to try a prewritten quiz without a model or account.', 'circle-check'),
        node('canvas-chat', 'Canvas chat and edit proposals', 'When signed in, use Ask in Chat on a subtopic, category, or concept in either view. Hover over an option or move keyboard focus to it for a short hint. Summarize gives a short recap, Explain teaches it in plain language, and Deep Dive explores examples and connections. Use the Chat persona control to choose Standard Chat (your AI Lab settings) or a published persona (your AI Lab key first, with a Quest-only Pollinations backup if your provider fails before answering). When smart tools are enabled, Standard Chat can inspect your map, find thin branches, suggest a study plan, and propose adding, renaming, or expanding nodes — an Apply / Dismiss card always appears first so nothing changes silently. Learning references open as links rather than embedded videos or images.', 'message-circle'),
      ]),
      group('images', 'Visual study aids', 'Some concepts make more sense with a picture.', [
        node('node-images', 'Generate a concept image', 'Where available, open Generate image on a node. Image Studio is separate from the text model and depends on the image service being configured.', 'image'),
      ]),
    ]),
    branch('keep', 'Save and share', 'library', 'Keep a personal copy or choose who should see it.', [
      group('saving-maps', 'Where maps live', 'Sign in to get 5 free starter maps and save everything in your Library.', [
        node('free-starter-maps', 'Starter maps', 'Sign in to create your first 5 mind maps using MindScape’s built-in Pollinations key — no API key setup required. After 5 maps, connect your own key in Profile → AI Lab for unlimited generation.', 'sparkles'),
        node('library', 'Your Library', 'Sign in to save and organize maps in your Library. New maps saved from Canvas can get a Library cover in the background. This tour is only a sample and is not added to your account. You can also open it from the sign-in page without signing in.', 'library'),
      ]),
      group('sharing-maps', 'Share or discover', 'Choose intentionally before sharing your work.', [
        node('share-link', 'Share by link', 'On a supported saved map, Share creates a link that anyone with the link can open. It does not list the map in Community.', 'link'),
        node('community', 'Community', 'Browse maps other people have published. Publishing a map makes it discoverable in Community; it is different from sharing privately by link.', 'users'),
      ]),
    ]),
    branch('settings', 'Settings and help', 'settings', 'Learn which options change the output and where to get unstuck.', [
      group('settings-help', 'Pick your setup', 'You do not need a provider to use this tour.', [
        node('map-settings', 'Depth, language, and live persona', 'When signed in, choose the output language, map depth, and persona in Home’s map settings before generating. On phones, Add file, Notes, Provider, and Settings sit together on one row. Profile → AI Preferences → AI Style uses the live persona list from Agents (or Standard) and sets your starting choice on Home.', 'sliders-horizontal'),
        node('ai-lab', 'AI Lab and provider limits', 'Open Profile > AI Lab to configure your provider. Model availability and usage limits depend on that provider.', 'settings'),
        node('help', 'FAQ and feedback', 'Expand an FAQ section to find answers about sources, accounts, and map tools. Changelog highlights the latest release and keeps earlier release notes. Try a linked feature, then return to the same note. Use Feedback to report a problem or suggest an improvement.', 'circle-help'),
      ]),
    ]),
  ],
};

export const MINDSCAPE_TOUR_QUIZ = {
  question: 'What should you choose to build one map from a PDF and a set of notes?',
  options: ['Create Map', 'Combine Sources', 'Map Summary'],
  correctIndex: 1,
  explanation: 'Combine Sources works with one source or brings multiple sources into the same map. Create Map is still available for quick single-source maps.',
} as const;

