# First-visit UX audit and experiment plan

> Historical walkthrough. The Water Cycle sample described below has since been replaced by the [MindScape Canvas tour](MINDSCAPE_CANVAS_TOUR.md). Compare was available when this report was written and is now retired for new maps. The original observations remain below.

## Scope and method

- Tested the local MindScape build as a signed-out visitor, on a fresh loopback origin. I did not use the source code to decide what to click first.
- First pass: Home (including the update dialog), Home FAQ, Library, Community, Compare Topics, and Combine Sources. Then I submitted the suggested comparison to see what actually happened. I did not submit a signup, upload a private file, or run live AI generation against a potentially billable provider.
- Second pass: traced the behavior in the current source, applied the changes below, and kept authenticated generation and provider selection out of scope. This is one scripted evaluation, not evidence about how many real users have the same difficulties.

## What happened and what changed

| Journey | Observed or traced before | Change |
| --- | --- | --- |
| First landing | A changelog about the admin suite, FAQs, and quick-start categories opened over the site before I could use the form. | First visits and signed-out visits no longer auto-open it. Updates remain in the notification menu. Returning signed-in visitors who have seen an older version can still get the update. |
| Understanding the product | The headline gave a clear purpose. The first visible action was a disabled Generate button until I typed. The useful answer to “Do I need an account?” was further down the page. | Home now says a guest can try a basic map and links to an interactive sample beside the form. |
| Low-risk first success | Quick-start topics promised instant generation and created a request; there was no labeled, provider-independent sample beside the composer. | The Water Cycle sample has real expandable tree branches, node details, and a reading alternative. It does not call a generation provider or use quota. The topic suggestions no longer promise instant output. |
| Compare | The interface gave me “Both sides ready,” then sent me to Canvas, which asked for sign-in or an API key **after** I submitted. | Guest visitors see the sign-in requirement before any input. The sign-in action opens the existing dialog without navigating to the error page. |
| Combine Sources | I could reach a source entry form with a technical AI provider selector as a guest. Source inspection confirmed that the generation action requires authentication. I did not submit data to test that restriction. | The mode now explains that an account is required before it accepts files or input. Guests can return to Create Map in one click. |
| Returning to a guest map | Library asked for sign-in. Code inspection showed the Home resume link went to a bare Canvas URL, without identifying the saved local map. | Home and Library can now open the latest available guest map in that browser; a fresh Library visitor instead gets the sample or sign-in. Guest storage is temporary, not an account backup. |
| Error recovery | The reproduced guest Compare error sent the visitor toward provider settings before explaining the account boundary. The guest path previously provided no provider-free sample on the Canvas failure screen. | Comparison and combining expose the account boundary on Home. Guest Canvas errors offer the sample as a fallback. |
| Trust and cost | Home said files were processed safely in the browser and asserted they were never used to train AI. The application forwards relevant content to an AI provider. Guest limit copy also promised unlimited access after signing up. | The source section explains the provider transfer and advises against uploading sensitive files. Limit copy no longer promises unlimited access. |

## Repeatable experiment

Use a fresh browser profile or new test origin per run. Do not coach the person before they start. Run on desktop and a 390px phone viewport. For a human study, use the same tasks for each participant and record their actual words separately from the evaluator's notes.

| Task | Start and goal | Record |
| --- | --- | --- |
| Find value without commitment | From Home, “Show me what this makes.” Open the sample, explain one branch, and return to Home. | First click, time to first usable interaction, account prompts, whether the visitor distinguishes the sample from live generation. |
| Try a personal topic | As a guest, create a map for a benign, unfamiliar topic. Use a known permitted free provider in staging, or stub generation and mark the run simulated. | Submit-to-visible-map latency, rate-limit or provider errors separately, whether recovery offers a meaningful next step. |
| Try Combine Sources | As a guest, check the sign-in requirement before entering data. Then with a test account, try one public synthetic source and repeat with several, including a source that fails. | Whether the account requirement was visible before input; navigation, cancellation, upload and retry behavior. |
| Resume | Generate a guest map in a free-only staging run, leave Canvas, return through Home or Library, and try from a separate browser. | Same-browser resume, expired/missing-state messaging, and private import of an eligible unexpired draft after signup in the same browser. |
| Account handoff | With a throwaway staging account, sign in from an advanced mode and try to save a map. | Auth return destination, clarity of provider setup, time to first saved map, and whether anything was lost or had to be re-entered. |
| Trust and navigation | Find supported sources, the account requirement, and the help route. Repeat with keyboard and reduced motion. | Focus order, hidden controls, mobile clipping, and whether the visitor understands what is sent to a provider. |

**Measure outcomes, not clicks alone:** first useful map interaction, task completion, abandon point, sign-in intent, time to first saved map, and provider failure rate. Break out provider errors from UX abandonment. Do not split-test until the core paths are working. Compare the baseline and revised flows with fresh visitors before adding more onboarding.

**Still to verify in a free-only staging run:** live guest generation with actual provider limits, signup/OAuth, first signed-in map and save, persistence across reload/expiry, and which provider failures users see. No conclusion about production conversion or speed follows from this local walkthrough.


## Verification of the revised build

- On a new signed-out origin, Home opened without the update modal and showed the sample link beside the guest hint.
- Compare and Combine showed sign-in before any input, with no redirect to Canvas. Keyboard navigation reached both tabs.
- I followed Home’s sample link, expanded Surface water, and opened Sunlight. The detail dialog showed the explanation. The sample fit a 390px viewport without page-level horizontal overflow.
- The local production build, documentation check, and selected Home, FAQ, and map test suites passed. The sample was exercised in a real browser; the guest resume lookup was changed in code, but I did not create a new live guest map to retest the entire resume path.
