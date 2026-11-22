# Project memory

## Product intent & audience

- Responsive educational web app for Polish primary school children (student-facing learning interface) plus an admin material editor with AI question generation.
- Admin users are non-technical educators; clarity, independence of editors, and speed are priorities.
- MVP built with vite-react.

## Brand personality & voice

- Admin UI labels are in Polish (e.g., "Strefa Nauki", "Metody nauki", "Polecane", "Materiał się zmienił").
- Tone: clear, educational, non-technical; statuses and validation messages written in Polish.
- Student-facing material must remain readable and is always included in published topics.

## Visual design & UX direction

- Admin topic editor organized into four labeled sections: A. Materiał źródłowy, B. Metody nauki, C. Osobne edytory dla każdej metody, D. Publikacja.
- Four learning methods with distinct color and Lucide icon: Fiszki, Quiz ABC, Dopasowywanie, Prawda / Fałsz.
- Method management cards show: color/icon, method name, item count, status, enable/disable toggle, open-editor action.
- Per-method independent editors (no shared/generic editor) with add/delete/duplicate/reorder, preview of student experience, Polish validation, and approve independently.
  - Flashcards: front/back, optional image/audio.
  - Quiz: question, four editable answers, one correct, optional explanation.
  - Matching: left/right pairs, optional images, uniqueness/unambiguity validation, shuffle for students.
  - True/False: statement, true/false selection, required explanation.
- Responsive layout; clear success/empty/error states; avoid fake saving and placeholder actions.
- Use `@/` path alias for imports; Tailwind CSS classes; Lucide React icons; no extra UI/icon packages unless explicitly required.

## Decisions, constraints & rationale

- Preserve existing routes, data, functionality, and Polish UI; changes are additive-only so old topics/activities/publications keep working.
- Activity states: `not_created`, `needs_review`, `approved`, `published`.
- Only approved and enabled activities are visible to students; publishing with zero activities is allowed (source material always visible).
- Source versioning: detect source material changes, mark affected activities as "Materiał się zmienił" / potentially outdated, never silently overwrite approved content, allow selective regeneration of selected items only.
- Regeneration requires confirmation; saved/generated content always lands in "Do sprawdzenia" (needs_review) first.
- Manual edits preserved unless admin explicitly approves replacement; no full regeneration on every edit.
- Published version stays accessible while edits are in progress; admin shows which methods are currently live to students.
- Student topic pages dynamically show only available learning methods.
- AI generation supports "Generate selected activities" plus per-method individual generation; methods can also be authored manually.

## Open questions & assumptions

- Assumption: quiz question editing remains in an AI review section rather than inline in the quiz editor (current implementation note).
- Assumption: optional image/audio fields are supported in data model but file upload/storage behavior is not specified.
- Unspecified: exact AI provider/service used for question generation.
- Unspecified: persistence/backend approach (local storage vs. server) beyond current routes/data preservation.
- Unspecified: accessibility requirements (e.g., WCAG level) beyond general responsiveness.