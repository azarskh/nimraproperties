/**
 * Customer-facing Terms & Conditions, versioned for point-in-time consent.
 * Publish a new version rather than changing the text of an accepted version.
 */
export const NIMRA_TERMS_VERSION = "2027-01-03-v3";
export const NIMRA_TERMS_PATH = "/terms";
export const NIMRA_TERMS_TITLE = "Terms & Conditions";
export const NIMRA_BROKERAGE = {
  salePercentEach: 2,
  saleThresholdRupees: 10000000,
  salePercentEachAtOrAboveThreshold: 1,
  rentalMonths: 1,
  rentalOwnerBrokerage: 0,
  cancellationRetentionFraction: 0.15,
  cancellationRefundFraction: 0.85,
  serviceCancellationNoticeHours: 24,
  exampleSale: 5000000,
  exampleSaleEach: 100000,
  exampleRent: 15000,
} as const;

export const NIMRA_TERMS_SECTIONS = [
  {
    id: "scope",
    title: "1. Scope of services",
    paragraphs: [
      "Nimra Properties provides property listing, property search, curated recommendations, guided property visits and assistance with property transactions. Nimra Properties also coordinates optional property services when separately requested and accepted.",
      "Basic property listing, browsing, property search assistance and guided site visits are free. There is no mandatory subscription, membership, listing charge, platform fee or site visit fee. Customers are not required to buy optional services or promotions.",
      "Submitting a request does not guarantee property availability, an appointment, a successful transaction or acceptance by another party. Nimra Properties coordinates the parties and communicates confirmed arrangements.",
    ],
  },
  {
    id: "brokerage",
    title: "2. Brokerage, token-stage payment and transaction cancellation",
    paragraphs: [
      "For a sale or purchase agreed through Nimra Properties, each paying party owes brokerage on the final agreed sale consideration: below ₹1 crore, the Property Owner pays 2% and the Property Seeker pays 2%; at ₹1 crore or above, each pays 1%. Each party must expressly agree to their own brokerage. On a ₹50 lakh sale each pays ₹1 lakh; on a ₹1 crore sale each pays ₹1 lakh.",
      "For an agreed rental transaction, the Property Seeker pays one-time brokerage equal to the first month's agreed base rent. The rental Property Owner pays ₹0 brokerage. For ₹15,000 monthly rent, the Seeker pays ₹15,000 and the Owner pays ₹0.",
      "Listing, searching, shortlisting and guided site visits remain free. Once the parties have agreed the transaction in writing and approved the deal summary and brokerage terms, brokerage is payable at the token-payment stage, before proceeding further with the transaction. It is separate from the property token, deposit, rent or purchase consideration payable directly between the parties. Nimra Properties records payment only when actually received and verified and does not hold or guarantee the property token.",
      "For an unjustified cancellation attributable to a paying party after brokerage payment, Nimra Properties may retain up to 15% of that responsible party’s actual brokerage paid and refund the remaining 85% or more. Any innocent paying party receives a full refund. This applies to both sale and rental brokerage. For ₹1 lakh actually paid, the maximum illustrative retention is ₹15,000 and refund ₹85,000; for ₹15,000 actually paid, the maximum retention is ₹2,250 and refund ₹12,750.",
      "A rental Owner pays no brokerage, so no amount can be retained from them. If the rental Owner cancels, the innocent Seeker receives a full refund of brokerage actually paid. The same full-refund treatment applies to the innocent paying party in a sale. Repeated or serious unjustified Owner cancellation may lead to a reasoned warning, temporary suspension or deactivation after review and an opportunity to explain; legitimate reasons are considered and no account penalty is automatic.",
      "These are reviewed maximum cancellation deductions, not automatic forfeitures. Any retention is subject to applicable law, attributable cancellation reasons, services provided and reasonable compensation. Nimra Properties will review title or documentation defects, financing failure, fraud, default by another party and exceptional circumstances. Where Nimra Properties cancels, materially fails to provide the agreed service or the law requires it, the affected customer receives the applicable full refund or other remedy. Only the amount actually paid may be refunded; any approved refund and transfer are recorded separately. The parties' token, deposit and property payment refunds are governed by their separate transaction agreement and applicable law.",
      "Any applicable statutory charges, third-party expenses or taxes are distinct from Nimra Properties' brokerage and must be disclosed before commitment. Earlier accepted agreements, including earlier paid visit agreements, keep their recorded terms. New guided visits remain free.",
    ],
  },
  {
    id: "listing",
    title: "3. Property listings and Owner responsibilities",
    paragraphs: [
      "By submitting a listing, the Owner confirms that the Owner is entitled to list the property or has the necessary authority, and that the supplied property details, pricing, availability, photographs, videos and document declarations are accurate to the best of the Owner's knowledge. The Owner must inform Nimra Properties of material changes or if the property is no longer available.",
      "The Owner authorises Nimra Properties to review the supplied listing information and, after review and applicable approval, publish the agreed public listing details and media. Private contact details, exact access information and private document declarations are used for authorised coordination and review rather than public display.",
      "Nimra Properties may request clarification or documentation, refuse misleading or inappropriate content, and remove or update unavailable listings. A basic listing may remain available without an automatic expiry while the property is available.",
      "The Owner must have appropriate rights to supplied media and must not include personal documents, private contact information or other inappropriate content in public listing media.",
    ],
  },
  {
    id: "visits",
    title: "4. Free guided visits",
    paragraphs: [
      "Every new guided property visit arranged through Nimra Properties is free of cost. The Seeker may initially request visits for up to three selected properties, subject to available slots. A Nimra Properties representative coordinates and guides each visit.",
      "A requested time is not a confirmed visit until Nimra Properties coordinates and confirms it. An Owner's availability, property access and representative availability may require a change. The Seeker and Owner should notify Nimra Properties as soon as possible if they cannot attend.",
      "Free visit rescheduling and cancellation do not incur a Nimra Properties visit fee. The visit concerns the identified property and time; it does not itself create a purchase, lease or rental contract or make brokerage payable.",
    ],
  },
  {
    id: "services",
    title: "5. Optional property services, quotations and inspections",
    paragraphs: [
      "An optional service request (for example, photography, cleaning, painting or plumbing) is free to submit and is not itself a paid order. Nimra Properties may assess the scope and request a physical inspection before preparing a quotation. Any chargeable inspection must be disclosed and separately accepted in advance.",
      "The quotation identifies scope, items, pricing, applicable taxes or third-party charges if any, advance payment, preferred date and time, and cancellation conditions. Opening a quotation does not authorise work or charges. Acceptance requires a separate affirmative action.",
      "After the customer accepts the quotation, the agreed amount is payable in advance. Nimra Properties confirms the service schedule after payment is received and verified and availability is confirmed. Any material change to the scope, price or agreed schedule requires the customer's separate agreement. A quotation is not proof of payment; receipts are issued only for verified amounts actually received.",
      "A customer who cancels at least 24 hours before the confirmed service start is eligible for a full refund of the verified advance. Within 24 hours, the ordinary voluntary cancellation policy does not offer a refund or guaranteed cancellation. Requests are reviewed rather than automatically refused or forfeited; any retained amount must reflect applicable law and reasonable documented costs. If Nimra Properties cancels or fails to deliver, the customer is entitled to the applicable full refund or other remedy. Statutory remedies and exceptional circumstances remain available.",
      "Nimra Properties records actual service progress and payment separately. Accepted refund requests will be processed within a reasonable period as required by applicable law, with confirmation of the actual refund. Earlier accepted quotations retain the conditions agreed at the time.",
    ],
  },
  {
    id: "documents",
    title: "6. Property verification, documents and transaction agreements",
    paragraphs: [
      "Property information and document declarations may be supplied by Owners or other third parties. The parties should independently verify the property's title, ownership, status, encumbrances, approvals, applicable registration, condition and transaction documents before completing a transaction.",
      "Nimra Properties assists with coordination and information, but listing or visiting a property does not replace professional legal, valuation, tax or title verification. A property purchase or rental must be completed through the applicable legally required documents, signatures and registration. Applicable statutory protections and registration/disclosure requirements continue to apply.",
    ],
  },
  {
    id: "privacy",
    title: "7. Contact information, communications and records",
    paragraphs: [
      "Nimra Properties collects the contact information, account details, property information and documents, visit and booking details, payment/receipt records and relevant website usage information needed to provide requested services, communicate with customers, prevent fraud, maintain records and meet legal obligations. Information is shared only as necessary with authorised staff, relevant transaction parties, service and technology providers and authorities where legally required. Private documents, access details and personal contact information are not published in property listings. Service-related communications do not constitute consent to unrelated marketing.",
      "Nimra Properties restricts access to private customer information and retains records only as necessary for service, dispute handling or legal requirements. Private form and quotation links must not be forwarded to unauthorised people. Customers may contact Nimra Properties to access or correct their data, request deletion, withdraw applicable consent or raise privacy concerns. Withdrawal does not undo lawful prior processing and does not override required record retention.",
      "Electronic consent records identify the accepted terms version, related action and time. When a representative records customer consent on behalf of a customer, it is recorded as a representative's attestation rather than falsely identified as an online customer click.",
      "Nimra Properties may send an email or WhatsApp acknowledgement containing the actual request, confirmation, agreed quotation or deal terms, consent version and applicable payment or refund status. An acknowledgement confirms a recorded action; it does not establish consent if the customer has not actually given it. A customer may reply for clarification or correction.",
    ],
  },
  {
    id: "support",
    title: "8. Questions, concerns and applicable law",
    paragraphs: [
      "Customers may raise questions, corrections, service concerns or disputes using the contact details shown below. Nimra Properties will acknowledge complaints and communicate the available next steps, aiming to acknowledge within 48 hours and resolve within one month where applicable.",
      "These terms are subject to applicable Indian law and do not exclude or restrict a customer's rights, remedies or protections that cannot lawfully be excluded. Any dispute may be addressed through the applicable lawful dispute-resolution channels.",
      "A new version of the terms will be identified separately. Changes do not silently replace the version accepted for an earlier action. A materially revised quotation or transaction agreement requires the applicable new acceptance.",
    ],
  },
] as const;

// This exact canonical document can be retained with a version or integrity hash.
export const NIMRA_TERMS_TEXT = [
  NIMRA_TERMS_TITLE,
  "Version " + NIMRA_TERMS_VERSION,
  ...NIMRA_TERMS_SECTIONS.flatMap((section) => [section.title, ...section.paragraphs]),
].join("\n\n");
