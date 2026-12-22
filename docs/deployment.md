# Deployment and authentication

## Supabase Free

For a new installation, choose an unused Free project. Apply SQL files in `supabase/migrations` in numerical order through the Supabase SQL Editor once. On an existing deployment check migration history first. The scripts assume the standard Supabase Auth tables and the anon and authenticated roles. Keep only public application endpoints exposed through PostgREST. Never add the private schema to exposed schemas.

For a fresh database run the following once in the SQL Editor.

```sql
insert into private.study_groups(name,target) values ('Study group',500);
```

Use the [maintenance guide](maintenance.md) to import an authorised bank and issue a code. Check the counts before inviting members.

## Vercel Hobby

1. In Vercel, create or select the project on the Hobby team. Under Settings → Git, connect the GitHub repository. If asked, authorise the Vercel GitHub app for this repository only. Leave the production branch set to main. Use the existing project when it has already been deployed.
2. Choose Vite, Node 24.x, project root, build command `npm run build` and output directory `dist`. The versioned Vercel configuration supplies SPA fallback and response headers. Use the Vercel HTTPS production domain.
3. Under Settings → Environment Variables set `VITE_SUPABASE_URL` to the Supabase project URL and `VITE_SUPABASE_PUBLISHABLE_KEY` to its publishable key. These values are browser-visible. Keep every privileged credential out of Vite. Redeploy after changing them.
4. Confirm the production alias opens without a Vercel login and a direct request for /practice loads the app. Check the next approved main commit appears in Deployments. Until Git is linked, push alone does not deploy.

## Google OAuth

1. In Google Cloud, select a project. Open Google Auth Platform. Set branding to Sophia, supply the owner’s support and developer contacts, and choose an External audience for students across Google domains. Use only identity scopes. During Testing, add the participating addresses in Audience → Test users. Review Google's publishing requirements before expanding access.
2. Open Clients → Create client → Web application. Under Authorised redirect URIs add `https://PROJECT_REF.supabase.co/auth/v1/callback`. Use the Supabase provider screen’s actual callback. Enter the production origin under Authorised JavaScript origins if requested.
3. In Supabase → Authentication → Sign In / Providers → Google, enable the provider, paste the client ID and secret directly, and save. Do not put the Google secret in the repository, terminal, browser bundle or chat.
4. In Supabase → Authentication → URL Configuration, set Site URL to the production HTTPS origin. Add the same origin followed by `/auth/callback` to Redirect URLs. Add only exact trusted development callbacks to a development project. Keep anonymous login disabled. Turn off unused providers for a Google-only deployment.
5. Verify from a clean browser. Sign in, complete onboarding with an administrator-issued code and check that a second sign-in restores progress. Test with two authorised Google accounts, opt out, verify the other account's rankings and then delete the test profiles. Real sign-in requires account-owner access.

## Free usage

The design uses static files on Hobby and one Supabase Free project. There is no custom domain, metered AI or application polling. Monitor storage, outgoing traffic and active users in the provider dashboards. Free projects can pause or hit quotas. Keep periodic private backups. Stay within Hobby terms for personal, non-commercial use.
