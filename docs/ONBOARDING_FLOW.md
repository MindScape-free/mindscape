# User onboarding

## First successful map

1. Open Home. Choose **Create Map** for one topic or source, **Compare Topics** for two inputs, or **Combine Sources** for several inputs.
2. Enter a topic, paste a supported link, or attach a file that the selected mode accepts. For Combine Sources, check readiness before generating; only ready sources are merged.
3. Generate. Canvas opens the result when the selected flow succeeds. Explore a branch, open an explanation, or try a supported practice action.
4. Sign in for account-based saving and features that require a verified session. A guest map is stored in the current browser and is not proof that it is present in the Library.

## Where users go next

| Need | Current destination |
| --- | --- |
| Connect an AI provider or change a key | Profile → AI Lab |
| Change default output settings | Profile → Preferences |
| Reopen or export a saved map | Library → map or Quick Details |
| Share with a link vs publish publicly | Use separate Share Link and Publish to Community actions |
| Report a problem | Feedback |
| Find troubleshooting steps | Help Center, or product help on the relevant page |

Implementation: [Home composer](../src/app/HomeClient.tsx), [onboarding wizard](../src/components/onboarding-wizard.tsx), [guest storage](../src/lib/ghost-storage.ts), [Canvas](../src/app/canvas/CanvasClient.tsx), and [canonical FAQs](../src/data/faq.ts). This is a source walkthrough, not measured conversion or timing data.
