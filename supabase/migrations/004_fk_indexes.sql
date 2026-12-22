create index attempt_session_owner on private.question_attempts(uid,session_id);
create index answer_choice on private.private_answer_keys(question,answer);
