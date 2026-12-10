# MindScape website blueprint

Use this as a map of the shipped source, not a roadmap or a list of live production entitlements.

| Flow | Entry and result | Details |
| --- | --- | --- |
| Create | Home → Canvas | Create Map for one topic or source, or Combine Sources for one or more inputs. Existing comparison maps remain readable. [Walkthrough](PAGE_WISE_WALKTHROUGH.md) |
| Explore and study | Canvas → Explore or Branch View, explanations, quizzes, node Q&A, and separate chat | Tools for the current map; some require a session. [Architecture](ARCHITECTURE.md) |
| Keep work | Canvas → signed-in Library | Save, reopen, and export supported maps. Guest storage is browser-local. [Onboarding](ONBOARDING_FLOW.md) |
| Share | Canvas or Library → unlisted link or Community listing | Different visibility and ownership rules. [Security notes](SECURITY_AUDIT.md) |
| Configure | Profile → AI Lab, Preferences, Security | Provider connections, defaults, and account controls. [Onboarding](DEVELOPER_ONBOARDING.md) |
| Operate | Admin → reporting and management | Restricted UI, API, and database aggregation. [Admin data flow](ADMIN_DATA_FLOW.md) |
| Get help | Help Center or Feedback | [FAQ source](../src/data/faq.ts) and [feedback page](../src/app/feedback/FeedbackClient.tsx). |

For concrete request methods, SQL, and runtime settings use the [API reference](API_REFERENCE.md), [database dictionary](DATABASE_DICTIONARY.md), and [deployment handbook](DEPLOYMENT_HANDBOOK.md). The [roadmap](IMPROVEMENT_ROADMAP.md) separates verified behavior from proposed work.
