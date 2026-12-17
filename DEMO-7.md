# AptitudeIQ 7.0 demo

Use Node.js 24 LTS. Extract the whole project and run START-WINDOWS.cmd. Initial installation needs internet. For a merge, stop the old server, back up your project and database, then copy the contents into the existing project. Keep your .env and data directory. New SQLite tables are created automatically on startup. Restart with START-WINDOWS.cmd.

## Teacher access

On the administrator computer run SETUP-TEACHER.cmd once, privately. It generates TEACHER_VERIFICATION_CODE in .env if absent. Restart START-WINDOWS.cmd. Keep the server folder and .env private. Students should use the hosted site, not the administrator machine or a copy of its configuration.

All accounts start as students unless verified. Open Teacher verification on signup or sign-in and enter the private code once. A successful upgrade signs out other sessions and removes student class membership. Existing classroom owners regain access after verification. Teacher password reset needs the current code and recovery PIN. Keep classroom invitation codes separate from the faculty code.

Anyone with the shared faculty code can verify an account. Rotate it by replacing its value in .env with a fresh random value of at least 20 characters and restarting. Rotation does not revoke previously verified accounts.

## Classroom demonstration

1. In a teacher account open Teacher dashboard, create a class, and assign a 10 minute Spatial GATE challenge. Copy the class code.
2. In a separate browser profile sign in as a student. Open Learning lab, read the sharing notice and enter the code under My class. Start the assigned challenge. Keep the assigned track and duration. The class matches submitted attempts by track, duration and start time since assignment. The newest assignment replaces the old one.
3. Complete the normal device check. Answer several questions, navigate away and return to change one answer. Allow a save between changes. Submit. Compare correct count with net marks. MCQs can lose one third of a mark. MSQs require the exact set and numerical answers require a number. All items are worth one mark. GATE uses original AI-generated exercises. The setup screen links to official past papers and answer keys.
4. Expand Exam replay. Review a missed question and choose a cause. Open Learning lab to see the recorded patterns and self-reported causes. Optional AI feedback on the results page uses the configured provider and sends question and answer data when requested.
5. Try AI Question Mutation in Learning Lab. Select a concept and generate a numerical exercise. A correct answer advances the level. Offline formula drills are also available. Practice exercises do not affect classroom results.
6. Reopen Teacher dashboard to refresh results. Review the heatmap and warnings, then export CSV. Only verified teachers can own a classroom. Joining is voluntary and shares results for all assessments started while enrolled. Leaving removes live access. Previously exported reports remain with the class owner.

## Reading the estimates

The Digital Twin uses 65% difficulty-weighted accuracy (0.85 easy, 1 medium, 1.15 hard) and 35% accuracy on the most recent five questions per topic. Skips count as misses. Trend compares two groups of five. Delayed accuracy covers returns after at least 24 hours. The estimate is descriptive and has not been validated as a GATE score predictor.

Replay starts with new attempts only. Server save timestamps include idle time and network delays. Fast edits can be combined. The event log caps intermediate updates at 3,000 per attempt. Signals cannot establish intent or diagnose the reason for an error.

## Developer checks

Run npm run lint, npm test and npm run build.



## AI-generated challenges

Set one supported provider key in the server .env file and restart. Every challenge category uses AI. Quantitative Aptitude, Logical Reasoning, Puzzles, Verbal Ability and focused GATE tracks generate 6 questions. Complete Aptitude Test and GATE Mixed generate 10. Negative marking is available on GATE MCQs. An author proposes each question and a separate call solves it with no access to the proposed answer. When multiple providers are available, the portal tries a different provider for review. A failed or inconsistent set is rejected before the device check. The timed attempt stores its question text and answer keys so students can resume and review that exact set. All new dashboard challenges need an online provider. Model agreement can still be wrong.

Use the official GATE papers and answer keys link for actual past papers. Generated challenges follow the subject areas and practice formats. They contain original problems.

## Live Mock Exams

1. Sign in as a verified teacher and open Live Mock Exams. Choose a category and duration, then create a room. The portal generates and checks one common question set using a configured LLM.
2. Share the room code. In separate student accounts, open the same section and join before the teacher starts. The teacher controls the common timer and can end the mock early.
3. Students must grant camera and microphone permission, calibrate with one face visible, enter fullscreen and connect to the teacher before accessing questions. Live video goes directly to the teacher. Microphone analysis runs locally and only sends noise alerts. No media is recorded. The third warning submits saved answers. The room shows readiness, progress and incident types.
4. At the deadline or when the teacher ends the room, students can read results and worked solutions. The teacher can review each student's submitted answers and leave feedback.
5. For a local demo use two browser profiles on localhost, with one student profile sharing the camera. On separate machines use a trusted HTTPS deployment. This package uses direct WebRTC connections. Networks that block the connection may need a TURN relay before camera supervision works reliably. A failed camera connection blocks the student from accessing exam questions.

The new rooms and results are saved in SQLite. Live mocks appear in Live Mock Exams.

## Ask AptitudeIQ

Sign in and select Ask AptitudeIQ at the bottom right of your workspace. Type or paste an aptitude or math question, then press Enter or select Send. Use Shift+Enter to add a line. You can ask follow-up questions in the same conversation. The chat uses the existing provider key in the server .env file and can show which study notes were consulted. Conversations stay in the current page session. The button is hidden in assessment setup, device checks, active assessments and Live Mock Exams. This chat accepts text.
