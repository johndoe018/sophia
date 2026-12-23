# Group and course administration

Only course administrators should handle imports, invitation codes or answer keys. Confirm the lecturer permits the group’s use. Share neither the bank nor the original slides in the repository.

## Issue or rotate an invitation

Run `node scripts/invite.mjs` locally. It generates a random code in a new private text file and writes paired SQL containing only its digest. Run that SQL once in the Supabase SQL Editor. The default permits 100 joins for 90 days. Change these values in the SQL before applying if appropriate. Send just the website address and code privately to authorised students. New students choose a name and whether to rank. Existing members do not need a new code.

To revoke all outstanding invitations for the group, run the first statement below. Current memberships remain. The second statement changes the group’s mastery target.

```sql
update private.group_invites set remaining=0
where group_id=(select id from private.study_groups where name='Study group');
update private.study_groups set target=750 where name='Study group';
```

The app permits one group per account, six invitation checks per 15 minutes, 60 session starts per hour and 180 API requests per minute per account. Supabase also enforces provider limits. Use an account's profile menu for personal data deletion. An account delete cascades to study records, attempts, rewards and membership.

## Add or correct a lecture

1. Keep the administrator archive in a private location. Restore `private/bank.json` under the project root and save a timestamped backup. A public Git clone deliberately excludes it.
2. Read the new file in order, including title pages. Check diagrams and image-only text against rendered pages. Map important claims, alternative interpretations and overlaps. Flag contradictions in the private audit. Leave ambiguous prompts out.
3. Append a topic with a permanent ID, unique lecture number, short name, original source filename and page count. Assign every new question a fresh ID such as L14-001. Record the matching topic ID and lecture, prompt, four or five distinct options with unique UUIDs, one matching answer UUID, difficulty (easy, medium, difficult), explanation, source, one-based page number and a word or short phrase from that page as anchor. Use `crypto.randomUUID()` for each new option. Preserve existing IDs when editing text. For bilingual content, include `promptKk`, `explanationKk` and a `labelKk` for each option in the same record. Five-choice items require all three. Keep the answer UUID shared across languages. Store provenance and key-page references privately.
4. For source verification, prepare a private JSON object keyed by lecture number. Each value contains `file` and `slides`, an ordered array of extracted page strings with OCR for image text. Run `npm run bank -- private/sources.json`. This checks structure and the anchor on each cited page. Running `npm run bank` without a source index checks structure only. Read each answer and its distractors against the cited evidence before importing.
5. Run the resulting `private/import.sql` in the Supabase SQL Editor as the project owner. It uses one transaction. The same IDs can be imported again without multiplying records. Review counts and test a session before distributing an update. Keep a private versioned copy of the bank and audit. No frontend redeploy is needed.
6. For materially different content or a change of answer key, issue a new question ID and fresh IDs for every option. Retire the old one with `update private.questions set active=false where id='OLD-ID';` after adding its replacement with a distinct prompt. Omitting an item from an import does not delete or retire it. Retired items stay available in already assigned sessions and in history. Topic mastery uses active items. Leaderboard mastery, XP and the cumulative goal include historical achievements.

The bank validator checks format and source location. Subject review is necessary for correctness and educational quality.
