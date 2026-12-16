export interface FAQItem {
  question: string;
  answer: string;
}

export interface FAQCategory {
  id: string;
  title: string;
  description?: string;
  icon?: string;
  items: FAQItem[];
}

// Product help is shared across the help center and page-level FAQs so the
// same question cannot silently acquire a different answer on another page.
const FAQ = {
  product: {
    question: 'What is MindScape?',
    answer: 'MindScape turns a topic or source into a mind map you can explore in Canvas. Expand branches, open explanations, and use tools such as quizzes or chat to study the material.',
  },
  start: {
    question: 'How do I create my first mind map?',
    answer: 'On Home, choose Create Map, enter a topic, paste a link, or attach a supported file. Select Generate to open the result in Canvas.',
  },
  account: {
    question: 'Do I need an account?',
    answer: 'You can try a limited number of basic maps as a guest. Guest maps stay in this browser for up to 24 hours. After signup, sign in in the same browser to save unexpired guest maps to your Library. If you already have an account, use Save guest maps to Library. The MindScape Canvas tour is available without AI generation. Sign in to save maps to your Library, combine sources or use Canvas chat.',
  },
  modes: {
    question: 'When should I use Create Map or Combine Sources?',
    answer: 'Create Map is the quick path for one topic or source. When signed in, Combine Sources also works with a single topic, file, link, or note, or can bring several sources into one map.',
  },
  sources: {
    question: 'Which files and links can I use?',
    answer: 'Create Map accepts PDFs, images, and plain-text files. Combine Sources also reads .docx files. For video and website links, MindScape needs a usable YouTube transcript or readable page text. If a source cannot be read, try pasting the relevant text as a note.',
  },
  combine: {
    question: 'How do I combine more than one source?',
    answer: 'Choose Combine Sources, then add files, links, or notes. Check the source list before generating: the map uses the sources that are ready, so wait for pending sources or remove and re-add ones that failed.',
  },
  depth: {
    question: 'What do the depth settings do?',
    answer: 'Quick gives a short overview, Balanced adds more detail, and Detailed covers the topic in more depth. Auto lets MindScape pick a depth where supported.',
  },
  language: {
    question: 'Can I generate a map in another language?',
    answer: 'When signed in, use the language selector on Home to choose the output language for a new map. You can set a default in Profile → Preferences. This changes generated content, not the website interface.',
  },
  persona: {
    question: 'What does the AI persona change?',
    answer: 'The persona sets the style of generated content. Choose Teacher for structured explanations, Concise for shorter answers, Creative for brainstorming, or Cognitive Sage for a more analytical approach.',
  },
  provider: {
    question: 'Which AI providers can I use?',
    answer: 'MindScape supports FreeLLMAPI, OpenRouter, Pollinations, and NVIDIA NIM. Go to Profile → AI Lab to choose a provider and connect it. Available models and usage limits depend on the provider and your setup.',
  },
  cost: {
    question: 'Do AI requests use credits?',
    answer: 'Usage depends on your provider and model. Some models have free access or limited quotas; others can use credits or incur charges. Pollen is the Pollinations balance, not a balance shared by every provider.',
  },
  settings: {
    question: 'Where do I change my provider or API key?',
    answer: 'Open Profile → AI Lab to switch providers or update your connection settings and keys. Use Profile → Preferences for defaults such as output language, persona, and model.',
  },
  generationError: {
    question: 'What should I do if generation fails?',
    answer: 'As a guest, try again later or open the Canvas tour without an account or AI key. If you are signed in, check your provider connection in Profile → AI Lab. For Pollinations, check your Pollen balance. If a file or link failed to load, try another source or paste its text. Use Feedback if the problem persists.',
  },
  views: {
    question: 'What is the difference between Explore View and Branch View?',
    answer: 'Use the Canvas toolbar to switch views where both are available. Explore View organizes the map into expandable sections. Branch View shows connected cards. Select a card to read its notes, or use Jump to a branch to move through a large map.',
  },
  explanation: {
    question: 'How do I get a deeper explanation of a concept?',
    answer: 'Open a concept’s explanation and choose Beginner, Intermediate, or Expert. You can also use Explain in Chat to ask a follow-up from the concept.',
  },
  quiz: {
    question: 'How do I practice what I learned?',
    answer: 'Use Quiz in the Canvas toolbar to practice the map, or choose Start Concept Quiz where offered on a concept. Use Q&A on a node to get questions about that part of the map and open an answer in Chat.',
  },
  chat: {
    question: 'Can I ask questions about the map in Canvas?',
    answer: 'Sign in and open the AI chat assistant in Canvas to ask follow-up questions without leaving the map. You can pin a useful message for later.',
  },
  nested: {
    question: 'What are nested maps?',
    answer: 'A nested map explores a branch as its own map. Use a concept’s expansion action when offered. Nested Maps in the toolbar opens the list of sub-maps already attached to the current map.',
  },
  images: {
    question: 'Can I generate an image for a concept?',
    answer: 'Open the image-generation action where available in Canvas. In Visual Insight Lab, you can edit the prompt and choose options such as aspect ratio and style. Image Studio uses a separate free image renderer where configured. Your text provider does not select the image model.',
  },
  save: {
    question: 'How do I save a mind map?',
    answer: 'Sign in to save maps to your Library. Canvas can autosave changes and also has a Save Map button. If saving fails, keep Canvas open, check your connection, and retry before closing or refreshing the page.',
  },
  share: {
    question: 'What is the difference between sharing and publishing?',
    answer: 'Share Link creates a link that anyone who has it can open. Publish to Community makes the map discoverable in Community. These are separate actions; only use them for content you intend others to see.',
  },
  visibility: {
    question: 'Who can see my maps and sources?',
    answer: 'Saving a map to your Library does not publish it. If you create a share link or publish to Community, others can open the shared version. AI features can send prompts and relevant source content to the provider handling the request, so avoid submitting sensitive material.',
  },
  publish: {
    question: 'How do I publish or unpublish a map?',
    answer: 'Use Publish to Community for a map you own in Canvas or in the Library card’s More actions menu. To remove the Community listing, use Unpublish in the Library. Unpublishing does not delete the map in your Library.',
  },
  export: {
    question: 'How do I download a mind map?',
    answer: 'In Library, open a map’s Quick Details and select Knowledge Pack to download a PDF.',
  },
  libraryFind: {
    question: 'How do I find a map in my Library?',
    answer: 'Search the displayed maps by topic, or sort by most recent, A–Z, or oldest first. The current Library loads up to 50 recent top-level maps, so older maps may not appear in these results.',
  },
  libraryActions: {
    question: 'Where are a map’s actions in Library?',
    answer: 'Open the map to work in Canvas. Use Quick Details for the preview and Knowledge Pack, or More actions to find options such as sharing, publishing, and deleting.',
  },
  thumbnail: {
    question: 'How do I change a map’s thumbnail?',
    answer: 'New maps you create while signed in get a Library cover in the background, regardless of mode or depth. If the image renderer is unavailable, the map keeps its default cover. To change a cover, use AI Image Generator under More actions or the thumbnail action in Quick Details.',
  },
  browse: {
    question: 'How do I find maps in Community?',
    answer: 'Search the displayed maps by keyword, filter by category, or change the sort. Select a result to open the map in Canvas.',
  },
  fork: {
    question: 'Can I edit someone else’s Community map?',
    answer: 'You cannot overwrite someone else’s original map. If you are signed in, choose Make a copy to save your own version and edit it.',
  },
  profile: {
    question: 'What can I do in Profile?',
    answer: 'Dashboard shows your activity and map stats. AI Lab manages provider connections, Preferences controls your defaults, and Security contains account controls.',
  },
  deleteAccount: {
    question: 'How do I delete my account?',
    answer: 'Open Profile → Security and select Delete account. Deleting your account permanently removes your profile, saved maps, chats, and settings.',
  },
  stats: {
    question: 'Where can I see or refresh my activity stats?',
    answer: 'Open Profile → Dashboard to see your activity calendar and map totals. Select Refresh Stats to reload those figures.',
  },
  pollinations: {
    question: 'How do I connect Pollinations?',
    answer: 'Open Profile → AI Lab, choose Pollinations, and select Connect to Pollinations. You can also enter and verify a Pollinations API key in the same area.',
  },
  feedback: {
    question: 'How do I report a bug or suggest a feature?',
    answer: 'Open Feedback and choose Report Bug, Suggestion, or New Feature Request. For a bug, include the page, steps to reproduce, and any error you saw. Leave out API keys and other sensitive information.',
  },
  tracking: {
    question: 'How do I check the status of feedback?',
    answer: 'Keep the tracking ID shown after submission. You can check Community Insights on the Feedback page for the status of submissions that appear on the board.',
  },
  adminTabs: {
    question: 'What can I manage in Admin?',
    answer: 'Overview shows platform metrics. Users contains account management, Activity shows recorded events, and Feedback contains submitted reports.',
  },
  adminRefresh: {
    question: 'Which refresh option should I use for Admin stats?',
    answer: 'In Overview, choose Full refresh: recompute + sync source tables to run both operations. Select Recompute Only if you only need to rebuild the aggregate stats.',
  },
} satisfies Record<string, FAQItem>;

export const HOME_FAQS = [FAQ.start, FAQ.modes, FAQ.sources, FAQ.account, FAQ.depth, FAQ.cost];
export const CANVAS_FAQS = [FAQ.views, FAQ.explanation, FAQ.quiz, FAQ.chat, FAQ.nested, FAQ.images, FAQ.save];
export const LIBRARY_FAQS = [FAQ.libraryFind, FAQ.libraryActions, FAQ.share, FAQ.publish, FAQ.export, FAQ.thumbnail];
export const COMMUNITY_FAQS = [FAQ.browse, FAQ.fork, FAQ.publish, FAQ.share, FAQ.feedback];
export const PROFILE_FAQS = [FAQ.profile, FAQ.deleteAccount, FAQ.settings, FAQ.pollinations, FAQ.language, FAQ.persona, FAQ.stats];
export const FEEDBACK_FAQS = [FAQ.feedback, FAQ.tracking];
export const ADMIN_FAQS = [FAQ.adminTabs, FAQ.adminRefresh];

export const GENERAL_FAQS: FAQCategory[] = [
  { id: 'getting-started', title: 'Getting Started', items: [FAQ.product, FAQ.start, FAQ.account, FAQ.deleteAccount] },
  { id: 'mind-maps', title: 'Creating Maps', items: [FAQ.modes, FAQ.sources, FAQ.combine, FAQ.depth, FAQ.language, FAQ.persona] },
  { id: 'canvas-features', title: 'Canvas & Study', items: [FAQ.views, FAQ.explanation, FAQ.quiz, FAQ.chat, FAQ.nested, FAQ.images] },
  { id: 'saving-sharing', title: 'Saving, Sharing & Export', items: [FAQ.save, FAQ.libraryFind, FAQ.share, FAQ.visibility, FAQ.publish, FAQ.export, FAQ.fork] },
  { id: 'ai-providers', title: 'AI Providers & Usage', items: [FAQ.provider, FAQ.cost, FAQ.settings] },
  { id: 'troubleshooting', title: 'Troubleshooting & Feedback', items: [FAQ.generationError, FAQ.feedback, FAQ.tracking] },
];
