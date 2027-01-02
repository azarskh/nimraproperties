# Nimra admin interaction standard

This is the practical design standard for future changes to the admin workspace. It follows Muskaan's January 2 feedback: staff need to know what is happening and what to do next, not see every capability at equal importance.

## Patterns to use
- **Work queues over unstructured forms.** A queue is a collection of operational records, ordered by relevance, with search, one filter drawer, clear status, concise context and the next useful action.
- **Group by the entity staff work with.** Services: the actual property + owner/account/contact identity. Visits: an individual scheduled appointment at a property, with participant/group context. Requirements: one requirement per Seeker. Never merge unrelated records by similar names or free-text locality.
- **Record summary first.** Show ID, meaningful title, related entity, people, date, status and key progress. Use direct contact or view actions. Avoid repeated KPI rows on detail pages; small contextual counts are enough.
- **State controls visibility and priority.** One main next action on a service/visit record. Make alternate valid actions available via a named secondary button, focused sheet, dialog or More menu. Do not present the full collection of mutation forms simultaneously. Never hide a state-dependent blocker or urgent action behind generic help text.
- **Progressive disclosure, not forced wizards.** Parallel services have independent lifecycles; group current service cards as Requested, Scheduled, Completed, and Cancelled/closed. Sequential tasks only use step indicators when steps are genuinely dependent.
- **Documents and communications are contextual.** A request-wide tracking link, acknowledgement and request consent belong to a secondary request details/communications area. Individual quote approval, receipts, revisions, refunds and service completion evidence remain attached to the correct individual service and version. Don't flatten distinct records or infer an accepted quote from merely sending a draft.
- **Settings are not transactions.** Keep system-level catalogue availability/prices in Service settings, financial configuration/Owner agreements in Finances, visit availability in scheduling settings. Never change approved legal wording from a UI redesign.
- **Mobile-first.** 390px viewport, clear action hierarchy, minimum touch targets, no horizontally scrolling cards, compact status labels, accessible keyboard focus and labelled icons. Use dark teal/cream/gold tokens. Reserve warning and destructive colors for actual exceptions. Keep forms responsive and preserve user-entered values whenever practical.
- **No misleading success.** Distinguish pending, sent draft, approved, verified, scheduled and completed. Don't claim automatic WhatsApp delivery, refund transfer, current agreement acceptance, or production readiness when those aren't recorded.

## Operations review matrix
| Module | Queue record | Default detail content | Secondary content |
|---|---|---|---|
| Site visits | Single visit / Seeker / property / time | Visit state, contacts, correct internal property link, relevant visit actions | history, legal/consent evidence, follow-ups |
| Seeker requirements | One Seeker requirement | contact and preferences; matching/collection and visits in contextual section | private form sharing, separate deal/payments once proceeding |
| Enquiries and interests | One enquiry/interest | message, contact, property, current status and follow-up | internal note/detail as needed |
| Service requests | Property+owner group; distinct request refs retained | service stage groups and contextual next action | request-wide communication/consent, per-service docs, revision/refund and payment actions |
| Professional photoshoots | One appointment | appointment and status | follow-up in secondary tab |
| Properties | Listing/application/revision by property | property summary, action/status and review consent gate | private contact/metadata, history/settings |
| Finances | Financial records by deal/payment | verified amount, state, receipts and next action | settings and exceptional refunds |

This matrix is design guidance, not a claim that every screen has been fully retested. Validate every affected route in synthetic local preview on mobile and desktop before release, and test underlying role/record permissions. Deployment to production requires explicit authorization.

## References
- Nielsen Norman Group, [Progressive disclosure](https://www.nngroup.com/articles/progressive-disclosure/) and [Complex application design](https://www.nngroup.com/articles/complex-application-design/): focus attention and defer secondary controls, preserve flexible task order.
- Microsoft Dynamics 365 Field Service, [Work-order experience](https://learn.microsoft.com/en-us/dynamics365/field-service/work-order-experience): record context and a dynamic next action based on status.
- IBM Carbon, [Status indicators](https://www.carbondesignsystem.com/building-blocks/core/patterns/status-indicators), [Disclosures](https://www.carbondesignsystem.com/building-blocks/core/patterns/disclosures): clear text labels, appropriately surfaced actions and scoped controls.
- GOV.UK Design System, [Task list](https://design-system.service.gov.uk/components/task-list/): distinguish completed and outstanding tasks with plain-language status.
