# AptitudeIQ Final Edition

## Start or upgrade

Use Node.js 24 or later. Extract the project and run START-WINDOWS.cmd. To upgrade an existing installation, stop its server, back up the folder and database, and merge the contents of this archive into it. Keep your existing .env and data directory. New SQLite tables are created on startup.

The landing page opens before sign-in. The Back and Forward buttons navigate inside the signed-in workspace. They are disabled during the device check, an active assessment, or while you are inside a Live Mock room. The release is a responsive website. Camera and microphone access needs localhost or trusted HTTPS. A phone browser must also support the required fullscreen workflow to take a monitored exam.

## Demo flow

1. Open the welcome page and choose Sign in.
2. Open Make It Fail and select The average-speed shortcut. Challenge the arithmetic mean, compute the real average (32 km/h), and choose equal travel times as the repair. Progress is saved and the distinct rematch unlocks after 24 hours.
3. For a classroom demo, sign in as a verified teacher, create a classroom in Teacher Dashboard, and have the student join it through Learning Lab. In Make It Fail, publish a case. The student can open the assigned round. Refresh the teacher view to show current completion totals.
4. After an ordinary assessment, its results can suggest a Make It Fail case when a missed question matches one of the available topics.
5. Follow DEMO-7.md for AI challenges and monitored live mocks. Make It Fail cases and scoring work without a provider key.

## When an AI quota is reached

Configure at least two provider keys on the server if you want automatic fallback. On a rate-limit or quota response the app cools that provider down for about two minutes and tries other configured providers. Cooling down does not reset a provider's own quota. If those providers are also limited or unavailable, the app shows an error. A new timed exam starts only after its questions are prepared and checked. Existing attempt history, scoring, study materials and Make It Fail remain available. Providers apply their own billing and limits to requests sent to their keys.

## Release checks

The production build and TypeScript checks passed. All 24 automated tests passed on six consecutive runs. They cover role and room access, exam scoring and monitoring, the Make It Fail workflow, and simulated provider fallback and quota exhaustion. Browser checks covered sign-in, workspace navigation, and Make It Fail at desktop and narrow phone widths. Provider quotas and camera behavior still depend on your keys, devices and network.
