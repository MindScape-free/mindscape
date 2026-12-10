# Page-by-page walkthrough

| Route or surface | Current behavior | Source |
| --- | --- | --- |
| `/` Home | Start with **Create Map**, or sign in to use **Combine Sources** with a single input or several. New comparisons are retired. | [HomeClient](../src/app/HomeClient.tsx), [guest actions](../src/app/ghost-actions.ts) |
| `/canvas` Canvas | Generate, open, explore, study, and save a map. Explore View and Branch View, a separate chat panel, node Q&A, quizzes, and Canvas FAQ for product help. The signed-out tour uses sample data only. | [CanvasClient](../src/app/canvas/CanvasClient.tsx), [router](../src/hooks/use-mind-map-router.ts) |
| `/library` Library | Signed-in user maps, quick details, Knowledge Pack PDF, sharing and deletion. Search and sort operate on the loaded recent top-level maps; the initial query is limited to 50. | [LibraryClient](../src/app/library/LibraryClient.tsx) |
| `/community` Community | Browse published maps, filter their displayed list, and open a map in Canvas. Signed-in users can choose **Make a copy** on supported public maps to edit their own copy. | [CommunityClient](../src/app/community/CommunityClient.tsx), [community actions](../src/app/actions/community.ts) |
| `/profile` Profile | Dashboard shows the full stats and analytics cards, achievements, a monthly activity calendar, and a paginated map index including sub-maps, with saved source details. AI Lab manages provider keys and text models. Preferences sets defaults for Home and Canvas. Security handles password reset, current-device sign-out, and account support. | [Profile page](../src/app/profile/page.tsx) |
| `/login`, `/signup`, `/auth/callback`, `/auth/reset-password` | Authentication entry points and completion. | [App routes](../src/app), [auth context](../src/lib/auth-context.tsx) |
| `/faq` and `/feedback` | Help Center and feedback. Site help content is separate from map-generated study content. | [FAQ data](../src/data/faq.ts), [Feedback](../src/app/feedback/FeedbackClient.tsx) |
| `/admin` | Restricted overview, user, activity, and feedback tools. | [admin page](../src/app/admin/page.tsx), [API reference](API_REFERENCE.md) |
| `/about`, `/changelog`, `/use-cases/*` | Product information, changelog, and examples. | [App routes](../src/app) |

Use a map ID to reopen a signed-in map from the Library; shared and published map URLs are distinct and not an editing shortcut. For provider or source troubleshooting, start with [the current FAQ copy](../src/data/faq.ts).
