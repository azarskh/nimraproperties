import { useState } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Input } from "@/components/ui/input";

const answers = [
  {
    topic: "Listing",
    question: "Is basic listing free?",
    answer:
      "Yes. A basic listing has no listing fee or automatic expiry while the property remains available. Optional services and promotion have separate prices shown before you commit.",
  },
  {
    topic: "Guided visits",
    question: "How do I book a guided visit or Property Tour?",
    answer:
      "Request a visit from a property page or select up to three properties from My Shortlist. Choose available 30-minute slots and agree to the terms before submitting. A Nimra representative coordinates property access and confirms your booking.",
  },
  {
    topic: "Guided visits",
    question: "Are guided visits and Property Tours free?",
    answer:
      "Yes. Every new guided visit and Property Tour is free, regardless of distance. A Property Tour can include up to three properties.",
  },
  {
    topic: "Guided visits",
    question: "Can I change or cancel a visit?",
    answer:
      "Open the request in My Visits to see the available options. For free visits there is no charge to change or cancel. If you already accepted a paid booking, its original terms still apply.",
  },
  {
    topic: "Brokerage",
    question: "When is brokerage due?",
    answer:
      "After the transaction terms are agreed in writing, brokerage is paid at the token stage. For rental, the Seeker pays one month's agreed base rent and the Owner pays no brokerage. For sale, the Owner and Seeker each pay 2% below ₹1 crore, or 1% each at ₹1 crore or above. Listing and guided visits remain free.",
  },
  {
    topic: "Brokerage",
    question: "What if an agreed transaction is cancelled?",
    answer:
      "For sale or rental, unjustified cancellation by a paying party allows reviewed retention of up to 15% of their actual brokerage paid, and at least 85% refunded. Innocent paying parties receive full refunds, including rental Seekers if the Owner cancels. Valid reasons and statutory exceptions are reviewed; property token refunds are separate.",
  },
  {
    topic: "Brokerage",
    question: "What if I previously accepted a paid visit?",
    answer:
      "Existing paid bookings keep their accepted terms, including any eligible brokerage adjustment. New guided visits are free and create no visit fees to deduct.",
  },
  {
    topic: "Owner services",
    question: "Can Nimra help with photos or promotion?",
    answer:
      "Request optional property services such as photography, painting or plumbing. Nimra will assess the scope, arrange an inspection if needed and give you a quotation. Payment is due in advance after accepting the quotation. A service schedule is confirmed once payment and availability are verified.",
  },
  {
    topic: "Owner services",
    question: "Can I cancel an accepted property service?",
    answer:
      "Request cancellation at least 24 hours before the confirmed start for a full refund. Later requests are reviewed under the quotation terms and applicable law. If Nimra cancels or fails to deliver, the applicable refund or remedy is available.",
  },
  {
    topic: "Account and privacy",
    question: "Who can see my contact details?",
    answer:
      "Nimra coordinates communication and property access. Public listings show an approximate location and do not display private Owner contact details or access instructions.",
  },
] as const;

export function PublicFaq() {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const filtered = answers.filter((row) =>
    [row.topic, row.question, row.answer].some((value) => value.toLowerCase().includes(query)),
  );
  const topics = [...new Set(filtered.map((row) => row.topic))];
  return (
    <section
      data-public-reveal="section"
      id="faq"
      className="mx-auto mt-12 max-w-4xl scroll-mt-24 px-4 md:mt-16"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-2xl font-semibold tracking-tight text-primary md:text-3xl">
          Common questions
        </h2>
        <Input
          className="w-full sm:max-w-60"
          type="search"
          placeholder="Search questions"
          aria-label="Search questions"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {topics.length ? (
        <div className="mt-4 space-y-4">
          {topics.map((topic) => (
            <section key={topic}>
              <h3 className="text-sm font-semibold text-primary">{topic}</h3>
              <Accordion type="multiple">
                {filtered
                  .filter((row) => row.topic === topic)
                  .map(({ question, answer }) => (
                    <AccordionItem key={question} value={question}>
                      <AccordionTrigger className="min-h-11 py-2 text-left">
                        {question}
                      </AccordionTrigger>
                      <AccordionContent className="text-muted-foreground">
                        {answer}
                      </AccordionContent>
                    </AccordionItem>
                  ))}
              </Accordion>
            </section>
          ))}
        </div>
      ) : (
        <p className="mt-5 text-sm text-muted-foreground" role="status">
          No questions match your search.
        </p>
      )}
    </section>
  );
}
