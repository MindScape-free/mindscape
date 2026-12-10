# User onboarding

## First successful map

1. Open Home. Choose **Create Map** for one topic or source, or sign in to use **Combine Sources** with one or several inputs.
2. Enter a topic, paste a supported link, or attach a file that the selected mode accepts. With Combine Sources, a single topic or link can be submitted directly. When adding sources, wait for extraction and remove or replace failed items before generating.
3. Generate. Canvas opens the result when the selected flow succeeds. Explore the outline or connected branches, open an explanation, or try a quiz or node Q&A.
4. Sign in for account-based saving and features that require a verified session. An eligible, unexpired guest draft can be imported as a private map in the same browser. Use **Save guest maps to Library** if needed. Check Library to confirm the account copy.

## Where users go next

| Need | Current destination |
| --- | --- |
| Connect an AI provider or change a key | Profile → AI Lab |
| Change default Canvas view, map depth, AI style, or output language | Profile → Preferences |
| Reopen or export a saved map | Library → map or Quick Details |
| Share with a link vs publish publicly | Use separate Share Link and Publish to Community actions |
| Report a problem | Feedback |
| Find troubleshooting steps | Help Center, or product help on the relevant page |

Implementation: [Home composer](../src/app/HomeClient.tsx), [onboarding wizard](../src/components/onboarding-wizard.tsx), [guest storage](../src/lib/ghost-storage.ts), [Canvas](../src/app/canvas/CanvasClient.tsx), and [canonical FAQs](../src/data/faq.ts). This is a source walkthrough, not measured conversion or timing data.
