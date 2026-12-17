# Data Processing Addendum (DPA): TEMPLATE

> **DRAFT for lawyer review. Not legal advice.** This applies to the **Managed** edition,
> where AtlasFlow hosts the customer's stack. For self-hosted editions AtlasFlow normally
> processes no Customer Personal Data. If that holds for a customer, state it in the order
> form; this DPA is then needed only for support access.

Between **[Customer]** ("Controller") and **[AtlasFlow legal entity]** ("Processor").
This DPA forms part of the agreement for the AtlasFlow Services (the "Agreement").

## 1. Definitions
"GDPR", "Personal Data", "Processing", "Data Subject", "Supervisory Authority" and
"Personal Data Breach" have the meanings in Regulation (EU) 2016/679 and, where relevant,
the UK GDPR. "Customer Personal Data" means Personal Data in Customer Data processed by
Processor on Controller's behalf.

## 2. Roles and instructions
Processor processes Customer Personal Data only on Controller's documented instructions,
including the Agreement and the configuration Controller chooses in AtlasFlow, unless
required by law (in which case Processor informs Controller first unless the law forbids it).

## 3. Details of processing (Annex 1)
- **Subject matter and duration:** hosting and operating a dedicated AtlasFlow deployment
  for the term of the Agreement, plus the post-termination export/deletion period.
- **Nature and purpose:** storage, computation, backup, monitoring and support.
- **Categories of data subjects:** Controller's users; individuals whose data Controller
  loads into AtlasFlow [Controller to specify].
- **Categories of data:** user account data (username, role, audit log entries, IP
  addresses); any Personal Data Controller loads [Controller to specify].
- **Special categories:** none permitted unless agreed in writing.

## 4. Confidentiality and personnel
Only authorized personnel under confidentiality obligations access Customer Personal Data,
and only through audited access recorded in the deployment's audit log.

## 5. Security measures (Annex 2)
- Dedicated deployment per customer; no shared databases or storage between customers.
- TLS for all external traffic; secrets store encrypted at rest (Fernet/AES-128-CBC+HMAC).
- Role-based access control, row/column-level security, personal access tokens that can
  only narrow a user's access, SSO (OIDC/SAML) and SCIM where licensed.
- User-submitted code runs without access to platform credentials.
- Daily backups retained [30] days; restore tested monthly.
- Audit logging of logins, data access and administrative changes.
- Vulnerability patching of base images at least [monthly]; critical issues within [7] days.

## 6. Sub-processors (Annex 3)
| Sub-processor | Purpose | Location |
|---|---|---|
| [Cloud provider] | Infrastructure hosting | [Region chosen by Controller] |
| [Email provider] | Support communication | [Location] |

Processor gives [30] days' notice of new sub-processors; Controller may object on
reasonable data-protection grounds, and if unresolved may terminate the affected Services.

## 7. Data subject requests
Processor helps Controller respond to Data Subject requests, primarily through the
product's admin functions, and forwards any request it receives directly.

## 8. Personal Data Breach
Processor notifies Controller without undue delay and within [48] hours after becoming
aware of a Personal Data Breach, with the information Controller needs for its own notices.

## 9. Audits
Processor makes available the information necessary to demonstrate compliance and allows
one audit per year on [30] days' notice, at Controller's cost, subject to confidentiality.
Processor does not currently hold third-party certifications (SOC 2, ISO 27001).

## 10. International transfers
Customer Personal Data is stored in the region Controller selects. Any transfer outside
the EEA/UK is made under the EU Standard Contractual Clauses (Module 2) / UK Addendum,
incorporated by reference.

## 11. Return and deletion
On termination Processor makes Customer Data available for export for [30] days, then
deletes it, including from backups within [60] days, and confirms deletion in writing on
request.

## 12. Liability and precedence
Liability under this DPA is subject to the Agreement's limitations. In a conflict about
Personal Data, this DPA prevails over the Agreement.

Signed for Controller: ____________  Signed for Processor: ____________
