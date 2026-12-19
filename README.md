# AptitudeIQ — monitored assessment portal

A redesigned React + Express website built from the supplied AptitudeIQ project. It opens with sign-in, then takes a student through subject selection, duration, device checks, a timed exam, and a saved result with answer explanations.

## Exam format and hosted storage

Self-paced challenges and live mock exams offer 10-, 15-, 20-, 30-, 45-, and 60-minute sessions with 10, 15, 20, 30, 30, and 30 questions, respectively. GATE challenges use practice tracks with MCQ, MSQ and numerical questions where applicable. Questions are generated and independently checked in batches before the exam begins.

For local Windows setup, run `START-WINDOWS.cmd` with Node.js 24 installed. For persistent data on Render, keep `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` in the service's Environment settings. Local runs without those variables use SQLite under `.runtime_data` or the configured `DATA_DIR`.

## Start on Windows

1. Install **Node.js 24 LTS** from https://nodejs.org if needed.
2. Extract the entire ZIP to a normal folder. Double-click **START-WINDOWS.cmd**.
3. Open **http://localhost:3000** in current Chrome, Edge, or Brave. Keep the command window open.
4. Choose **Create account**, enter a name, email, password and private recovery PIN, and accept the privacy notice. No demo credentials are preloaded.

First launch installs dependencies and needs internet. Later launches use the installed dependencies. The bundled face model and WASM runtime are served locally; camera inference does not use an external CDN. Fonts use Google Fonts with system font fallbacks.

Alternatively:

```powershell
npm ci
npm run build
npm start
```

For development use `npm run dev`. Check code with `npm run lint` and `npm test`.

## Exam flow

- Sign in → choose quantitative aptitude, logical reasoning, puzzles, verbal ability or a mixed assessment.
- Choose **10, 15, 20, 30, 45 or 60 minutes**. Click **Generate test**.
- Enable the camera and microphone. Allow the browser permission request. Use good lighting and a quiet room. Select an appropriate noise threshold and wait for **Face detected**.
- Read and consent to the monitoring rules. Click **Start assessment** while looking straight at the screen. The page enters fullscreen and calibrates head direction.
- Answer questions, navigate freely, flag questions and submit. Answers save after edits and every five seconds. The timer continues while warning dialogs are open.
- On the third warning the server ends the exam and returns the saved result. Time expiry also ends the exam. Results include score, correct answers, explanations and the monitoring log. **My assessments** contains past results and active exams to resume after a reload.

Questions are randomly assembled from the original curated bank, plus 30 template-based puzzle questions. They are not invented by an LLM. Answer keys remain on the server until submission. A mixed test uses quantitative, reasoning and verbal questions. Question count is up to one per scheduled minute, capped at 30 and by the available subject pool.

## What monitoring detects

- One face disappearing, multiple faces, or head direction changing roughly 29° horizontally or 26° vertically from calibration for 3.5 seconds.
- Microphone volume above the selected RMS threshold for 2.5 seconds. This measures sustained sound, not speech content or speaker identity.
- Tab visibility changes, window focus loss, exiting fullscreen or disconnecting a device.
- An eight-second client cooldown prevents simultaneous signals from generating a burst of warnings. A continuing incident can generate another warning after the cooldown. The third recorded warning submits the exam, rather than allowing a fourth incident.

Camera/microphone streams are analyzed in memory on the student's device and stopped on submission or leaving the device-check flow. No audio, video or facial landmarks are uploaded or stored. The server stores answers, results, warning types and timestamps. A disconnected monitoring device blocks answering until reconnected and recalibrated; the timer continues.

This is a coursework prototype, not a secure examination browser. Head direction is not eye gaze; ambient sound, lighting and device conditions can cause false alerts. It cannot establish cheating, detect every external device, or prevent a technically skilled user from modifying their browser/client. An instructor should review alerts before making academic decisions. Use a dedicated exam device/browser and stable internet for demonstrations. A network outage can delay warning delivery or result display; unsynced recent answers can be lost. Do not use it as the sole basis for consequential assessment decisions.

## Enable actual AI feedback

Scoring is deterministic answer-key evaluation and works immediately. The **Generate AI feedback** button calls an actual configured AI provider on the server for personalized strengths, improvement topics and a practice plan. There are no fake AI results.

Copy `.env.example` to `.env`, enter a valid server-side key, and restart the server. Groq is the first provider by default; the original server also supports Gemini, OpenRouter and Mistral. Set the matching model environment variable to a model available in your provider account. Keys must never go in React code.

```dotenv
GROQ_API_KEY=your_real_key_here
GROQ_MODEL=openai/gpt-oss-120b
```

AI feedback sends question text, submitted answers, correct answers and the score to your chosen provider; it does not send recordings or monitoring logs. Provider usage may cost money. Without a key, the page clearly reports that AI coaching is unavailable while retaining all scores and explanations. No live provider call was tested with a paid key.

## Data and deployment

Accounts and results are stored in `.runtime_data/aptitudeiq_web.db`, created automatically. The download excludes the original supplied databases and all test accounts. `DATA_DIR` can point to persistent storage. Back it up if results matter. Passwords and recovery PINs use the original salted scrypt hashing; sessions use the original HTTP-only cookie flow and session tokens.

Use **HTTPS** for a hosted site; browsers allow camera/microphone on localhost for local development. A shared deployment needs a persistent Node server, persistent storage, HTTPS, operational authentication protections (rate limits, recovery hardening), data retention controls and an instructor review process. The bundled SQLite database suits a local demonstration/small single-server deployment. `PORT` defaults to 3000. This delivery has not been published to an internet host.

## Verification

- `npm run lint`: TypeScript check.
- `npm test`: original API checks plus new authenticated exam lifecycle tests, private answer keys, ownership isolation, deadline/resume behavior, autosave, duplicate-warning safety, three-warning termination and late-answer rejection.
- `npm run build`: production Vite bundle.
- Camera inference, microphone thresholds and real head turns need hands-on verification on the presentation laptop. Browser preview automation was unavailable in this environment, so these have not been certified end to end.

MediaPipe API documentation: https://developers.google.com/edge/api/mediapipe/js/tasks-vision.facelandmarker
Bundled runtime/model attribution is in `public/models/NOTICE.md` and the accompanying license files.
