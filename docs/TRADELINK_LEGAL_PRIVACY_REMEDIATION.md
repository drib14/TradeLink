# TradeLink — Legal, Privacy, and Platform Safety Remediation

**Status:** Engineering and governance work plan; not a legal opinion, legal clearance, or proof of compliance.  
**Repository reviewed:** `drib14/TradeLink`  
**Review date:** 8 December 2026

## Important limitation

No code change, disclaimer, privacy notice, or terms of service can prevent every lawsuit or guarantee immunity. The actual operator, business model, university relationship, processing activities, and marketplace practices must be reviewed by a Philippine lawyer and privacy professional before public operation.

Do not publish this document as a substitute for user-facing legal terms. Do not claim TradeLink is "fully compliant" based on this work.

## Scope of this repository review

The repository includes a React/TypeScript student web app, a React/TypeScript admin app, an Express/Knex/MySQL API, Socket.IO messaging, a React Native mobile app, database schema/migrations, and project documentation.

This pass inspected selected high-risk files and paths, including:
- `server/src/services/ai.service.js`
- `server/src/services/storage.service.js`
- `server/src/middleware/csrfProtection.js`
- `server/src/middleware/upload.js`
- `server/src/routes/index.js`
- `server/src/controllers/admin/verification.controller.js`
- `server/src/controllers/listings.controller.js`
- `client/src/pages/TermsPrivacyPage.tsx`
- `admin/src/App.tsx`
- database migration/schema documentation and package manifests.

This is not yet a verified line-by-line audit of every file, every API route, every mobile screen, deployed environment variable, cloud account, or production database. No claim of complete security testing or legal compliance is made.

## Confirmed findings from inspected source

### 1. AI moderation fails open — high risk

In `server/src/services/ai.service.js`, `moderateListing()` previously treated an AI outage as `approved: true`, with a zero risk score. A malformed model response also defaulted to approved. This has been changed to fail closed and return a pending-human-review signal.

**Important remaining work:** the inspected listing creation path in `server/src/controllers/listings.controller.js` uses prohibited-keyword checks but does not call `moderateListing()`. Therefore this change hardens the AI service contract but does not itself make listing publication dependent on moderation. Integrate moderation into listing create/update flows, add a database-backed review status, and ensure public queries exclude pending/rejected listings before relying on this feature.

### 2. AI dispute output was framed as an arbitrator — high risk

The dispute summarization prompt previously called the model a "Neutral Grievance Arbitrator" and requested a concrete resolution. It now instructs the model to summarize only and defer outcomes to a human reviewer. The fallback no longer invents a campus office or prescribes a resolution.

**Remaining work:** confirm the admin UI labels and API consumers treat AI output as advisory only. Human moderators must review the underlying evidence and record reasons for decisions.

### 3. AI meetup fallback invented locations/hours — high risk

The prior fallback returned named campus facilities, "High" safety ratings, and an affirmative campus-hours assessment without a live source. It now returns no verified locations and states that the user must confirm venue access and hours directly.

**Remaining work:** remove unsupported campus location/hours claims from all user-facing pages and verify any recommended venue with the institution before representing it as an approved safety hub.

### 4. Verification media privacy — critical unresolved production risk

The storage service uses Cloudinary upload streams and returns `secure_url` values. Folder names such as `id-photos` do not by themselves make assets private. Verification code stores ID/proof media references and the admin verification controller returns image URLs to the dashboard.

**Required before collecting real documents:**
- Configure a private/authenticated delivery model for identity and enrollment evidence.
- Issue short-lived, authorized media access only after server-side role checks.
- Ensure public serializers, logs, analytics, AI prompts, and client payloads never expose private media URLs or raw IDs.
- Ensure only specifically authorized staff can view documents and record access.
- Implement retention schedules, deletion of both database records and cloud objects, backups/replicas lifecycle, and deletion-failure monitoring.
- Test direct unauthenticated URL access from a clean browser.
- If these controls are not implemented and verified, disable collection of ID/selfie/studyload media in production.

### 5. Generic upload endpoint accepts client-selected folders — high risk

The API upload endpoint reads a folder value from request body/query and passes it to storage. The storage service recognizes sensitive folder names. Review all upload callers and split public media uploads from private verification document uploads. Do not merely hide the folder selector in the frontend; enforce authorization and allowed destinations on the server.

### 6. Existing policy page contains unsupported assurances — high risk

The prior UI described chat as encrypted, asserted that data was not disclosed to any third party, and implied exclusive university-admin access to verification documents. Those claims must not be published unless technically and contractually verified. The page has been revised to avoid those unsupported guarantees and to clarify that it does not imply university endorsement or certify compliance.

### 7. University identity and authorization — high risk

The admin app uses "University of Cebu Moderation Desk" and language suggesting authorized university personnel. Confirm written permission for university name, logo, facilities, claims of endorsement, and any referral to university offices. If the platform is independent, identify its actual operator and clearly state that it is not an official university service unless written authorization exists.

## Legal frameworks for counsel to assess

- Republic Act No. 10173 (Data Privacy Act of 2012) and its IRR, including lawful basis, transparency, legitimate purpose, proportionality, data-subject rights, security, retention, processor arrangements, and breach response.
- NPC issuances, including NPC Circular No. 2023-06 on security of personal data, plus current NPC registration/DPO rules applicable to the actual operator and processing systems.
- Republic Act No. 11967 (Internet Transactions Act of 2023) and its IRR. The Act expressly excludes consumer-to-consumer transactions from its stated scope, but counsel must classify actual activity: user roles, business sellers, platform oversight, fees, payments, delivery, post-transaction support, and any B2C/B2B activity. Do not assume every TradeLink transaction is C2C or that this removes DPA and other legal duties.
- Republic Act No. 7394 (Consumer Act), Civil Code, E-Commerce Act, Cybercrime Prevention Act, Intellectual Property Code, and other laws relevant to the actual facts.
- Payment services, e-money, tax, business registration, and consumer rules if TradeLink ever holds funds, processes payments, charges commissions, or acts as a merchant/agent.

Official starting references:
- RA 11967: https://lawphil.net/statutes/repacts/ra2023/ra_11967_2023.html
- DTI ITA and IRR: https://ecommerce.dti.gov.ph/ra11967/
- DTI ITA IRR: https://ecommerce.dti.gov.ph/implementing-rules-and-regulations/
- NPC: https://privacy.gov.ph/
- NPC Circular 2023-06: https://privacy.gov.ph/wp-content/uploads/2024/05/2023-compendium-2.pdf

## Launch blockers

Do not launch or continue collecting sensitive student documents until all relevant items below are complete and independently verified:

1. Name the actual personal information controller/operator (person or legal entity), its address, monitored email/phone, and responsible privacy contact.
2. Complete a Privacy Impact Assessment and data inventory covering web, mobile, API, admin, database, logs, analytics, email, Cloudinary, Groq, hosting, backups, and support.
3. Document the lawful basis and purpose for each data category. Do not treat a checkbox as a substitute for a lawful basis.
4. Publish an accurate privacy notice before collection, with categories, purposes, lawful bases, recipients/processors, cross-border transfers, retention, rights, complaint route, and contact information.
5. Execute appropriate data-processing agreements and assess provider security, subprocessors, data location, retention, deletion, and incident notice.
6. Implement private verification media, strict access control, expiring access, access logs, deletion, and backup lifecycle.
7. Implement account/data rights workflows (access, correction, objection/erasure where applicable, portability where applicable) with identity checks and statutory exceptions.
8. Create a breach response plan, incident register, evidence preservation process, and NPC/data-subject notification decision process with applicable deadlines.
9. Publish Terms of Service, prohibited goods/content policy, seller rules, reporting/takedown policy, complaint escalation, dispute procedure, and safe-meetup guidance.
10. Decide and document whether TradeLink permits commercial sellers, business listings, fees, commissions, delivery, payment processing, or platform custody/control of funds.
11. Obtain written authorization for UC name, logos, facilities, and any official endorsement or university-admin claims; otherwise remove or qualify them.
12. Implement and test server-side ownership/role checks across REST and Socket.IO, rate limits, session revocation, account suspension enforcement, audit trails, and secure admin MFA.
13. Run dependency, secret, SAST, DAST, authorization, upload, and penetration tests; remediate high/critical findings and verify in staging.
14. Test all legal pages and consent/notice flows on web and mobile. Record the policy version and timestamp acknowledged by each account where appropriate.

## Required technical test matrix

- Student A cannot read Student B's private verification documents, messages, transaction evidence, or account data.
- Unauthenticated requests cannot retrieve identity media by URL.
- Student cannot choose a private upload destination through a generic upload endpoint.
- Suspended/deleted accounts cannot continue protected API or socket actions.
- Admin routes enforce server-side role/permission checks, not just hidden UI.
- AI outages and malformed responses never auto-approve listings, disputes, or safety claims.
- Pending/rejected listings are never returned by public marketplace queries.
- Reports can be filed, tracked, escalated, and actioned; takedown actions preserve necessary evidence.
- User data deletion removes or anonymizes applicable database records and cloud assets according to a documented schedule, while legal holds/statutory retention are handled explicitly.
- Logs do not contain passwords, access tokens, full ID numbers, private media URLs, or unnecessary message content.

## Release decision

**Current recommendation: do not treat this repository as legally cleared for public production use.** The changes in this commit are risk-reduction work only. The most important unresolved blocker is private verification-media handling and its end-to-end authorization/retention lifecycle, followed by integration of moderation into listing publication and an accurate, counsel-reviewed legal framework.
