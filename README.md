# Sophia

Think. Practise. Master.

A mobile-first philosophy revision app for one invited study group. React, TypeScript and Vite serve the client. Supabase Auth verifies the student. PostgreSQL assigns questions, checks answers, saves progress and ranks group members.

- [Setup and deployment](docs/deployment.md)
- [Private import and maintenance](docs/maintenance.md)
- [Question count and validation](docs/validation.md)
- [Test procedures](docs/testing.md)

## Local development

Use Node 24 and npm. Run `npm ci`, copy `.env.example` to `.env.local` and supply a development project's URL and publishable key. Prepare Supabase using the deployment guide. Run `npm run dev` and use the origin printed by Vite. Register its exact callback URL for development.

Run `npm run typecheck`, `npm run lint`, `npm test` and `npm run build` before deploying. The static output is in `dist`. Integration tests require a disposable local PostgreSQL database.

## How study sessions work

1. A verified account exchanges a valid group invitation for membership. The join form preselects Show for the nickname and score on the group leaderboard. New members can select Hide before joining. The profile form opens with the saved choice. Members can change their nickname or visibility, log out or permanently delete their account through their avatar.
2. Each session stores a unique question list and shuffled option IDs. Mixed practice prioritises unmastered items. A topic session covers the whole topic. Resume an open session from Dashboard or Practice.
3. Jump to any number in the top row or open **All questions** for the full grid. You can skip ahead and return to a gap. The progress bar counts answered cards. The server records an answer once and returns feedback only for that question. Reopening it shows the original answer and explanation. **Next unanswered** wraps around skipped items. Answer every question to finish, then select **Review answers** to revisit the session. If a network failure hides a result, refresh saved state.
4. The first correct answer to a new question masters it. A miss resets recovery. One subsequent correct answer moves the question to Learning. To finish, answer correctly in a separate mistake review or retry. A further miss restarts recovery.
5. First correct earns 10 XP once. Completed recovery earns 15 XP once. A repeat cycle earns nothing further. All-time ranking uses XP, current mastery, account creation time and a stable internal identifier. Other users see nickname, rank, XP and mastery only. The group goal counts each member’s first mastery of each question once, including private members. Deleting an account removes its contribution.

## Separate practice sets

On Practice, each collection groups independent sets above Mixed practice. Select a set to start or resume it. Each set keeps the source question numbers and choice order. Mistakes, accuracy, XP and review work across both lectures and sets. Mixed practice and the lecture mastery total cover lectures only.

An administrator can import one validated bank per set with `private.import_practice_set(bank, group_label)`. Use a unique topic ID and number, with one topic per bank. Set the page count to the number of questions and use the source question number as the page, starting at 1. Supply the questions and choices in their original order. Use the same collection label for related sets. Keep source files and imports out of Git.

## Appearance

New accounts start in Light. Open **Your profile → Appearance** to preview Light or Dark. Closing the dialog without saving discards the preview. **Save changes** stores the choice with the account so other devices pick it up when the profile loads. The browser also remembers the last saved palette for the sign-in and loading screens.

**Your profile → Highlight correct answers** starts on for all accounts. A gray row identifies the correct choice before a student answers. Turn it off and select **Save changes** to practise without hints. Switching between English and Kazakh preserves the highlighted choice. Displaying a hint or changing questions never submits an answer. Both study settings use the same XP and mastery rules.

## Owner dashboard

The owner opens **Your profile → Admin dashboard** or visits `/admin`. The dashboard counts verified accounts across the site and shows membership, leaderboard visibility, remaining valid invitation uses and study activity for the owner’s group. Active today counts distinct members who submitted an answer since midnight in Almaty. Accuracy includes practice and review attempts. A lecture appears in the difficulty list after five distinct group members have answered questions in it.

The overview contains only aggregate results. **Group members → Show members** makes a separate owner-only request. It matches nicknames to Supabase account display names by Auth UUID within the owner’s group. The directory shows leaderboard places for ranked members and marks others as hidden. Names come from profile metadata and may be edited by the account holder. The response omits UUIDs, email addresses, scores and answer history. Closing the list clears the directory from the page. Search and filtering run in memory.

On a new installation, access starts disabled. Once the owner joins, independently verify their account in Supabase Authentication. In a privileged database session, insert that account’s Auth UUID into `private.app_owner(uid)`. The database allows one owner. Deleting the membership revokes access. Display names, invitation codes and leaderboard settings never grant access. Keep the assignment out of migrations and client code.

## Privacy boundary

Only the invoker function `public.study` is exposed. It calls an authenticated dispatcher with a fixed search path. All app tables live in the unexposed `private` schema with row security, revoked client grants and no direct client writes. PostgreSQL checks answers and awards XP. With hints on, a member receives the correct choice’s position for the current card in their own session. With hints off, the server withholds that position. Explanations become available after submission. The numbered list receives only the result or unanswered status for each question. Never expose the private schema through the Data API. Every group on one installation shares its course catalogue. Use separate projects for unrelated courses.

Keep personal credentials, OAuth secrets, administrator keys, invite files, question imports and all course material outside version control. The public source contains no student accounts or lecture bank. No runtime AI service is used.
