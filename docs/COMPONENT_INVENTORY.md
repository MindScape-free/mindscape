# Component inventory

Containers and route entry points are covered in the [page walkthrough](PAGE_WISE_WALKTHROUGH.md). This list groups first-party React components by their current source path rather than an inferred feature name.

| Area | Main entry points |
| --- | --- |
| Site shell | [Navbar](../src/components/navbar.tsx), [layout](../src/app/layout.tsx), [error fallback](../src/app/error.tsx) |
| Creation | [HomeClient](../src/app/HomeClient.tsx), [multi-source input](../src/components/mind-map/MultiSourceInput.tsx), [source list](../src/components/mind-map/SourcePillList.tsx) |
| Map views | [MindMap](../src/components/mind-map.tsx), [toolbar](../src/components/mind-map/mind-map-toolbar.tsx), [tree view](../src/components/mind-map/mind-map-tree-view.tsx), [CompareView](../src/components/mind-map/compare-view.tsx) |
| Canvas study and sources | [review drawer](../src/components/canvas/CanvasReviewDrawer.tsx), [explanation dialog](../src/components/mind-map/explanation-dialog.tsx), [source modal](../src/components/canvas/SourceFileModal.tsx) |
| Chat | [ChatPanel](../src/components/chat-panel.tsx), [chat components](../src/components/chat), [streaming hook](../src/hooks/use-streaming-chat.ts) |
| Help | [shared FAQ section](../src/components/faq-section.tsx), [Home FAQ](../src/components/home/faq-section.tsx), [site FAQ data](../src/data/faq.ts) |
| Support and content | [Feedback components](../src/components/feedback), [Community components](../src/components/community), [SEO helpers](../src/components/seo) |
| Admin | [admin components](../src/components/admin), [admin page](../src/app/admin/page.tsx) |
| Primitives and loading | [UI primitives](../src/components/ui), [loading components](../src/components/loading), [design system](DESIGN_SYSTEM.md) |

## File catalog

### admin

- [admin/ActivityLogCard.tsx](../src/components/admin/ActivityLogCard.tsx)
- [admin/AdminCommon.tsx](../src/components/admin/AdminCommon.tsx)
- [admin/AdminSkeletons.tsx](../src/components/admin/AdminSkeletons.tsx)
- [admin/DashboardTab.tsx](../src/components/admin/DashboardTab.tsx)
- [admin/LogsTab.tsx](../src/components/admin/LogsTab.tsx)
- [admin/UserDetailDialog.tsx](../src/components/admin/UserDetailDialog.tsx)
- [admin/UsersTab.tsx](../src/components/admin/UsersTab.tsx)
- [admin/lib/admin-color-themes.ts](../src/components/admin/lib/admin-color-themes.ts)
- [admin/user-detail/AllTimeAnalytics.tsx](../src/components/admin/user-detail/AllTimeAnalytics.tsx)
- [admin/user-detail/UserActivityHeatmap.tsx](../src/components/admin/user-detail/UserActivityHeatmap.tsx)
- [admin/user-detail/UserDetailDialogShell.tsx](../src/components/admin/user-detail/UserDetailDialogShell.tsx)
- [admin/user-detail/UserDetailHeader.tsx](../src/components/admin/user-detail/UserDetailHeader.tsx)
- [admin/user-detail/UserMapAnalytics.tsx](../src/components/admin/user-detail/UserMapAnalytics.tsx)
- [admin/user-detail/UserMapsTable.tsx](../src/components/admin/user-detail/UserMapsTable.tsx)
- [admin/user-detail/index.ts](../src/components/admin/user-detail/index.ts)

### Shared root

- [ai-content-dialog.tsx](../src/components/ai-content-dialog.tsx)
- [auth-form.tsx](../src/components/auth-form.tsx)
- [breadcrumb-navigation.tsx](../src/components/breadcrumb-navigation.tsx)
- [changelog-dialog.tsx](../src/components/changelog-dialog.tsx)
- [chat-panel.tsx](../src/components/chat-panel.tsx)
- [error-boundary.tsx](../src/components/error-boundary.tsx)
- [example-dialog.tsx](../src/components/example-dialog.tsx)
- [faq-section.tsx](../src/components/faq-section.tsx)
- [ghost-signup-banner.tsx](../src/components/ghost-signup-banner.tsx)
- [icons.tsx](../src/components/icons.tsx)
- [image-gallery-dialog.tsx](../src/components/image-gallery-dialog.tsx)
- [mind-map.tsx](../src/components/mind-map.tsx)
- [model-selector.tsx](../src/components/model-selector.tsx)
- [navbar.tsx](../src/components/navbar.tsx)
- [nested-maps-dialog.tsx](../src/components/nested-maps-dialog.tsx)
- [notification-center.tsx](../src/components/notification-center.tsx)
- [onboarding-wizard.tsx](../src/components/onboarding-wizard.tsx)
- [pollinations-auth-handler.tsx](../src/components/pollinations-auth-handler.tsx)
- [practice-questions-dialog.tsx](../src/components/practice-questions-dialog.tsx)
- [summary-dialog.tsx](../src/components/summary-dialog.tsx)

### canvas

- [canvas/BlobPdfViewer.tsx](../src/components/canvas/BlobPdfViewer.tsx)
- [canvas/CanvasReviewDrawer.tsx](../src/components/canvas/CanvasReviewDrawer.tsx)
- [canvas/SearchReferencesPanel.tsx](../src/components/canvas/SearchReferencesPanel.tsx)
- [canvas/SourceFileModal.tsx](../src/components/canvas/SourceFileModal.tsx)
- [canvas/SourceParser.ts](../src/components/canvas/SourceParser.ts)
- [canvas/index.ts](../src/components/canvas/index.ts)

### chat

- [chat/ChatComposer.tsx](../src/components/chat/ChatComposer.tsx)
- [chat/ChatHistoryView.tsx](../src/components/chat/ChatHistoryView.tsx)
- [chat/ChatPinsView.tsx](../src/components/chat/ChatPinsView.tsx)
- [chat/CreateMindmapDialog.tsx](../src/components/chat/CreateMindmapDialog.tsx)
- [chat/PinChatView.tsx](../src/components/chat/PinChatView.tsx)
- [chat/entity-action-menu.tsx](../src/components/chat/entity-action-menu.tsx)
- [chat/markdown-renderer.tsx](../src/components/chat/markdown-renderer.tsx)
- [chat/pin-card.tsx](../src/components/chat/pin-card.tsx)
- [chat/quick-explain-dialog.tsx](../src/components/chat/quick-explain-dialog.tsx)
- [chat/quiz-card.tsx](../src/components/chat/quiz-card.tsx)
- [chat/quiz-result.tsx](../src/components/chat/quiz-result.tsx)
- [chat/recall-challenge.tsx](../src/components/chat/recall-challenge.tsx)
- [chat/remark-entity-link.ts](../src/components/chat/remark-entity-link.ts)
- [chat/text-selection-menu.tsx](../src/components/chat/text-selection-menu.tsx)
- [chat/thought-trace.tsx](../src/components/chat/thought-trace.tsx)

### community

- [community/community-card.tsx](../src/components/community/community-card.tsx)

### debug

- [debug/profiler.tsx](../src/components/debug/profiler.tsx)

### feedback

- [feedback/FeedbackBadge.tsx](../src/components/feedback/FeedbackBadge.tsx)
- [feedback/FeedbackCards.tsx](../src/components/feedback/FeedbackCards.tsx)
- [feedback/FeedbackForm.tsx](../src/components/feedback/FeedbackForm.tsx)

### home

- [home/faq-section.tsx](../src/components/home/faq-section.tsx)
- [home/process-step.tsx](../src/components/home/process-step.tsx)
- [home/quick-start-grid.tsx](../src/components/home/quick-start-grid.tsx)
- [home/recent-maps.tsx](../src/components/home/recent-maps.tsx)
- [home/section-container.tsx](../src/components/home/section-container.tsx)
- [home/source-type-cards.tsx](../src/components/home/source-type-cards.tsx)
- [home/stats-counter.tsx](../src/components/home/stats-counter.tsx)

### loading

- [loading/neural-loader.tsx](../src/components/loading/neural-loader.tsx)

### mind-map

- [mind-map/MultiSourceInput.tsx](../src/components/mind-map/MultiSourceInput.tsx)
- [mind-map/SourcePillList.tsx](../src/components/mind-map/SourcePillList.tsx)
- [mind-map/compare-view.tsx](../src/components/mind-map/compare-view.tsx)
- [mind-map/comparison-history-dialog.tsx](../src/components/mind-map/comparison-history-dialog.tsx)
- [mind-map/composer-styles.ts](../src/components/mind-map/composer-styles.ts)
- [mind-map/depth-badge.tsx](../src/components/mind-map/depth-badge.tsx)
- [mind-map/explanation-dialog.tsx](../src/components/mind-map/explanation-dialog.tsx)
- [mind-map/image-generation-dialog.tsx](../src/components/mind-map/image-generation-dialog.tsx)
- [mind-map/insight-card.tsx](../src/components/mind-map/insight-card.tsx)
- [mind-map/leaf-node-card.tsx](../src/components/mind-map/leaf-node-card.tsx)
- [mind-map/mind-map-accordion.tsx](../src/components/mind-map/mind-map-accordion.tsx)
- [mind-map/mind-map-toolbar.tsx](../src/components/mind-map/mind-map-toolbar.tsx)
- [mind-map/mind-map-tree-view.tsx](../src/components/mind-map/mind-map-tree-view.tsx)
- [mind-map/mindflow-minimap.tsx](../src/components/mind-map/mindflow-minimap.tsx)
- [mind-map/mode-badge.tsx](../src/components/mind-map/mode-badge.tsx)
- [mind-map/source-badge.tsx](../src/components/mind-map/source-badge.tsx)
- [mind-map/topic-header.tsx](../src/components/mind-map/topic-header.tsx)

### seo

- [seo/structured-data.tsx](../src/components/seo/structured-data.tsx)

### ui

- [ui/accordion.tsx](../src/components/ui/accordion.tsx)
- [ui/alert-dialog.tsx](../src/components/ui/alert-dialog.tsx)
- [ui/avatar.tsx](../src/components/ui/avatar.tsx)
- [ui/badge.tsx](../src/components/ui/badge.tsx)
- [ui/button.tsx](../src/components/ui/button.tsx)
- [ui/card.tsx](../src/components/ui/card.tsx)
- [ui/checkbox.tsx](../src/components/ui/checkbox.tsx)
- [ui/dialog.tsx](../src/components/ui/dialog.tsx)
- [ui/dropdown-menu.tsx](../src/components/ui/dropdown-menu.tsx)
- [ui/input.tsx](../src/components/ui/input.tsx)
- [ui/label.tsx](../src/components/ui/label.tsx)
- [ui/scroll-area.tsx](../src/components/ui/scroll-area.tsx)
- [ui/select.tsx](../src/components/ui/select.tsx)
- [ui/separator.tsx](../src/components/ui/separator.tsx)
- [ui/sheet.tsx](../src/components/ui/sheet.tsx)
- [ui/skeleton.tsx](../src/components/ui/skeleton.tsx)
- [ui/tabs.tsx](../src/components/ui/tabs.tsx)
- [ui/text-overflow-tooltip.tsx](../src/components/ui/text-overflow-tooltip.tsx)
- [ui/textarea.tsx](../src/components/ui/textarea.tsx)
- [ui/toast.tsx](../src/components/ui/toast.tsx)
- [ui/toaster.tsx](../src/components/ui/toaster.tsx)
- [ui/tooltip.tsx](../src/components/ui/tooltip.tsx)
- [ui/use-reduced-motion.ts](../src/components/ui/use-reduced-motion.ts)
