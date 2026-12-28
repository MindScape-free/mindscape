# MindScape Canvas tour

The public entry is `/canvas?tour=mindscape`. Home shows it whether or not the visitor is signed in. Library and guest error recovery also link there. The previous `/demo` URL redirects to the tour.

Guest map recovery is separate from the tour. Unexpired guest maps can be imported privately from the original browser after signup or with **Save guest maps to Library** while signed in. A draft is removed only when its account copy is confirmed.

## First-visit path

1. Select **Explore MindScape in Canvas** from Home.
2. Read the brief **Try the Canvas toolbar** guide above the controls. It explains the two views, points to Quiz and Map Summary, and makes clear that tour actions do not save changes. Then try the actual Canvas toolbar. Explore View shows the outline. Its toolbar labels Expand All / Collapse All next to the view switcher on phones and desktops. Branch View shows connected cards. Select a card to open notes. The map automatically fits in the space beside the panel (above it on narrow screens). Hide details for more map space. Explore View’s hero keeps the title, parent navigation, and settings on the left and shows Map at a glance beside it (below on smaller screens). The overview counts sub-topics, categories, concepts, direct sub-maps and completed images from the current map. Nonzero sub-map and image counts open Nested Maps and Image Gallery. The tour uses its own sample data. On live maps the page does not scroll in Branch View, but long notes still scroll in the panel. The tour itself stays scrollable. **Download branches** saves the visible sample diagram as PDF, PNG, or PowerPoint, without the notes or toolbar. Try Jump to a branch, Fit map, and Expand All or Collapse All. In Branch View, try View details or Generate image to open a local example.
3. Saved sub-maps stay with their parent and do not get separate Library cards. On live Canvas, switching through Nested Maps or the map path shows the destination while it opens and confirms the map level once it is active. If a live lookup fails, **Retry loading sub-maps** keeps the current map open; the tour uses local sample data. Open **Nested Maps** in either view to see a Branch View-style diagram: a main map card on the left, then level-by-level sub-map cards connected by curves. Drag or scroll, zoom, or use Fit map. Connectors start muted; selecting a card lights up only its route and shows its actions. On narrow screens, selection scrolls the action card into view below the diagram, and the diagram controls fit in one row. The green Current label marks the map open in Canvas. Try Center on current map, Open map, Back to Canvas, or Explain connection. The side panel uses purple for opening a map and a separate red action for deletion. A sub-map with children shows a protection notice instead of a disabled delete button. For an owned sub-map without children, Delete sub-map asks for confirmation in the same side panel. The tour uses sample data and never deletes anything. You can also open **Map Summary**, **Quiz**, or **Image Gallery** for other local examples. Use **Ask in Chat** on a subtopic, category, or concept in either view to preview the prompt without sending it. The button tooltip says Ask in Chat. The Quiz button on a sub-topic opens a quiz for that branch on live Canvas and previews it in the tour. In Explore and Branch View, **Q&A** focuses on the selected sub-topic, category, or concept. Choose Short, Standard, or Detailed, then select a question. Chat shows only the selected question and keeps that node and answer length as context. The tour previews a sample without calling AI. Hover or move keyboard focus over a menu option to reveal its short hint. Map Summary recaps the whole map. **View details** on a concept offers Beginner, Intermediate, and Expert in a compact menu before opening the explanation preview. The live explanation panel keeps its level picker and close button separate, and study tools expand individually below the text. Related concepts suggests what to learn next; Real-world examples shows where it is used. Misconceptions appears only when a correction is available. **Ask in Chat** lists Summarize, Explain, then Deep Dive, from shortest to most detailed. Explore actions use the same subtle button background at each level. The live Canvas keeps its toolbar below the site menu during scrolling; the tour uses an inline toolbar. Tap other controls for a short explanation and a sample of the result. The tour shows source-file controls with sample notes; they appear on applicable file-based maps.
4. Try **Save Map**, **Share Link**, **Make a copy**, or **Publish to Community** to learn the difference. These are demonstrations and do not write to an account, clipboard, or Community.
5. Follow the links to create a map, browse Community, open Library, or read the FAQ.

The tour uses the shared Canvas outline and branch views, with local callbacks. It never opens a guest or account map, calls an AI action, consumes generation quota, publishes, or saves the tour as a user's map. Buttons that normally call AI explain the actual feature and do not fake a generation result. Do not reuse the full editable Canvas runtime for this route without checking these guarantees.

Output language is chosen before generating in Home’s map settings. The Canvas toolbar and sample tour do not include a second language selector.

## Keep it accurate with every product update

Review the tour when a product change affects what it demonstrates. This is a maintenance guideline, not a required commit or CI check.

- When a user-facing capability, route label, guest restriction, provider requirement, or save/share behavior changes, review `src/lib/mindscape-tour.ts` in the **same change** and update the relevant cards, toolbar demos, and quiz wording. Remove retired or experimental features rather than presenting them as live.
- Review each tour claim against the current implementation, not a roadmap or a model's description. Cross-check the Home/FAQ wording and links when appropriate.
- For every application version bump, review all five branches and update `TOUR_REVIEWED_FOR_VERSION` to the new `package.json` version even when the tour text needs no change. The blocking Home/Canvas CI tests enforce version alignment; they cannot verify prose claims by themselves.
- Before release, open the tour signed out on desktop and a phone-size viewport. Switch views, open a card, expand a map node, complete the local quiz, and follow Home/Library/Community/FAQ. Confirm the tour does not require live AI, a provider key, or a login. Verify that the old demo URL redirects.

Saved Compare Topics maps still show criterion-by-criterion contrasts and shared ideas. The old comparison sample redirects to Home; new comparisons cannot be generated.

Profile → Preferences includes Default Canvas view and Default map depth. The tour still starts in Explore View so the walkthrough stays consistent. Switching views or depth in the working app does not save a new account default.

The existing Profile AI Style preference preselects the persona on Home for Create Map and Combine Sources. Selecting another persona on Home only applies to that visit; depth stays independent from tone.

On saved comparison maps, the Actions control reveals tools for that criterion; Generate image then lets you choose a topic.

Canvas hero metrics share one visual system with the tour. Create Map and Combine Sources show a branch, group and individual node; Saved comparison maps use paired topics, aligned criteria and overlapping circles for similarities. The existing labels and real counts stay visible.

Canvas now shows Q&A on node actions and keeps only Canvas help in the end-of-page FAQ. The tour no longer previews the retired review toolbar action. Quiz and Map Summary remain separate.

Node Q&A uses a question-mark bubble and lets visitors pick Short, Standard, or Detailed before choosing a question. The tour opens a sample Chat prompt; it makes no AI request.

The Q&A Chat preview shows only the selected question, like the live chat bubble. Node context and answer-length guidance are used to generate the answer, not displayed as part of the question.

Compare creation and its sample have been retired; saved comparison maps remain compatible. Home retains Create Map while Combine Sources supports a single topic or source as well as several files, links, or notes.

Reviewed for v1.8.0: the Canvas tour points learners to published release notes and demonstrates the current tools without sign-in or AI calls.

The v1.8.0 build fix removes the retired review prop from the tour toolbar and updates the pinned example to describe the current Combine Sources flow.

The tour introduction keeps one sentence and leaves Nested Maps and Image Gallery in the toolbar, rather than repeating those controls and counts above it. The full map still has its own overview.

Profile layout review: the tour still directs learners to **Profile > AI Lab** for providers and **Profile > Preferences** for saved Canvas and creation defaults. Restoring the earlier Profile layout did not change either destination.

Data review: the sample tour still uses its bundled map. Profile source counts and Library, Community, and Home statistics reads do not change the sample or its links.

The Profile source breakdown uses Text when there is no usable source metadata, including for older comparisons and generated sub-maps. Recorded sources still take precedence. This Profile-only change does not alter the Canvas tour.

Profile analytics use the same compact card row for each breakdown. This changes presentation only and leaves the Canvas tour unchanged.

AI Lab now puts provider selection, personal keys, and shared-connection testing in separate controls. The existing Profile > AI Lab tour link and provider guidance remain accurate.

Profile > Security supports self-service account deletion after a recent sign-in and an explicit confirmation. Exit feedback is one short selection from visible reasons and is kept as anonymous totals. The sample tour does not perform account deletion.

Optional Quick feedback applies to signed-in learners exploring their saved maps, not the sample tour. The prompt uses Canvas actions to choose one question, at most once every 24 hours per account. Don't show again applies across devices. Only submitted answers are counted in Admin > Feedback, split into first-map and returning responses.

Explore and Branch View use the same structure for Single and Combine Sources maps. The sample still demonstrates the same overview, initial expansion, and node actions.

Newcomer audit: the interactive sample remains available without an account or AI request, including as a recovery action when guest generation is unavailable. Image Studio still starts image jobs in the background after accepting the prompt.

Mobile Explore View gives card titles their own row and keeps sub-topic and category tools behind the Actions button next to each expanded title. Tap it to reveal the icon row and open the insight, when available. The Insights icon has a compact highlight while its card is visible; the icons retain full-size tap targets. The collapse control stays separate. The category-count subtitle is hidden on phones only. Concept actions keep their existing behavior in a phone-width layout, with a labeled Details control.

Responsive review: the Canvas overview and nested card grid fit each device width. Branch View uses compact phone controls and allows vertical touch scrolling through the embedded tour. Full Canvas retains free panning.

On phones, the site navigation offers Desktop view for a wider layout. The header provides Mobile view to switch back. This changes the layout without leaving the map or tour.

Newly generated concept descriptions use two short sentences: the key idea and a supporting detail. The sample tour introduces this in Node explanations and examples. Saved maps keep their original text.

Phone Branch View keeps the connected map. Selecting a card automatically reveals its details below the map in the same scroll area.

Expanding or collapsing a branch refits the visible map in Branch View. Pinch zoom and the existing Fit map control remain available.

The phone Home composer uses a single input surface, shorter animated examples, and a Map settings icon next to the provider below the input. The provider selector shows its AI icon on both phone and desktop. It opens separate Depth, Persona, and Language dropdowns. The creation modes, desktop composer, and sample tour remain unchanged.

Create Map and Combine Sources share link detection. If the browser cannot keep a source for Canvas, Home keeps the input and shows a recovery message instead of opening an expired session.

Instagram Reel links only use a readable public caption, not the video audio. If a caption is unavailable, paste the caption, transcript, or notes instead.

Regenerating a node shows loading cards on the affected branch without blocking the rest of Canvas. Owner node editing is available only on real, saved maps. The Canvas tour describes it in Nested maps; the sample remains read-only.

Mobile Chat review: The Canvas tour still describes the same Ask in Chat actions. The live phone panel groups secondary controls under More chat actions; the sample tour does not open the live Chat panel.

Community map privacy review. Public Canvas links still open the published copy, while editable map records are readable by their owners. The sample tour uses its bundled map and its existing links remain accurate.

Canvas save review. Each new map has its own identity even when titles match. Autosave follows the edited map while another map is open. The sample tour uses a bundled map, so its save-related examples and links still apply.

Chat history review. Live Chat keeps saves tied to the session being edited and shows a retry when a save fails. The tour previews Chat without saving a session.

Source save review. Live Canvas confirms an attachment-backed save after the map and its attachments commit together. Saving again updates the same attachment positions. The tour uses bundled sample files and its existing source controls remain accurate.

PDF source review. Reopened PDF maps show the original in View Source File. File-aware Chat uses the restored extracted text when available. The tour still previews these controls with bundled source notes.

Guest import review. Saving guest maps to Library also saves their stored attachments and video source coverage. A failed import keeps the draft in the browser for retry. The tour still uses a bundled map.

Chat streaming review. Live Chat and Quick Explain decode framed responses and show provider failures separately from answer text. The sample tour still previews the existing Chat actions.

Agent backend review: the optional authenticated chat adapter does not change the local sample tour. The tour still uses prewritten content and never invokes an agent or provider.

Supabase-only agent review: the sample Canvas tour remains local, free of provider calls, and unchanged by optional signed-in agent and billing routes.

Chat request review: the live panel now sends the active question once and retains prior speaker roles when sending or regenerating. The sample tour still previews prewritten Chat content without sending a request.

Home attachment review. Create Map accepts one supported file; Combine Sources accepts multiple files and also supports Word documents. The Canvas tour still opens its bundled sample without an upload.

Audit fixes review: guest Canvas maps now prompt visitors to sign in before opening AI Chat or Quizzes, toolbar Source-aware labels are clearer, and the Quiz card opens the difficulty selector directly. The bundled Canvas tour remains self-contained and simulated without sign-in.

Security and UX hardening review: Home preserves multi-line guest notes and OAuth mode redirects, Canvas removes duplicate sr-only h1 and uses the shared-map RPC, Chat hardens Mermaid rendering and preserves turns on regenerate, and MindMap prompts sign-in for Make a copy and Node Q&A. The bundled Canvas tour remains self-contained and unaffected.

Live generation review. The bundled Canvas tour still opens its ready-made map immediately. Maps created from Home show their first streamed branch in Explore with a bottom status dock; editing and AI actions unlock only after validation.

Live Canvas motion review. The bundled tour still opens a completed sample. In a live generation, the shared Canvas header shows the requested topic and source while the bottom dock tracks progress, newly streamed branches and categories open by default, and manual scrolling pauses auto-follow until the next run.

Canvas tour review (2026-12-19). The tour opens a bundled, completed map; it does not show the live generation card or award XP. Live Canvas starts with Steps & Log expanded below the topic header, then docks it when the first branches appear. Map at a glance still shows the current counts, and the hero no longer displays a source row. The live Canvas and Chat changes also remove XP awards; the tour continues to demonstrate navigation, node actions, and its prewritten Chat examples.

Library loading review: saved-map batches can be retried without clearing the cards already shown. The Canvas tour still links to Library and does not use the account feed.

Agent routing review: the Canvas tour remains a local sample and never calls an Agent or provider. Live Chat Agents discover eligible models within their configured provider. Pollinations may use Quest Pollen only when the provider verifies a Quest-only server key; Paid Pollen is never a fallback. Map Builder Agent selection is staged behind NEXT_PUBLIC_MINDSCAPE_MAP_AGENTS_ENABLED; existing Persona behavior remains available in Standard mode. This does not change guest tour or generation limits.

Admin Agent drafting review: the redesigned Add Agent sheet and optional AI-generated persona drafts do not change the local Canvas tour. Drafting never publishes an Agent or changes live Canvas behavior.

Pollinations setup review: onboarding and AI Lab guide users to the provider's manual Quest-only key form. The Canvas tour still works with its bundled sample and does not require a provider key.

Pollinations catalog review: Admin Agents use the verified Quest-only key for model discovery and routing. A public model preview never enables generation. The Canvas tour remains a bundled sample and needs no API key.

Chat Persona and Agents review: the persona picker keeps the choice on the current conversation and identifies its connection. The sample tour uses prewritten Chat content. The Admin Agent editor requires the name and icon for new saves and separates saving a draft from activation.

Chat Persona layout review: the chooser now opens below the persona control inside Chat without an extra overlay. The bundled sample tour and its prewritten responses are unchanged.

Agent routing and identity review: Chat and Map Builder personas use the signed-in user's AI Lab connection first. A failed personal generation can retry once with the Quest-only Pollinations backup before any output. The Add Agent sheet accepts pasteable text icons. The bundled sample tour remains offline.

Agent settings review: Add/Edit Agent keeps Temperature under optional settings. Auto leaves current provider defaults untouched. The bundled Canvas sample and Standard Chat use their existing behavior.

Unified persona Agents review: signed-in users now select Admin-managed Agents directly on Home map creation (without NEXT_PUBLIC_MINDSCAPE_MAP_AGENTS_ENABLED) using the same multi-job Agents catalog as Chat. Each feature keeps its own prompt, structure, depth, and language rules while applying the Agent's shared teaching style. Guests continue to use the bundled offline tour and Standard persona fallback.

Chat Regenerate review: Live Chat keeps Regenerate in the same row as Copy, Create Map, and Pin on eligible text replies, with an inline Stop while retrying. Unsuccessful retries leave the previous reply unchanged. The offline Canvas tour still uses prewritten responses.

Chat loading review: Live Chat briefly shows the persona icon, or a chat or source icon, with three animated dots before the streamed reply. Only the active pending reply can show the loader, including when an older saved chat has missing message IDs. Reduced-motion settings keep the dots still. The bundled tour uses prewritten responses. Related questions stay with each answer that generated them and are collapsed until opened.

Chat avatar review: persona replies show the icon for the persona that answered, even after switching personas. Standard Chat retains the default icon. The bundled tour remains a prewritten preview.

Chat regenerate feedback review: the action shows progress and confirms completion even when a model returns identical wording. An unsuccessful retry leaves the previous answer in place and explains why when known. The bundled tour stays offline.

Chat reply layout review: the persona icon appears beside the answer without a name label. The collapsed Thinking process control sits below the answer and above the action row. Regenerate success notices clear automatically; failures remain visible. The bundled tour stays offline.

Canvas production review: guest Login links no longer prefetch the auth stylesheet from Home or Canvas. Completed generated maps keep their generation source in Canvas; Steps & Log lists successful provider/model details during generation, and a cache hit is labeled as reuse. The bundled tour does not call a provider.

Guest Canvas review: guest generation uses the verified server-side Pollinations Quest-only key, with no other provider fallback. The database admits up to four guest requests per IP in 24 hours, including failed requests that were admitted; the bundled tour still needs no provider. Apply the guest quota migration before deploying this app change.

User-journey reliability review. Home preserves dropped multiline notes and respects explicitly selected Notes. Combine Sources identifies unreadable inputs and lets visitors remove them before generating. Live Canvas preserves recoverable input until saving is confirmed, provides retry or reattach guidance for failed loads, and stops follow-on generation when cancelled. Chat waits for source restoration and attachment preparation, and retains newer messages while quiz results arrive. The tour remains read-only, uses bundled sample data, and its existing toolbar and source links remain accurate.
